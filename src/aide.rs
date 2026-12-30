//! Messages et numéros d'aide de `data/aide/aide.json`, inclus dans le programme.

use std::sync::atomic::{AtomicUsize, Ordering};

use serde::Deserialize;

use crate::db::Contact;

#[derive(Deserialize)]
pub struct Aide {
    numeros: Vec<Number>,
    messages: Vec<String>,
    avec_proche: Vec<String>,
    sans_proche: Vec<String>,
    /// Avance à chaque message, pour ne pas répéter deux fois de suite les mêmes phrases.
    #[serde(skip)]
    next: AtomicUsize,
}

#[derive(Deserialize)]
struct Number {
    nom: String,
    tel: String,
    verifie: Option<String>,
}

impl Aide {
    pub fn load() -> Result<Self, serde_json::Error> {
        serde_json::from_str(include_str!("../data/aide/aide.json"))
    }

    /// Une ligne par numéro vérifié.
    pub fn numbers(&self) -> String {
        let lines: Vec<String> = self
            .numeros
            .iter()
            .filter(|number| number.verifie.is_some())
            .map(|number| format!("{} : {}", number.nom, number.tel))
            .collect();
        lines.join("\n")
    }

    /// Envoyé à la personne seulement : elle choisit d'écrire à son proche, ou non.
    pub fn distress_message(&self, contacts: &[Contact]) -> String {
        let turn = self.next.fetch_add(1, Ordering::Relaxed);
        let pick = |phrases: &[String]| {
            let index = turn.checked_rem(phrases.len()).unwrap_or_default();
            phrases.get(index).cloned().unwrap_or_default()
        };

        let mut close_ones = if contacts.is_empty() {
            pick(&self.sans_proche)
        } else {
            pick(&self.avec_proche)
        };
        for contact in contacts {
            close_ones.push_str(&format!("\n{contact}"));
        }
        format!(
            "{}\n\n{close_ones}\n\n{}",
            pick(&self.messages),
            self.numbers()
        )
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;

    const NUMBER: &str = "+509 29 19 9000";

    fn marie() -> Contact {
        Contact {
            id: 1,
            name: "Marie".into(),
            phone: "50934567890".into(),
        }
    }

    #[test]
    fn seuls_les_numeros_verifies_partent() -> Result<(), serde_json::Error> {
        let aide = Aide::load()?;
        assert!(aide.numbers().contains(NUMBER));
        assert!(!aide.numbers().contains("Police"));
        Ok(())
    }

    #[test]
    fn les_messages_varient_mais_gardent_l_essentiel() -> Result<(), serde_json::Error> {
        let aide = Aide::load()?;
        for contacts in [vec![], vec![marie()]] {
            let sent: Vec<String> = (0..30).map(|_| aide.distress_message(&contacts)).collect();
            for message in &sent {
                assert!(message.contains("en sécurité"), "{message}");
                assert!(message.contains("service d'urgence"), "{message}");
                assert!(message.contains(NUMBER), "{message}");
                let link = message.contains("Marie : https://wa.me/50934567890");
                assert_eq!(link, !contacts.is_empty(), "{message}");
            }
            assert_eq!(sent.iter().collect::<HashSet<_>>().len(), 30);
        }
        Ok(())
    }
}
