//! Configuration lue dans les variables d'environnement.

use std::{collections::HashMap, fmt, str::FromStr, time::Duration};

use base64::{Engine, prelude::BASE64_STANDARD};

use crate::settings::Settings;

const DEFAULT_PORT: u16 = 8080;
const DEFAULT_MAX_FILE_MB: u32 = 40;
const DEFAULT_DEBOUNCE_SECONDS: u32 = 6;
const DEFAULT_HISTORY_DAYS: i32 = 30;
const DEFAULT_TIMEZONE: &str = "America/Port-au-Prince";
const GEMINI_URL: &str = "https://generativelanguage.googleapis.com";

/// Pas de `Debug` dérivé : ces valeurs contiennent des secrets.
pub struct Config {
    pub port: u16,
    pub database_url: String,
    pub waha: WahaConfig,
    pub waha_hmac_key: String,
    pub gemini: GeminiConfig,
    /// Absent : Merly répond sans bibliothèque.
    pub drive: Option<DriveConfig>,
    /// Le tableau de bord peut les changer.
    pub settings: Settings,
    /// Adresse ou e-mail donné à Wikisource, qui le demande aux programmes.
    pub wikisource_contact: Option<String>,
    pub timezone: String,
    /// Les messages plus vieux sont effacés.
    pub history_days: i32,
    /// Peut lancer /sync.
    pub admin_chat_id: Option<String>,
    /// Ceux-là, et ceux du tableau de bord, reçoivent une réponse.
    pub allowed_chat_ids: Vec<String>,
    /// L'adresse donnée aux inconnus pour demander l'accès. Absente : ils n'ont aucune réponse.
    pub access_contact: Option<String>,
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
}

pub struct DriveConfig {
    /// Le fichier JSON du compte de service.
    pub account: Vec<u8>,
    pub folders: Vec<String>,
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
    /// Les variables d'environnement, puis le fichier `.env` du dossier, s'il existe.
    /// Sur Railway, il n'y a pas de fichier.
    pub fn from_env() -> Result<Self, ConfigError> {
        let file = dotenv(&std::fs::read_to_string(".env").unwrap_or_default());
        Self::from_lookup(|name| {
            std::env::var(name)
                .ok()
                .filter(|value| !value.trim().is_empty())
                .or_else(|| file.get(name).cloned())
        })
    }

    /// Une variable vide compte comme absente, comme dans `.env.example`.
    fn from_lookup(lookup: impl Fn(&str) -> Option<String>) -> Result<Self, ConfigError> {
        let get = |name: &str| lookup(name).filter(|value| !value.trim().is_empty());

        let port = number("PORT", get("PORT"), DEFAULT_PORT)?;
        let required = |name| get(name).ok_or(ConfigError::Missing(name));

        let max_file_mb = number("MAX_FILE_MB", get("MAX_FILE_MB"), DEFAULT_MAX_FILE_MB)?;
        let debounce = number(
            "DEBOUNCE_SECONDS",
            get("DEBOUNCE_SECONDS"),
            DEFAULT_DEBOUNCE_SECONDS,
        )?;

        let history_days = number("HISTORY_DAYS", get("HISTORY_DAYS"), DEFAULT_HISTORY_DAYS)?;
        if !(1..=365).contains(&history_days) {
            return Err(ConfigError::Invalid("HISTORY_DAYS"));
        }

        let drive = match (
            get("GOOGLE_SERVICE_ACCOUNT_JSON_B64"),
            get("DRIVE_FOLDER_ID"),
        ) {
            (Some(account), Some(folders)) => Some(DriveConfig {
                account: BASE64_STANDARD
                    .decode(account.split_whitespace().collect::<String>())
                    .map_err(|_| ConfigError::Invalid("GOOGLE_SERVICE_ACCOUNT_JSON_B64"))?,
                folders: list(&folders)
                    .map(|folder| folder_id(&folder))
                    .collect::<Option<_>>()
                    .ok_or(ConfigError::Invalid("DRIVE_FOLDER_ID"))?,
            }),
            _ => None,
        };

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
            },
            drive,
            settings: Settings {
                paused: false,
                models: list(&required("GEMINI_MODEL")?)
                    .chain(list(&get("GEMINI_FALLBACK_MODEL").unwrap_or_default()))
                    .collect(),
                debounce: Duration::from_secs(debounce.into()),
                max_file_bytes: u64::from(max_file_mb) << 20,
                web_search: truthy(get("WEB_SEARCH")),
                web_search_daily: number("WEB_SEARCH_DAILY", get("WEB_SEARCH_DAILY"), 20u32)?,
            },
            timezone: get("TIMEZONE")
                .map_or_else(|| DEFAULT_TIMEZONE.into(), |zone| zone.trim().into()),
            history_days,
            wikisource_contact: get("WIKISOURCE_CONTACT").map(|value| value.trim().into()),
            admin_chat_id: get("ADMIN_CHAT_ID").map(|id| id.trim().into()),
            allowed_chat_ids: list(&get("ALLOWED_CHAT_IDS").unwrap_or_default()).collect(),
            access_contact: get("ACCESS_CONTACT").map(|value| value.trim().into()),
        })
    }
}

/// Les lignes `NOM=valeur` d'un fichier `.env`. Le reste est ignoré.
fn dotenv(text: &str) -> HashMap<String, String> {
    text.lines()
        .filter(|line| !line.trim_start().starts_with('#'))
        .filter_map(|line| line.split_once('='))
        .map(|(name, value)| {
            let value = value.trim();
            let bare = ['"', '\'']
                .iter()
                .find_map(|quote| value.strip_prefix(*quote)?.strip_suffix(*quote));
            (name.trim().into(), bare.unwrap_or(value).into())
        })
        .collect()
}

fn number<T: FromStr>(
    name: &'static str,
    value: Option<String>,
    default: T,
) -> Result<T, ConfigError> {
    value.map_or(Ok(default), |value| {
        value.trim().parse().map_err(|_| ConfigError::Invalid(name))
    })
}

/// Vrai pour « true » ou « 1 », insensible à la casse.
fn truthy(value: Option<String>) -> bool {
    matches!(
        value.map(|v| v.trim().to_ascii_lowercase()).as_deref(),
        Some("true" | "1")
    )
}

/// Des valeurs séparées par des virgules.
fn list(value: &str) -> impl Iterator<Item = String> {
    value
        .split(',')
        .map(str::trim)
        .filter(|item| !item.is_empty())
        .map(String::from)
}

/// Accepte aussi l'adresse du dossier, telle que copiée dans le navigateur.
fn folder_id(value: &str) -> Option<String> {
    let id = match value.split_once("/folders/") {
        Some((_, rest)) => rest.split(['?', '/', '#']).next()?,
        None => value,
    };
    let is_valid = |c: char| c.is_ascii_alphanumeric() || c == '-' || c == '_';
    (!id.is_empty() && id.chars().all(is_valid)).then(|| id.into())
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
    fn les_messages_sont_gardes_de_1_a_365_jours() -> Result<(), ConfigError> {
        assert_eq!(load(&[])?.history_days, 30);
        assert_eq!(load(&[("HISTORY_DAYS", "7")])?.history_days, 7);
        // Zéro effacerait tout.
        for days in ["0", "-1", "366", "un mois"] {
            let result = load(&[("HISTORY_DAYS", days)]);
            assert_eq!(result.err(), Some(ConfigError::Invalid("HISTORY_DAYS")));
        }
        Ok(())
    }

    #[test]
    fn le_fichier_env_se_lit_ligne_par_ligne() {
        let text = "# commentaire\r\nPORT=8080\r\n\nCLE = a=b# \nVIDE=\nune adresse seule\nENTRE=\"deux mots\"\nSIMPLE='x'\n#CACHE=1";
        let mut found: Vec<_> = dotenv(text).into_iter().collect();
        found.sort();
        let expected = [
            ("CLE", "a=b#"),
            ("ENTRE", "deux mots"),
            ("PORT", "8080"),
            ("SIMPLE", "x"),
            ("VIDE", ""),
        ]
        .map(|(name, value)| (name.to_string(), value.to_string()));
        assert_eq!(found, expected);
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
    fn plusieurs_dossiers_drive_par_identifiant_ou_par_adresse() -> Result<(), ConfigError> {
        assert!(load(&[])?.drive.is_none());
        assert!(load(&[("DRIVE_FOLDER_ID", "abc")])?.drive.is_none());

        // « {} » en base64, coupé en deux lignes comme le font certains outils.
        let account = ("GOOGLE_SERVICE_ACCOUNT_JSON_B64", "e3\n0=");
        let folders = "abc_-1, https://drive.google.com/drive/u/0/folders/def?usp=sharing";
        let drive = load(&[account, ("DRIVE_FOLDER_ID", folders)])?.drive;
        let drive = drive.ok_or(ConfigError::Missing("drive"))?;
        assert_eq!(drive.account, b"{}");
        assert_eq!(drive.folders, ["abc_-1", "def"]);

        let quote = load(&[account, ("DRIVE_FOLDER_ID", "abc' or '1")]);
        assert_eq!(quote.err(), Some(ConfigError::Invalid("DRIVE_FOLDER_ID")));
        let account = load(&[
            ("GOOGLE_SERVICE_ACCOUNT_JSON_B64", "é"),
            ("DRIVE_FOLDER_ID", "abc"),
        ]);
        let expected = ConfigError::Invalid("GOOGLE_SERVICE_ACCOUNT_JSON_B64");
        assert_eq!(account.err(), Some(expected));
        Ok(())
    }

    #[test]
    fn la_limite_de_fichier_est_en_mo() -> Result<(), ConfigError> {
        assert_eq!(load(&[])?.settings.max_file_bytes, 40 << 20);
        assert_eq!(
            load(&[("MAX_FILE_MB", "2")])?.settings.max_file_bytes,
            2 << 20
        );
        let result = load(&[("MAX_FILE_MB", "beaucoup")]);
        assert_eq!(result.err(), Some(ConfigError::Invalid("MAX_FILE_MB")));
        Ok(())
    }

    #[test]
    fn l_attente_est_de_6_secondes_sauf_avis_contraire() -> Result<(), ConfigError> {
        assert_eq!(load(&[])?.settings.debounce, Duration::from_secs(6));
        let config = load(&[("DEBOUNCE_SECONDS", " 0 ")])?;
        assert_eq!(config.settings.debounce, Duration::ZERO);
        let result = load(&[("DEBOUNCE_SECONDS", "-1")]);
        assert_eq!(result.err(), Some(ConfigError::Invalid("DEBOUNCE_SECONDS")));
        Ok(())
    }

    #[test]
    fn les_modeles_de_secours_sont_facultatifs() -> Result<(), ConfigError> {
        assert_eq!(load(&[])?.settings.models, ["principal"]);
        let config = load(&[("GEMINI_FALLBACK_MODEL", " un, deux ,")])?;
        assert_eq!(config.settings.models, ["principal", "un", "deux"]);
        Ok(())
    }

    #[test]
    fn les_valeurs_de_recherche_web() -> Result<(), ConfigError> {
        assert!(!load(&[])?.settings.web_search);
        assert_eq!(load(&[])?.settings.web_search_daily, 20);
        let config = load(&[("WEB_SEARCH", "true"), ("WEB_SEARCH_DAILY", "5")])?;
        assert!(config.settings.web_search);
        assert_eq!(config.settings.web_search_daily, 5);
        assert!(!load(&[("WEB_SEARCH", "non")])?.settings.web_search);
        Ok(())
    }

    #[test]
    fn l_adresse_de_waha_perd_sa_barre_finale() -> Result<(), ConfigError> {
        assert_eq!(load(&[])?.waha.base_url, "http://localhost:3000");
        Ok(())
    }
}
