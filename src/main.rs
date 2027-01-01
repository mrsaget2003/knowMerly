mod agenda;
mod aide;
mod config;
mod conversation;
mod db;
mod drive;
mod epub;
mod events;
mod http;
mod library;
mod llm;
mod memory;
mod retention;
mod safety;
mod scheduler;
mod settings;
mod text;
mod usage;
mod waha;
mod webhook;
mod wikisource;

use std::{
    collections::HashMap,
    error::Error,
    net::Ipv6Addr,
    sync::Arc,
    sync::{Mutex, PoisonError},
    time::Duration,
};

use axum::{
    Json, Router,
    extract::State,
    http::StatusCode,
    routing::{get, post},
};
use serde_json::{Value, json};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tokio::{net::TcpListener, sync::RwLock};
use tracing_subscriber::EnvFilter;

use crate::{
    aide::Aide, config::Config, drive::Drive, library::Library, llm::Gemini, settings::Live,
    waha::Waha, webhook::Turn, wikisource::Wikisource,
};

const MIGRATION_RETRY: Duration = Duration::from_secs(10);

type Turns = Arc<Mutex<HashMap<String, Arc<Turn>>>>;

#[derive(Clone)]
struct AppState {
    pool: PgPool,
    waha: Waha,
    aide: Arc<Aide>,
    gemini: Arc<Gemini>,
    library: Option<Arc<Library>>,
    wikisource: Option<Arc<Wikisource>>,
    admin_chat_id: Option<Arc<str>>,
    hmac_key: Arc<str>,
    allowed_chat_ids: Arc<[String]>,
    access_contact: Option<Arc<str>>,
    settings: Live,
    /// Le fuseau des rappels, comme « America/Port-au-Prince ».
    timezone: Arc<str>,
    /// Une par personne autorisée, créée à son premier message.
    turns: Turns,
    /// Tenu en lecture par chaque message en cours : l'arrêt du serveur les attend.
    busy: Arc<RwLock<()>>,
}

/// Railway laisse 60 s : RAILWAY_DEPLOYMENT_DRAINING_SECONDS.
const LAST_ANSWERS: Duration = Duration::from_secs(55);

#[tokio::main]
async fn main() -> Result<(), Box<dyn Error>> {
    tracing_subscriber::fmt()
        .with_env_filter(
            EnvFilter::try_from_default_env().unwrap_or_else(|_| EnvFilter::new("info")),
        )
        .init();

    let config = Config::from_env().map_err(|error| error.to_string())?;
    // Connexion paresseuse : le serveur démarre même si la base est indisponible,
    // et /health le signale.
    let pool = PgPoolOptions::new()
        .max_connections(5)
        .acquire_timeout(Duration::from_secs(3))
        .connect_lazy_with(db::options(&config.database_url)?);
    if config.access_contact.is_none() {
        tracing::warn!("ACCESS_CONTACT est vide : les inconnus n'auront aucune réponse");
    }
    let library = match config.drive {
        Some(drive) => Some(Arc::new(Library::new(Drive::new(drive)?))),
        None => {
            tracing::warn!("DRIVE_FOLDER_ID ou le compte de service manque : pas de bibliothèque");
            None
        }
    };
    let wikisource = Wikisource::new(config.wikisource_contact.as_deref())?;
    let settings = Live::new(config.settings);
    let gemini = Gemini::new(config.gemini, settings.clone())?.counted_in(pool.clone());
    let state = AppState {
        pool,
        library,
        wikisource: wikisource.map(Arc::new),
        admin_chat_id: config.admin_chat_id.map(Into::into),
        waha: Waha::new(config.waha)?,
        settings,
        timezone: config.timezone.into(),
        aide: Arc::new(Aide::load()?),
        gemini: Arc::new(gemini),
        hmac_key: config.waha_hmac_key.into(),
        turns: Turns::default(),
        access_contact: config.access_contact.map(Into::into),
        allowed_chat_ids: config.allowed_chat_ids.into(),
        busy: Arc::default(),
    };

    let busy = state.busy.clone();
    tokio::spawn(prepare(state.clone(), config.history_days));

    // `[::]` est requis par le réseau privé de Railway.
    let listener = TcpListener::bind((Ipv6Addr::UNSPECIFIED, config.port)).await?;
    tracing::info!(port = config.port, "merly-api démarré");

    axum::serve(listener, app(state))
        .with_graceful_shutdown(shutdown_signal())
        .await?;
    if !drain(&busy, LAST_ANSWERS).await {
        tracing::warn!("arrêt avant la fin d'une réponse");
    }
    Ok(())
}

impl AppState {
    /// La file d'une conversation.
    fn turn(&self, chat_id: &str) -> Arc<Turn> {
        let mut turns = self.turns.lock().unwrap_or_else(PoisonError::into_inner);
        turns.entry(chat_id.into()).or_default().clone()
    }

    /// Vrai si cette conversation a déjà été admise depuis le démarrage.
    fn has_turn(&self, chat_id: &str) -> bool {
        let turns = self.turns.lock().unwrap_or_else(PoisonError::into_inner);
        turns.contains_key(chat_id)
    }
}

#[cfg(test)]
impl AppState {
    /// Sans bibliothèque ni administrateur : à ajouter au besoin.
    fn for_tests(pool: PgPool, waha_url: &str, gemini: Gemini) -> Result<Self, Box<dyn Error>> {
        let allowed = ["111@lid".to_string()];
        Ok(Self {
            settings: gemini.settings(),
            gemini: Arc::new(gemini.counted_in(pool.clone())),
            pool,
            waha: Waha::new(config::WahaConfig {
                base_url: waha_url.into(),
                api_key: "cle".into(),
                session: "default".into(),
            })?,
            aide: Arc::new(Aide::load()?),
            library: None,
            wikisource: None,
            admin_chat_id: None,
            timezone: "America/Port-au-Prince".into(),
            hmac_key: "my-secret-key".into(),
            turns: Turns::default(),
            access_contact: None,
            allowed_chat_ids: allowed.into(),
            busy: Arc::default(),
        })
    }
}

/// Les tables d'abord, puis ce qui tourne sans fin : réglages, rappels, mémoire, effacement et livres.
async fn prepare(state: AppState, history_days: i32) {
    migrate_until_ready(state.pool.clone()).await;
    if let Err(error) = db::calendar(&state.pool, &state.timezone).await {
        tracing::error!(%error, "TIMEZONE est peut-être inconnu : Merly ne pourra pas répondre");
    }
    tokio::spawn(settings::keep(state.clone()));
    tokio::spawn(scheduler::keep(state.clone()));
    tokio::spawn(memory::keep(state.clone()));
    tokio::spawn(retention::keep(state.pool.clone(), history_days));
    if let Some(library) = state.library {
        library.keep_in_sync(state.pool).await;
    }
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

/// Attend la fin des réponses en cours, `max` au plus. Vrai si toutes sont parties.
async fn drain(busy: &RwLock<()>, max: Duration) -> bool {
    tokio::time::timeout(max, busy.write()).await.is_ok()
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
