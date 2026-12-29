//! Configuration lue dans les variables d'environnement.

use std::fmt;

const DEFAULT_PORT: u16 = 8080;

/// Pas de `Debug` dérivé : `database_url` contient un mot de passe.
pub struct Config {
    pub port: u16,
    pub database_url: String,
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
        let database_url = get("DATABASE_URL").ok_or(ConfigError::Missing("DATABASE_URL"))?;

        Ok(Self { port, database_url })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn load(vars: &[(&str, &str)]) -> Result<Config, ConfigError> {
        Config::from_lookup(|name| {
            vars.iter()
                .find(|(key, _)| *key == name)
                .map(|(_, value)| value.to_string())
        })
    }

    #[test]
    fn port_par_defaut() {
        let config = load(&[("DATABASE_URL", "postgres://localhost/merly")]).ok();
        assert_eq!(config.map(|c| c.port), Some(DEFAULT_PORT));
    }

    #[test]
    fn port_invalide_refuse() {
        let result = load(&[("PORT", "abc"), ("DATABASE_URL", "postgres://localhost/m")]);
        assert_eq!(result.err(), Some(ConfigError::Invalid("PORT")));
    }

    #[test]
    fn base_vide_refusee() {
        let result = load(&[("DATABASE_URL", "")]);
        assert_eq!(result.err(), Some(ConfigError::Missing("DATABASE_URL")));
    }
}
