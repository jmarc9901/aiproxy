//! Cifrado autenticado (AES-256-GCM) de secretos de proveedores en reposo.
//!
//! La clave maestra se genera en `data/master.key` (32 bytes hex) en el primer arranque.
//! NOTA de seguridad: protege este archivo igual que la base de datos. En despliegues
//! de equipo se prevé integrar un KMS/keychain del sistema (roadmap).

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Key, Nonce};
use rand::RngCore;
use std::path::Path;

const PREFIX: &str = "enc:v1:";

#[derive(Clone)]
pub struct Crypto {
    cipher: Aes256Gcm,
}

impl Crypto {
    /// Carga (o crea) la clave maestra dentro de `data_dir`.
    pub fn load_or_create(data_dir: &Path) -> anyhow::Result<Self> {
        std::fs::create_dir_all(data_dir)?;
        let key_path = data_dir.join("master.key");

        let key_bytes = if key_path.exists() {
            let hexstr = std::fs::read_to_string(&key_path)
                .map_err(|e| anyhow::anyhow!("no se pudo leer {}: {e}", key_path.display()))?;
            let bytes = hex::decode(hexstr.trim())
                .map_err(|_| anyhow::anyhow!("master.key no contiene hexadecimal válido"))?;
            if bytes.len() != 32 {
                anyhow::bail!("master.key debe contener 32 bytes (64 caracteres hex)");
            }
            bytes
        } else {
            let mut k = [0u8; 32];
            rand::thread_rng().fill_bytes(&mut k);
            std::fs::write(&key_path, hex::encode(k))?;
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                let _ = std::fs::set_permissions(&key_path, std::fs::Permissions::from_mode(0o600));
            }
            tracing::info!(ruta = %key_path.display(), "clave maestra generada");
            k.to_vec()
        };

        let key = Key::<Aes256Gcm>::from_slice(&key_bytes);
        Ok(Self {
            cipher: Aes256Gcm::new(key),
        })
    }

    /// Cifra y devuelve `enc:v1:<hex(nonce || ciphertext+tag)>`.
    pub fn encrypt(&self, plaintext: &str) -> anyhow::Result<String> {
        let mut nonce_bytes = [0u8; 12];
        rand::thread_rng().fill_bytes(&mut nonce_bytes);
        let nonce = Nonce::from_slice(&nonce_bytes);

        let ciphertext = self
            .cipher
            .encrypt(nonce, plaintext.as_bytes())
            .map_err(|e| anyhow::anyhow!("error de cifrado: {e}"))?;

        let mut blob = Vec::with_capacity(12 + ciphertext.len());
        blob.extend_from_slice(&nonce_bytes);
        blob.extend_from_slice(&ciphertext);
        Ok(format!("{PREFIX}{}", hex::encode(blob)))
    }

    /// Descifra un valor con el formato anterior.
    pub fn decrypt(&self, value: &str) -> anyhow::Result<String> {
        let payload = value
            .strip_prefix(PREFIX)
            .ok_or_else(|| anyhow::anyhow!("formato de dato cifrado inválido"))?;
        let blob = hex::decode(payload)?;
        if blob.len() < 12 + 16 {
            anyhow::bail!("dato cifrado demasiado corto");
        }
        let (nonce_bytes, ciphertext) = blob.split_at(12);
        let nonce = Nonce::from_slice(nonce_bytes);
        let plain = self
            .cipher
            .decrypt(nonce, ciphertext)
            .map_err(|e| anyhow::anyhow!("error de descifrado (¿master.key incorrecta?): {e}"))?;
        Ok(String::from_utf8(plain)?)
    }

    /// Indica si un valor está cifrado con nuestro formato.
    pub fn is_encrypted(value: &str) -> bool {
        value.starts_with(PREFIX)
    }
}

/// Devuelve una pista segura de una clave: últimos 4 caracteres.
pub fn key_hint(secret: &str) -> String {
    let tail: String = secret
        .chars()
        .rev()
        .take(4)
        .collect::<Vec<_>>()
        .into_iter()
        .rev()
        .collect();
    if tail.is_empty() {
        "••••".to_string()
    } else {
        format!("••••{tail}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encrypt_decrypt_roundtrip() {
        let dir = std::env::temp_dir().join(format!("aiproxy-crypto-{}", uuid::Uuid::new_v4()));
        let c = Crypto::load_or_create(&dir).unwrap();
        let secret = "sk-test-1234567890";
        let enc = c.encrypt(secret).unwrap();
        assert!(enc.starts_with(PREFIX));
        assert_ne!(enc, secret);
        assert_eq!(c.decrypt(&enc).unwrap(), secret);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
