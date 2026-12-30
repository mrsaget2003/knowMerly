mod aide;
mod config;
mod conversation;
mod db;
mod http;
mod llm;
mod safety;
mod text;
mod waha;
mod webhook;

use std::{collections::HashMap, error::Error, net::Ipv6Addr, sync::Arc, time::Duration};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    routing::{get, post},
};
use serde_json::{Value, json};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tokio::{net::TcpListener, sync::Mutex};
use tracing_subscriber::EnvFilter;

use crate::{aide::Aide, config::Config, llm::Gemini, waha::Waha};

const MIGRATION_RETRY: Duration = Duration::from_secs(10);

type Turns = Arc<HashMap<String, Mutex<()>>>;

#[derive(Clone)]
struct AppState {
    pool: PgPool,
    waha: Waha,
    aide: Arc<Aide>,
    gemini: Arc<Gemini>,
    hmac_key: Arc<str>,
    allowed_chat_ids: Arc<[String]>,
    /// Une réponse à la fois par conversation.
    turns: Turns,
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let config = Config::from_env()?;
    // Connexion paresseuse : le serveur démarre même si la base est indisponible,
    // et /health le signale.
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(3))
        .connect_lazy(&config.database_url)?;
    tokio::spawn(migrate_until_ready(pool.clone()));
    if config.allowed_chat_ids.is_empty() {
        tracing::warn!("ALLOWED_CHAT_IDS est vide : Merly ne répondra à personne");
    }
    let state = AppState {
        pool,
        waha: Waha::new(config.waha)?,
        aide: Arc::new(Aide::load()?),
        gemini: Arc::new(Gemini::new(config.gemini)?),
        hmac_key: config.waha_hmac_key.into(),
        turns: turns(&config.allowed_chat_ids),
        allowed_chat_ids: config.allowed_chat_ids.into(),
    };

    // `[::]` est requis par le réseau privé de Railway.
    let listener = TcpListener::bind((Ipv6Addr::UNSPECIFIED, config.port)).await?;
    tracing::info!(port = config.port, "merly-api démarré");

    axum::serve(listener, app(state))
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    Ok(())
}

fn turns(chat_ids: &[String]) -> Turns {
    let turns = chat_ids.iter().map(|id| (id.clone(), Mutex::default()));
    Arc::new(turns.collect())
}

/// Réessaie tant que la base est indisponible, sans bloquer /health.
async fn migrate_until_ready(pool: PgPool) {
    while let Err(error) = db::migrate(&pool).await {
        tracing::warn!(%error, "migrations non appliquées, nouvel essai bientôt");
        tokio::time::sleep(MIGRATION_RETRY).await;
    }
    tracing::info!("migrations à jour");
}

fn app(state: AppState) -> Router {
    Router::new()
        .route("/health", get(health))
        .route("/webhooks/waha", post(webhook::receive))
        .with_state(state)
}

/// 200 si la base répond, 503 sinon.
async fn health(State(AppState { pool, .. }): State<AppState>) -> (StatusCode, Json<Value>) {
    match sqlx::query("select 1").execute(&pool).await {
        Ok(_) => (StatusCode::OK, Json(json!({ "status": "ok" }))),
        Err(_) => {
            tracing::warn!("base de données injoignable");
            (
                StatusCode::SERVICE_UNAVAILABLE,
                Json(json!({ "status": "database_unavailable" })),
            )
        }
    }
}

async fn shutdown_signal() {
    let ctrl_c = async {
        if tokio::signal::ctrl_c().await.is_err() {
            std::future::pending::<()>().await;
        }
    };

    #[cfg(unix)]
    let terminate = async {
        use tokio::signal::unix::{SignalKind, signal};
        match signal(SignalKind::terminate()) {
            Ok(mut stream) => {
                stream.recv().await;
            }
            Err(_) => std::future::pending().await,
        }
    };
    #[cfg(not(unix))]
    let terminate = std::future::pending::<()>();

    tokio::select! {
        () = ctrl_c => {}
        () = terminate => {}
    }
}
