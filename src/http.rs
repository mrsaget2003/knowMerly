//! Client HTTP commun à WAHA et Gemini.

use std::time::Duration;

/// Le chiffrement de `ring`, déjà utilisé par sqlx, sert aussi aux appels HTTPS.
#[expect(
    deprecated,
    reason = "ring n'a pas le chiffrement post-quantique, mais évite de compiler aws-lc en C"
)]
pub fn client(timeout: Duration) -> Result<reqwest::Client, reqwest::Error> {
    // Une erreur veut seulement dire qu'il est déjà installé.
    let _ = rustls::crypto::ring::default_provider().install_default();
    reqwest::Client::builder().timeout(timeout).build()
}
