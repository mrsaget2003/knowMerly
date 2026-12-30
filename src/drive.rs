//! Lecture des dossiers Google Drive, avec un compte de service en lecture seule.
//! https://developers.google.com/workspace/drive/api/reference/rest/v3

use std::{
    collections::{HashSet, VecDeque},
    fmt,
    sync::Arc,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};

use base64::{Engine, prelude::BASE64_URL_SAFE_NO_PAD};
use rustls::{
    SignatureScheme,
    crypto::ring::sign::any_supported_type,
    pki_types::{PrivateKeyDer, pem::PemObject},
    sign::SigningKey,
};
use serde::Deserialize;
use serde_json::json;
use tokio::sync::Mutex;

use crate::{config::DriveConfig, http};

const API: &str = "https://www.googleapis.com/drive/v3";
const SCOPE: &str = "https://www.googleapis.com/auth/drive.readonly";
pub const FOLDER: &str = "application/vnd.google-apps.folder";
const ITEM_FIELDS: &str = "id,name,mimeType,size,modifiedTime";
const TOKEN_URL: &str = "https://oauth2.googleapis.com/token";
/// Un gros livre sur une connexion lente.
const TIMEOUT: Duration = Duration::from_secs(120);

#[derive(Debug)]
pub enum DriveError {
    Http(reqwest::Error),
    /// Drive répond « introuvable » pour un dossier qui n'est pas partagé.
    NotShared(String),
    TooLarge,
    Signature(rustls::Error),
}

impl fmt::Display for DriveError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Http(error) => write!(f, "{error}"),
            Self::NotShared(folder) => write!(
                f,
                "dossier {folder} introuvable : le partager avec l'e-mail du compte de service"
            ),
            Self::TooLarge => write!(f, "fichier trop gros"),
            Self::Signature(error) => write!(f, "clé du compte de service : {error}"),
        }
    }
}

impl std::error::Error for DriveError {}

impl From<reqwest::Error> for DriveError {
    fn from(error: reqwest::Error) -> Self {
        Self::Http(error)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct File {
    pub id: String,
    pub name: String,
    pub folder: String,
    pub mime: String,
    pub size: Option<i64>,
    pub modified_at: Option<String>,
}

#[derive(Deserialize)]
struct Account {
    client_email: String,
    private_key: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Item {
    id: String,
    name: String,
    mime_type: String,
    /// Drive écrit les grands nombres comme du texte.
    size: Option<String>,
    modified_time: Option<String>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Page {
    #[serde(default)]
    files: Vec<Item>,
    next_page_token: Option<String>,
}

#[derive(Deserialize)]
struct Token {
    access_token: String,
    expires_in: u64,
}

pub struct Drive {
    client: reqwest::Client,
    email: String,
    key: Arc<dyn SigningKey>,
    folders: Vec<String>,
    api: String,
    token_url: String,
    /// Le jeton d'accès et la fin de sa validité.
    token: Mutex<Option<(String, Instant)>>,
}

impl Drive {
    pub fn new(config: DriveConfig) -> Result<Self, Box<dyn std::error::Error>> {
        let account: Account = serde_json::from_slice(&config.account)?;
        let key = PrivateKeyDer::from_pem_slice(account.private_key.as_bytes())?;
        Ok(Self {
            client: http::client(TIMEOUT)?,
            email: account.client_email,
            key: any_supported_type(&key)?,
            folders: config.folders,
            api: API.into(),
            token_url: TOKEN_URL.into(),
            token: Mutex::default(),
        })
    }

    /// Tous les PDF et EPUB des dossiers, sous-dossiers compris. Une seule erreur annule tout :
    /// une liste incomplète ferait disparaître des livres.
    pub async fn list(&self) -> Result<Vec<File>, DriveError> {
        let mut queue = VecDeque::new();
        for id in &self.folders {
            let folder: Item = self
                .get(&format!("files/{id}"), &[("fields", ITEM_FIELDS)])
                .await
                .map_err(|error| match error {
                    DriveError::Http(error) if error.status().is_some_and(|s| s == 404) => {
                        DriveError::NotShared(id.clone())
                    }
                    error => error,
                })?
                .json()
                .await?;
            queue.push_back((folder.id, folder.name));
        }

        let mut seen = HashSet::new();
        let mut files = Vec::new();
        while let Some((id, folder)) = queue.pop_front() {
            if !seen.insert(id.clone()) {
                continue;
            }
            for item in self.children(&id).await? {
                match item.mime_type.as_str() {
                    FOLDER => queue.push_back((item.id, item.name)),
                    "application/pdf" | "application/epub+zip" => files.push(File {
                        id: item.id,
                        name: item.name,
                        folder: folder.clone(),
                        mime: item.mime_type,
                        size: item.size.and_then(|size| size.parse().ok()),
                        modified_at: item.modified_time,
                    }),
                    _ => {}
                }
            }
        }
        Ok(files)
    }

    async fn children(&self, folder: &str) -> Result<Vec<Item>, DriveError> {
        let query = format!("'{folder}' in parents and trashed = false");
        let fields = format!("nextPageToken,files({ITEM_FIELDS})");
        let mut items = Vec::new();
        let mut next = String::new();
        loop {
            let mut parameters = vec![
                ("q", query.as_str()),
                ("fields", &fields),
                ("pageSize", "1000"),
                ("includeItemsFromAllDrives", "true"),
            ];
            if !next.is_empty() {
                parameters.push(("pageToken", &next));
            }
            let page: Page = self.get("files", &parameters).await?.json().await?;
            items.extend(page.files);
            match page.next_page_token {
                Some(token) => next = token,
                None => return Ok(items),
            }
        }
    }

    /// S'arrête dès que la limite est dépassée.
    pub async fn download(&self, id: &str, max_bytes: u64) -> Result<Vec<u8>, DriveError> {
        let path = format!("files/{id}");
        let mut response = self.get(&path, &[("alt", "media")]).await?;
        let mut content = Vec::new();
        while let Some(chunk) = response.chunk().await? {
            if (content.len() + chunk.len()) as u64 > max_bytes {
                return Err(DriveError::TooLarge);
            }
            content.extend_from_slice(&chunk);
        }
        Ok(content)
    }

    async fn get(
        &self,
        path: &str,
        parameters: &[(&str, &str)],
    ) -> Result<reqwest::Response, DriveError> {
        let token = self.token().await?;
        let response = self
            .client
            .get(format!("{}/{path}", self.api))
            .query(&[("supportsAllDrives", "true")])
            .query(parameters)
            .bearer_auth(token)
            .send()
            .await?;
        Ok(response.error_for_status()?)
    }

    /// https://developers.google.com/identity/protocols/oauth2/service-account#httprest
    async fn token(&self) -> Result<String, DriveError> {
        let mut saved = self.token.lock().await;
        if let Some((token, end)) = saved.as_ref()
            && Instant::now() < *end
        {
            return Ok(token.clone());
        }

        let now = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs();
        let claims = json!({
            "iss": self.email, "scope": SCOPE, "aud": TOKEN_URL, "iat": now, "exp": now + 3600,
        });
        let encode = |bytes: &[u8]| BASE64_URL_SAFE_NO_PAD.encode(bytes);
        let signed = format!(
            "{}.{}",
            encode(br#"{"alg":"RS256","typ":"JWT"}"#),
            encode(claims.to_string().as_bytes())
        );
        let signature = self
            .key
            .choose_scheme(&[SignatureScheme::RSA_PKCS1_SHA256])
            .ok_or_else(|| rustls::Error::General("une clé RSA est attendue".into()))
            .and_then(|signer| signer.sign(signed.as_bytes()))
            .map_err(DriveError::Signature)?;
        let assertion = format!("{signed}.{}", encode(&signature));

        let answer: Token = self
            .client
            .post(&self.token_url)
            .form(&[
                ("grant_type", "urn:ietf:params:oauth:grant-type:jwt-bearer"),
                ("assertion", &assertion),
            ])
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        // Une minute de marge.
        let valid = Duration::from_secs(answer.expires_in.saturating_sub(60));
        *saved = Some((answer.access_token.clone(), Instant::now() + valid));
        Ok(answer.access_token)
    }
}

/// Un faux Drive. La commande `openssl` fabrique une clé à chaque test : aucune n'est dans le dépôt.
#[cfg(test)]
pub mod fake {
    use std::{collections::HashMap, error::Error, process::Command};

    use axum::{
        Form, Json, Router,
        extract::{Path, Query, State},
        http::{HeaderMap, StatusCode},
        response::{IntoResponse, Response},
        routing::{get, post},
    };
    use serde_json::{Value, json};
    use tokio::sync::mpsc::{UnboundedReceiver, UnboundedSender, unbounded_channel};

    use super::*;
    use crate::llm::fake::serve;

    pub use super::FOLDER;
    pub const PDF: &str = "application/pdf";

    /// (parent, id, nom, type, contenu)
    pub type Item = (
        &'static str,
        &'static str,
        &'static str,
        &'static str,
        &'static str,
    );

    pub struct Fake {
        pub drive: Drive,
        pub tokens: UnboundedReceiver<HashMap<String, String>>,
        pub public_key: String,
    }

    type Shared = (Vec<Item>, UnboundedSender<HashMap<String, String>>);

    fn describe((_, id, name, mime, content): &Item) -> Value {
        json!({ "id": id, "name": name, "mimeType": mime, "size": content.len().to_string(),
                "modifiedTime": "2026-12-01T10:00:00.000Z" })
    }

    fn is_known(headers: &HeaderMap) -> bool {
        headers
            .get("authorization")
            .is_some_and(|v| v == "Bearer jeton")
    }

    async fn list(
        State((items, _)): State<Shared>,
        headers: HeaderMap,
        Query(query): Query<HashMap<String, String>>,
    ) -> Response {
        if !is_known(&headers) {
            return StatusCode::UNAUTHORIZED.into_response();
        }
        let q = query.get("q").cloned().unwrap_or_default();
        // Une page par fichier, pour vérifier la pagination.
        let page: usize = query
            .get("pageToken")
            .and_then(|p| p.parse().ok())
            .unwrap_or(0);
        let children: Vec<_> = items
            .iter()
            .filter(|item| q == format!("'{}' in parents and trashed = false", item.0))
            .collect();
        let mut body = json!({ "files": children.get(page).map(|i| describe(i)).into_iter().collect::<Vec<_>>() });
        if page + 1 < children.len() {
            body["nextPageToken"] = json!((page + 1).to_string());
        }
        Json(body).into_response()
    }

    async fn file(
        State((items, _)): State<Shared>,
        headers: HeaderMap,
        Path(id): Path<String>,
        Query(query): Query<HashMap<String, String>>,
    ) -> Response {
        if !is_known(&headers) {
            return StatusCode::UNAUTHORIZED.into_response();
        }
        match items.iter().find(|item| item.1 == id) {
            Some(item) if query.get("alt").is_some_and(|alt| alt == "media") => {
                item.4.into_response()
            }
            Some(item) => Json(describe(item)).into_response(),
            None => StatusCode::NOT_FOUND.into_response(),
        }
    }

    async fn token(
        State((_, sender)): State<Shared>,
        Form(form): Form<HashMap<String, String>>,
    ) -> Json<Value> {
        let _ = sender.send(form);
        Json(json!({ "access_token": "jeton", "expires_in": 3599, "token_type": "Bearer" }))
    }

    pub async fn drive(folders: &[&str], items: Vec<Item>) -> Result<Fake, Box<dyn Error>> {
        let (sender, tokens) = unbounded_channel();
        let router = Router::new()
            .route("/files", get(list))
            .route("/files/{id}", get(file))
            .route("/token", post(token))
            .with_state((items, sender));
        let url = serve(router).await?;

        let private_key = openssl(
            &[
                "genpkey",
                "-algorithm",
                "RSA",
                "-pkeyopt",
                "rsa_keygen_bits:2048",
            ],
            "",
        )?;
        let public_key = openssl(&["pkey", "-pubout"], &private_key)?;
        let account = json!({ "client_email": "merly@projet.test", "private_key": private_key });
        let drive = Drive::new(DriveConfig {
            account: account.to_string().into_bytes(),
            folders: folders.iter().map(ToString::to_string).collect(),
        })?;
        Ok(Fake {
            drive: Drive {
                api: url.clone(),
                token_url: format!("{url}/token"),
                ..drive
            },
            tokens,
            public_key,
        })
    }

    pub fn openssl(arguments: &[&str], input: &str) -> Result<String, Box<dyn Error>> {
        use std::{io::Write, process::Stdio};
        let mut child = Command::new("openssl")
            .args(arguments)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()?;
        if let Some(mut stdin) = child.stdin.take() {
            stdin.write_all(input.as_bytes())?;
        }
        Ok(String::from_utf8(child.wait_with_output()?.stdout)?)
    }
}

#[cfg(test)]
mod tests {
    use serde_json::Value;

    use super::{
        fake::{FOLDER, PDF},
        *,
    };

    type TestResult = Result<(), Box<dyn std::error::Error>>;

    #[tokio::test]
    #[ignore = "demande openssl"]
    async fn les_livres_de_tous_les_dossiers_sont_trouves() -> TestResult {
        let items = vec![
            ("", "d1", "Romans", FOLDER, ""),
            ("", "d2", "Psychologie", FOLDER, ""),
            ("d1", "a", "Auteur - Un.pdf", PDF, "un"),
            ("d1", "sous", "Poésie", FOLDER, ""),
            ("sous", "b", "Deux.epub", "application/epub+zip", "deux"),
            // Une boucle de dossiers ne bloque pas la recherche.
            ("sous", "d1", "Romans", FOLDER, ""),
            ("d1", "c", "photo.jpg", "image/jpeg", "x"),
            ("d2", "d", "Trois.pdf", PDF, "trois"),
        ];
        let fake = fake::drive(&["d1", "d2"], items).await?;
        let mut files = fake.drive.list().await?;
        files.sort_by(|a, b| a.id.cmp(&b.id));
        let found: Vec<_> = files
            .iter()
            .map(|file| (file.id.as_str(), file.folder.as_str(), file.size))
            .collect();
        assert_eq!(
            found,
            [
                ("a", "Romans", Some(2)),
                ("b", "Poésie", Some(4)),
                ("d", "Psychologie", Some(5)),
            ]
        );
        assert_eq!(files[0].name, "Auteur - Un.pdf");
        Ok(())
    }

    #[tokio::test]
    #[ignore = "demande openssl"]
    async fn un_dossier_non_partage_est_nomme() -> TestResult {
        let items = vec![
            ("", "d1", "Romans", FOLDER, ""),
            ("d1", "a", "Un.pdf", PDF, "un"),
        ];
        let fake = fake::drive(&["d1", "prive"], items).await?;
        let error = fake.drive.list().await.err().ok_or("aucune erreur")?;
        assert!(
            matches!(&error, DriveError::NotShared(id) if id == "prive"),
            "{error}"
        );
        Ok(())
    }

    #[tokio::test]
    #[ignore = "demande openssl"]
    async fn un_fichier_trop_gros_n_est_pas_garde() -> TestResult {
        let items = vec![("d1", "a", "Un.pdf", PDF, "contenu")];
        let fake = fake::drive(&["d1"], items).await?;
        assert_eq!(fake.drive.download("a", 7).await?, b"contenu");
        let result = fake.drive.download("a", 6).await;
        assert!(matches!(result, Err(DriveError::TooLarge)));
        Ok(())
    }

    #[tokio::test]
    #[ignore = "demande openssl"]
    async fn le_jeton_est_signe_et_reutilise() -> TestResult {
        let items = vec![("d1", "a", "Un.pdf", PDF, "un")];
        let mut fake = fake::drive(&["d1"], items).await?;
        fake.drive.download("a", 10).await?;
        fake.drive.download("a", 10).await?;

        let form = fake.tokens.try_recv()?;
        assert!(fake.tokens.try_recv().is_err());
        assert_eq!(
            form["grant_type"],
            "urn:ietf:params:oauth:grant-type:jwt-bearer"
        );
        let (signed, signature) = form["assertion"].rsplit_once('.').ok_or("jwt")?;
        let (_, claims) = signed.split_once('.').ok_or("jwt")?;
        let claims: Value = serde_json::from_slice(&BASE64_URL_SAFE_NO_PAD.decode(claims)?)?;
        assert_eq!(claims["iss"], "merly@projet.test");
        assert_eq!(
            claims["scope"],
            "https://www.googleapis.com/auth/drive.readonly"
        );
        assert_eq!(
            claims["exp"].as_i64(),
            claims["iat"].as_i64().map(|t| t + 3600)
        );

        let folder = std::env::temp_dir().join(format!("merly-{}", std::process::id()));
        std::fs::create_dir_all(&folder)?;
        let path = |name: &str| folder.join(name).display().to_string();
        std::fs::write(path("cle"), &fake.public_key)?;
        std::fs::write(path("signature"), BASE64_URL_SAFE_NO_PAD.decode(signature)?)?;
        let (key, signature) = (path("cle"), path("signature"));
        let check = ["dgst", "-sha256", "-verify", &key, "-signature", &signature];
        let result = fake::openssl(&check, signed)?;
        std::fs::remove_dir_all(&folder)?;
        assert_eq!(result.trim(), "Verified OK");
        Ok(())
    }
}
