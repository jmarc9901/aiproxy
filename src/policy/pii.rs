//! Detector de datos personales: email, teléfono, tarjeta (Luhn), IBAN (mód 97),
//! DNI/NIE español e IP. Las coincidencias se validan para reducir falsos positivos.

use regex::Regex;
use std::sync::OnceLock;

use super::Detection;

#[derive(Clone)]
struct Hit {
    start: usize,
    end: usize,
    kind: &'static str,
    label: &'static str,
    severity: &'static str,
    masked: String,
    token: String,
}

struct EntityDef {
    id: &'static str,
    label: &'static str,
    severity: &'static str,
}

fn entity(id: &str) -> Option<EntityDef> {
    Some(match id {
        "email" => EntityDef {
            id: "email",
            label: "correo electrónico",
            severity: "medium",
        },
        "phone" => EntityDef {
            id: "phone",
            label: "teléfono",
            severity: "medium",
        },
        "credit_card" => EntityDef {
            id: "credit_card",
            label: "tarjeta de crédito",
            severity: "high",
        },
        "iban" => EntityDef {
            id: "iban",
            label: "IBAN",
            severity: "high",
        },
        "dni" => EntityDef {
            id: "dni",
            label: "DNI/NIE",
            severity: "high",
        },
        "ip" => EntityDef {
            id: "ip",
            label: "dirección IP",
            severity: "low",
        },
        _ => return None,
    })
}

fn patterns() -> &'static Patterns {
    static P: OnceLock<Patterns> = OnceLock::new();
    P.get_or_init(Patterns::compile)
}

struct Patterns {
    email: Regex,
    phone_intl: Regex,
    phone_es: Regex,
    card: Regex,
    iban: Regex,
    dni: Regex,
    ip: Regex,
}

impl Patterns {
    fn compile() -> Self {
        Self {
            email: Regex::new(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}").unwrap(),
            phone_intl: Regex::new(r"\+\d{1,3}[\s.-]?\d{2,4}[\s.-]?\d{3,4}[\s.-]?\d{3,4}").unwrap(),
            phone_es: Regex::new(r"\b[679]\d{2}[\s.-]?\d{3}[\s.-]?\d{3}\b").unwrap(),
            card: Regex::new(r"\b\d[\d -]{11,21}\d\b").unwrap(),
            iban: Regex::new(r"\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b").unwrap(),
            dni: Regex::new(r"\b[XYZ]?\d{7,8}[A-Z]\b").unwrap(),
            ip: Regex::new(r"\b\d{1,3}(?:\.\d{1,3}){3}\b").unwrap(),
        }
    }
}

/// Escanea las entidades activas. Si `action == "redact"`, devuelve el texto redactado.
pub fn scan(text: &str, entities: &[String], action: &str) -> (String, Vec<Detection>) {
    let pats = patterns();
    let mut hits: Vec<Hit> = Vec::new();

    let active = |id: &str| entities.iter().any(|e| e.eq_ignore_ascii_case(id));

    if active("email") {
        for m in pats.email.find_iter(text) {
            let s = m.as_str();
            let masked = mask_email(s);
            hits.push(Hit {
                start: m.start(),
                end: m.end(),
                kind: "email",
                label: "correo electrónico",
                severity: "medium",
                masked,
                token: "[REDACTED:EMAIL]".into(),
            });
        }
    }

    if active("phone") {
        for re in [&pats.phone_intl, &pats.phone_es] {
            for m in re.find_iter(text) {
                let digits: String = m.as_str().chars().filter(|c| c.is_ascii_digit()).collect();
                if (9..=15).contains(&digits.len()) {
                    hits.push(Hit {
                        start: m.start(),
                        end: m.end(),
                        kind: "phone",
                        label: "teléfono",
                        severity: "medium",
                        masked: mask_phone(&digits),
                        token: "[REDACTED:PHONE]".into(),
                    });
                }
            }
        }
    }

    if active("credit_card") {
        for m in pats.card.find_iter(text) {
            let digits: String = m.as_str().chars().filter(|c| c.is_ascii_digit()).collect();
            if (13..=19).contains(&digits.len()) && luhn_ok(&digits) {
                let last4 = &digits[digits.len() - 4..];
                hits.push(Hit {
                    start: m.start(),
                    end: m.end(),
                    kind: "credit_card",
                    label: "tarjeta de crédito",
                    severity: "high",
                    masked: format!("•••• •••• •••• {last4}"),
                    token: "[REDACTED:CARD]".into(),
                });
            }
        }
    }

    if active("iban") {
        for m in pats.iban.find_iter(text) {
            let raw = m.as_str();
            if iban_ok(raw) {
                let compact: String = raw.chars().filter(|c| !c.is_whitespace()).collect();
                hits.push(Hit {
                    start: m.start(),
                    end: m.end(),
                    kind: "iban",
                    label: "IBAN",
                    severity: "high",
                    masked: mask_iban(&compact),
                    token: "[REDACTED:IBAN]".into(),
                });
            }
        }
    }

    if active("dni") {
        for m in pats.dni.find_iter(text) {
            let raw = m.as_str();
            if dni_ok(raw) {
                hits.push(Hit {
                    start: m.start(),
                    end: m.end(),
                    kind: "dni",
                    label: "DNI/NIE",
                    severity: "high",
                    masked: mask_dni(raw),
                    token: "[REDACTED:DNI]".into(),
                });
            }
        }
    }

    if active("ip") {
        for m in pats.ip.find_iter(text) {
            let raw = m.as_str();
            if raw
                .split('.')
                .all(|o| o.parse::<u16>().map(|n| n <= 255).unwrap_or(false))
            {
                hits.push(Hit {
                    start: m.start(),
                    end: m.end(),
                    kind: "ip",
                    label: "dirección IP",
                    severity: "low",
                    masked: mask_ip(raw),
                    token: "[REDACTED:IP]".into(),
                });
            }
        }
    }

    // Eliminar solapes: ordenar por inicio y quedarnos con el primer hallazgo.
    hits.sort_by(|a, b| a.start.cmp(&b.start).then_with(|| b.end.cmp(&a.end)));
    let mut deduped: Vec<Hit> = Vec::new();
    for h in hits {
        if let Some(last) = deduped.last() {
            if h.start < last.end {
                continue;
            }
        }
        deduped.push(h);
    }

    let detections = deduped
        .iter()
        .map(|h| Detection {
            detector: "pii".to_string(),
            category: Some(h.kind.to_string()),
            rule_id: Some(h.kind.to_string()),
            severity: h.severity.to_string(),
            action: action.to_string(),
            message: format!("Posible {} detectado", h.label),
            location: None,
            matched: Some(h.masked.clone()),
            score: None,
        })
        .collect();

    let redacted = if action == "redact" {
        let mut out = String::with_capacity(text.len());
        let mut last = 0;
        for h in &deduped {
            out.push_str(&text[last..h.start]);
            out.push_str(&h.token);
            last = h.end;
        }
        out.push_str(&text[last..]);
        out
    } else {
        text.to_string()
    };

    (redacted, detections)
}

// --- Validadores y máscaras -------------------------------------------------

fn luhn_ok(digits: &str) -> bool {
    let mut sum = 0u32;
    let mut double = false;
    for c in digits.chars().rev() {
        let mut d = c.to_digit(10).unwrap_or(0);
        if double {
            d *= 2;
            if d > 9 {
                d -= 9;
            }
        }
        sum += d;
        double = !double;
    }
    sum % 10 == 0
}

fn iban_ok(raw: &str) -> bool {
    let s: String = raw
        .chars()
        .filter(|c| !c.is_whitespace())
        .collect::<String>()
        .to_uppercase();
    if !(15..=34).contains(&s.len()) {
        return false;
    }
    let bytes = s.as_bytes();
    if !bytes[..2].iter().all(|b| b.is_ascii_uppercase())
        || !bytes[2..4].iter().all(|b| b.is_ascii_digit())
    {
        return false;
    }
    let rearranged = format!("{}{}", &s[4..], &s[..4]);
    let mut rem: u32 = 0;
    for c in rearranged.chars() {
        let v = if c.is_ascii_digit() {
            c as u32 - '0' as u32
        } else if c.is_ascii_uppercase() {
            c as u32 - 'A' as u32 + 10
        } else {
            return false;
        };
        // Un carácter puede aportar dos dígitos (letras 10-35).
        if v >= 10 {
            rem = (rem * 100 + v) % 97;
        } else {
            rem = (rem * 10 + v) % 97;
        }
    }
    rem == 1
}

const DNI_LETTERS: &str = "TRWAGMYFPDXBNJZSQVHLCKE";

fn dni_ok(raw: &str) -> bool {
    let s = raw.to_uppercase();
    let last = s.chars().last().unwrap_or(' ');
    let body = &s[..s.len() - 1];
    let number_str = if let Some(prefix) = body.chars().next() {
        match prefix {
            'X' => format!("0{}", &body[1..]),
            'Y' => format!("1{}", &body[1..]),
            'Z' => format!("2{}", &body[1..]),
            _ => body.to_string(),
        }
    } else {
        return false;
    };
    let number: u32 = match number_str.parse() {
        Ok(n) => n,
        Err(_) => return false,
    };
    let expected = DNI_LETTERS
        .chars()
        .nth((number % 23) as usize)
        .unwrap_or('?');
    expected == last
}

fn mask_email(s: &str) -> String {
    if let Some(at) = s.find('@') {
        let local = &s[..at];
        let domain = &s[at..];
        let first = local.chars().next().unwrap_or('*');
        format!("{first}•••{domain}")
    } else {
        "••••@••••".into()
    }
}

fn mask_phone(digits: &str) -> String {
    let len = digits.len();
    if len <= 4 {
        return "••••".into();
    }
    let tail = &digits[len - 3..];
    format!("••• {tail}")
}

fn mask_iban(s: &str) -> String {
    if s.len() <= 8 {
        return "••••".into();
    }
    format!("{} •••• •••• {}", &s[..4], &s[s.len() - 4..])
}

fn mask_dni(s: &str) -> String {
    let chars: Vec<char> = s.chars().collect();
    if chars.len() < 4 {
        return "••••".into();
    }
    let tail: String = chars[chars.len() - 2..].iter().collect();
    format!("••••{tail}")
}

fn mask_ip(s: &str) -> String {
    let parts: Vec<&str> = s.split('.').collect();
    if parts.len() == 4 {
        format!("{}.{}.••.•", parts[0], parts[1])
    } else {
        "••.••.••.••".into()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_valid_card() {
        // 4111 1111 1111 1111 pasa Luhn.
        let (_, d) = scan(
            "mi tarjeta es 4111 1111 1111 1111 ok",
            &["credit_card".into()],
            "redact",
        );
        assert_eq!(d.len(), 1);
        assert_eq!(d[0].rule_id.as_deref(), Some("credit_card"));
    }

    #[test]
    fn rejects_bad_luhn() {
        let (_, d) = scan(
            "numero 4111 1111 1111 1112",
            &["credit_card".into()],
            "redact",
        );
        assert!(d.is_empty());
    }

    #[test]
    fn detects_dni() {
        // 12345678Z es un DNI de ejemplo válido (letra Z para 12345678).
        let (out, d) = scan("DNI 12345678Z", &["dni".into()], "redact");
        assert_eq!(d.len(), 1, "debe detectar DNI: {out}");
        assert!(out.contains("[REDACTED:DNI]"));
    }

    #[test]
    fn detects_iban_es() {
        // ES91 2100 0418 4502 0005 1332 válido (ejemplo público).
        let (_, d) = scan("IBAN ES9121000418450200051332", &["iban".into()], "redact");
        assert_eq!(d.len(), 1);
    }
}
