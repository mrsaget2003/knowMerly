//! Journal technique. Jamais de contenu de message, de titre de livre ni de numéro.

use serde_json::Value;
use sqlx::PgPool;

/// Écrit à côté, sans faire attendre une réponse.
pub fn note(pool: &PgPool, kind: &'static str, meta: Value) {
    let pool = pool.clone();
    tokio::spawn(async move { record(&pool, kind, meta).await });
}

/// Un journal incomplet ne doit rien arrêter.
pub async fn record(pool: &PgPool, kind: &str, meta: Value) {
    let result = sqlx::query("insert into events (kind, meta) values ($1, $2::jsonb)")
        .bind(kind)
        .bind(meta.to_string())
        .execute(pool)
        .await;
    if let Err(error) = result {
        tracing::warn!(%error, kind, "événement non noté");
    }
}
