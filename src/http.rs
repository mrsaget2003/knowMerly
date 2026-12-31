//! Client HTTP commun à tous les services.

use std::time::Duration;

/// Le chiffrement de `ring`, déjà utilisé par sqlx, sert aussi aux appels HTTPS.
#[expect(
    deprecated,
    reason = "ring n'a pas le chiffrement post-quantique, mais évite de compiler aws-lc en C"
)]
pub fn builder(timeout: Duration) -> reqwest::ClientBuilder {
    // Une erreur veut seulement dire qu'il est déjà installé.
    let _ = rustls::crypto::ring::default_provider().install_default();
    reqwest::Client::builder().timeout(timeout)
}

pub fn client(timeout: Duration) -> Result<reqwest::Client, reqwest::Error> {
    builder(timeout).build()
}

/// S'arrête dès que la limite est dépassée, et ne rend rien.
pub async fn read(
    mut response: reqwest::Response,
    max_bytes: u64,
) -> Result<Option<Vec<u8>>, reqwest::Error> {
    let mut content = Vec::new();
    while let Some(chunk) = response.chunk().await? {
        if (content.len() + chunk.len()) as u64 > max_bytes {
            return Ok(None);
        }
        content.extend_from_slice(&chunk);
    }
    Ok(Some(content))
}
