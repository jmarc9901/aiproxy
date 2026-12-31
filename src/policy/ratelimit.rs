//! Limitador de tasa de ventana fija en memoria (por clave virtual / cliente).

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, Instant};

pub struct RateLimiter {
    buckets: Mutex<HashMap<String, (Instant, u32)>>,
}

impl Default for RateLimiter {
    fn default() -> Self {
        Self::new()
    }
}

impl RateLimiter {
    pub fn new() -> Self {
        Self {
            buckets: Mutex::new(HashMap::new()),
        }
    }

    /// Consume un token. `Ok(restantes)` si se permite, `Err(segundos_para_reintentar)` si no.
    pub fn check(&self, key: &str, rpm: u32) -> Result<u32, u64> {
        let mut buckets = self.buckets.lock().expect("rate limiter poisoned");
        let now = Instant::now();
        let entry = buckets.entry(key.to_string()).or_insert((now, 0));

        if now.duration_since(entry.0) >= Duration::from_secs(60) {
            *entry = (now, 0);
        }

        if entry.1 >= rpm {
            let elapsed = now.duration_since(entry.0).as_secs();
            let retry = 60u64.saturating_sub(elapsed).max(1);
            return Err(retry);
        }

        entry.1 += 1;
        Ok(rpm.saturating_sub(entry.1))
    }
}
