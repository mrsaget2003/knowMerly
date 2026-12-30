//! Configuration lue dans les variables d'environnement.

use std::fmt;

const DEFAULT_PORT: u16 = 8080;
const GEMINI_URL: &str = "https://generativelanguage.googleapis.com";

/// Pas de `Debug` dérivé : ces valeurs contiennent des secrets.
pub struct Config {
    pub port: u16,
    pub database_url: String,
    pub waha: WahaConfig,
    pub waha_hmac_key: String,
    pub gemini: GeminiConfig,
    /// Vide : personne ne reçoit de réponse.
    pub allowed_chat_ids: Vec<String>,
}

#[derive(Clone)]
pub struct WahaConfig {
    pub base_url: String,
    pub api_key: String,
    pub session: String,
}

pub struct GeminiConfig {
    pub url: String,
    pub api_key: String,
    /// Le modèle principal, puis celui de secours s'il existe.
    pub models: Vec<String>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum ConfigError {
    Missing(&'static str),
    Invalid(&'static str),
}

impl fmt::Display for ConfigError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Missing(name) => write!(f, "variable {name} manquante"),
            Self::Invalid(name) => write!(f, "variable {name} invalide"),
        }
    }
}

impl std::error::Error for ConfigError {}

impl Config {
    pub fn from_env() -> Result<Self, ConfigError> {
        Self::from_lookup(|name| std::env::var(name).ok())
    }

    /// Une variable vide compte comme absente, comme dans `.env.example`.
    fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Result<Self, ConfigError> {
        let get = |name: &str| lookup(name).filter(|value| !value.trim().is_empty());

        let port = match get("PORT") {
            Some(value) => value
                .trim()
                .parse()
                .map_err(|_| ConfigError::Invalid("PORT"))?,
            None => DEFAULT_PORT,
        };
        let required = |name| get(name).ok_or(ConfigError::Missing(name));

        Ok(Self {
            port,
            database_url: required("DATABASE_URL")?,
            waha: WahaConfig {
                base_url: required("WAHA_BASE_URL")?
                    .trim()
                    .trim_end_matches('/')
                    .to_string(),
                api_key: required("WAHA_API_KEY")?,
                session: get("WAHA_SESSION").unwrap_or_else(|| "default".into()),
            },
            waha_hmac_key: required("WAHA_WEBHOOK_HMAC_KEY")?,
            gemini: GeminiConfig {
                url: GEMINI_URL.into(),
                api_key: required("GEMINI_API_KEY")?.trim().into(),
                models: [
                    Some(required("GEMINI_MODEL")?),
                    get("GEMINI_FALLBACK_MODEL"),
                ]
                .into_iter()
                .flatten()
                .map(|model| model.trim().into())
                .collect(),
            },
            allowed_chat_ids: get("ALLOWED_CHAT_IDS")
                .unwrap_or_default()
                .split(',')
                .map(str::trim)
                .filter(|id| !id.is_empty())
                .map(String::from)
                .collect(),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const COMPLETE: [(&str, &str); 6] = [
        ("DATABASE_URL", "postgres://localhost/merly"),
        ("WAHA_BASE_URL", "http://localhost:3000/"),
        ("WAHA_API_KEY", "cle"),
        ("WAHA_WEBHOOK_HMAC_KEY", "secret"),
        ("GEMINI_API_KEY", "cle"),
        ("GEMINI_MODEL", "principal"),
    ];

    /// Une configuration complète, où `changes` remplace ou ajoute des valeurs.
    fn load(changes: &[(&str, &str)]) -> Result<Config, ConfigError> {
        Config::from_lookup(|name| {
            changes
                .iter()
                .chain(&COMPLETE)
                .find(|(key, _)| *key == name)
                .map(|(_, value)| value.to_string())
        })
    }

    #[test]
    fn valeurs_par_defaut() -> Result<(), ConfigError> {
        let config = load(&[])?;
        assert_eq!(config.port, DEFAULT_PORT);
        assert_eq!(config.waha.session, "default");
        assert!(config.allowed_chat_ids.is_empty());
        Ok(())
    }

    #[test]
    fn port_invalide_refuse() {
        let result = load(&[("PORT", "abc")]);
        assert_eq!(result.err(), Some(ConfigError::Invalid("PORT")));
    }

    #[test]
    fn une_variable_obligatoire_vide_est_refusee() {
        for (name, _) in COMPLETE {
            let result = load(&[(name, " ")]);
            assert_eq!(result.err(), Some(ConfigError::Missing(name)));
        }
    }

    #[test]
    fn les_identifiants_autorises_sont_separes_par_des_virgules() -> Result<(), ConfigError> {
        let config = load(&[("ALLOWED_CHAT_IDS", " 111@lid, 509@c.us,,")])?;
        assert_eq!(config.allowed_chat_ids, ["111@lid", "509@c.us"]);
        Ok(())
    }

    #[test]
    fn le_modele_de_secours_est_facultatif() -> Result<(), ConfigError> {
        assert_eq!(load(&[])?.gemini.models, ["principal"]);
        let config = load(&[("GEMINI_FALLBACK_MODEL", " secours ")])?;
        assert_eq!(config.gemini.models, ["principal", "secours"]);
        Ok(())
    }

    #[test]
    fn l_adresse_de_waha_perd_sa_barre_finale() -> Result<(), ConfigError> {
        assert_eq!(load(&[])?.waha.base_url, "http://localhost:3000");
        Ok(())
    }
}
