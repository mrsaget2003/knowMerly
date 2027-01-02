//! Réglages du tableau de bord : relus toutes les 30 s dans la table `settings`.
//! En retour, le serveur y écrit son état, sous la clé `status`.

use std::{sync::Arc, time::Duration};

use serde_json::{Value, json};
use tokio::sync::watch;

use crate::{AppState, events};

const CHECK_EVERY: Duration = Duration::from_secs(30);
const MAX_MODELS: usize = 4;
const MAX_DEBOUNCE: u64 = 60;
/// La limite de WhatsApp pour un fichier, quand il passe en entier par la mémoire du serveur.
const MAX_FILE_MB: u64 = 100;
/// Plafond raisonnable de recherches web par personne et par jour.
const MAX_DAILY_SEARCHES: u64 = 1000;

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Settings {
    /// Merly ne répond plus, sauf en cas de détresse.
    pub paused: bool,
    /// Le modèle principal, puis ceux de secours, dans l'ordre d'essai.
    pub models: Vec<String>,
    /// Le silence à attendre avant de répondre à des messages rapprochés.
    pub debounce: Duration,
    pub max_file_bytes: u64,
    /// Merly peut chercher une information sur le web (grounding Gemini).
    pub web_search: bool,
    /// Recherches web autorisées par personne et par jour.
    pub web_search_daily: u32,
}

impl Settings {
    /// Une valeur inconnue ou invalide ne change rien.
    fn set(&mut self, key: &str, value: &Value) -> Option<()> {
        match key {
            "paused" => self.paused = value.as_bool()?,
            "models" => self.models = models(value)?,
            "debounce_seconds" => {
                let seconds = value.as_u64().filter(|n| *n <= MAX_DEBOUNCE)?;
                self.debounce = Duration::from_secs(seconds);
            }
            "max_file_mb" => {
                let size = value.as_u64().filter(|n| (1..=MAX_FILE_MB).contains(n))?;
                self.max_file_bytes = size << 20;
            }
            "web_search" => self.web_search = value.as_bool()?,
            "web_search_daily" => {
                let n = value.as_u64().filter(|n| *n <= MAX_DAILY_SEARCHES)?;
                self.web_search_daily = n as u32;
            }
            _ => return None,
        }
        Some(())
    }
}

fn models(value: &Value) -> Option<Vec<String>> {
    let is_name = |name: &&str| {
        (1..=60).contains(&name.len())
            && name
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
    };
    let models: Option<Vec<String>> = value
        .as_array()?
        .iter()
        .map(|name| name.as_str().filter(is_name).map(String::from))
        .collect();
    models.filter(|models| (1..=MAX_MODELS).contains(&models.len()))
}

/// Les réglages en cours, partagés par tout le serveur.
#[derive(Clone)]
pub struct Live(Arc<Shared>);

struct Shared {
    /// Ceux des variables d'environnement.
    defaults: Settings,
    current: watch::Sender<Settings>,
}

impl Live {
    pub fn new(defaults: Settings) -> Self {
        let current = watch::Sender::new(defaults.clone());
        Self(Arc::new(Shared { defaults, current }))
    }

    pub fn get(&self) -> Settings {
        self.0.current.borrow().clone()
    }

    fn apply(&self, rows: &[(String, Value)]) {
        let mut settings = self.0.defaults.clone();
        for (key, value) in rows {
            let known = [
                "paused",
                "models",
                "debounce_seconds",
                "max_file_mb",
                "web_search",
                "web_search_daily",
            ];
            if settings.set(key, value).is_none() && known.contains(&key.as_str()) {
                tracing::warn!(key, "réglage invalide, ignoré");
            }
        }
        if settings != self.get() {
            tracing::info!(?settings, "réglages changés");
            self.0.current.send_replace(settings);
        }
    }

    #[cfg(test)]
    pub fn change(&self, change: impl FnOnce(&mut Settings)) {
        self.0.current.send_modify(change);
    }
}

/// Ce que le dernier passage a vu.
#[derive(Default)]
struct Seen {
    whatsapp: String,
    /// L'heure de la dernière demande de synchronisation. Absente avant le premier passage.
    sync: Option<String>,
}

/// Ne s'arrête jamais. Si la base ne répond pas, les derniers réglages restent.
pub async fn keep(state: AppState) {
    let mut seen = Seen::default();
    loop {
        if let Err(error) = tick(&state, &mut seen).await {
            tracing::warn!(%error, "réglages non relus");
        }
        tokio::time::sleep(CHECK_EVERY).await;
    }
}

async fn tick(state: &AppState, seen: &mut Seen) -> Result<(), sqlx::Error> {
    let pool = &state.pool;
    let rows: Vec<(String, String, String)> =
        sqlx::query_as("select key, value::text, updated_at::text from settings")
            .fetch_all(pool)
            .await?;

    let sync = rows
        .iter()
        .find(|(key, ..)| key == "sync")
        .map(|(_, _, at)| at.clone())
        .unwrap_or_default();
    if let Some(last) = &seen.sync
        && *last != sync
        && let Some(library) = &state.library
    {
        library.wake.notify_one();
    }
    seen.sync = Some(sync);

    let values: Vec<(String, Value)> = rows
        .into_iter()
        .filter_map(|(key, value, _)| Some((key, serde_json::from_str(&value).ok()?)))
        .collect();
    state.settings.apply(&values);

    let whatsapp = state.waha.status().await;
    if whatsapp != seen.whatsapp {
        events::record(pool, "waha_status", json!({ "status": whatsapp })).await;
        seen.whatsapp.clone_from(&whatsapp);
    }

    let settings = state.settings.get();
    let status = json!({
        "whatsapp": whatsapp,
        "library": state.library.is_some(),
        "timezone": &*state.timezone,
        "paused": settings.paused,
        "models": settings.models,
        "debounce_seconds": settings.debounce.as_secs(),
        "max_file_mb": settings.max_file_bytes >> 20,
        "web_search": settings.web_search,
        "web_search_daily": settings.web_search_daily,
    });
    sqlx::query(
        "insert into settings (key, value) values ('status', $1::jsonb)
         on conflict (key) do update set value = excluded.value, updated_at = now()",
    )
    .bind(status.to_string())
    .execute(pool)
    .await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use axum::{Json, Router, routing::get};
    use sqlx::PgPool;
    use tokio::sync::Notify;

    use super::*;
    use crate::{
        AppState,
        drive::fake::drive,
        library::Library,
        llm::fake::{echo, serve},
    };

    type TestResult = Result<(), Box<dyn std::error::Error>>;

    fn defaults() -> Settings {
        Settings {
            paused: false,
            models: vec!["principal".into(), "secours".into()],
            debounce: Duration::from_secs(6),
            max_file_bytes: 40 << 20,
            web_search: false,
            web_search_daily: 20,
        }
    }

    fn row(key: &str, value: Value) -> (String, Value) {
        (key.into(), value)
    }

    #[test]
    fn le_tableau_de_bord_remplace_les_valeurs_du_serveur() {
        let live = Live::new(defaults());
        live.apply(&[
            row("paused", json!(true)),
            row("models", json!(["gemini-3.5-flash-lite"])),
            row("debounce_seconds", json!(0)),
            row("max_file_mb", json!(12)),
            row("web_search", json!(true)),
            row("web_search_daily", json!(50)),
        ]);
        assert_eq!(
            live.get(),
            Settings {
                paused: true,
                models: vec!["gemini-3.5-flash-lite".into()],
                debounce: Duration::ZERO,
                max_file_bytes: 12 << 20,
                web_search: true,
                web_search_daily: 50,
            }
        );
        // Une ligne retirée rend la valeur du serveur.
        live.apply(&[]);
        assert_eq!(live.get(), defaults());
    }

    /// Une erreur dans la base ne doit pas rendre Merly muette.
    #[test]
    fn une_valeur_invalide_est_ignoree() {
        let live = Live::new(defaults());
        for (key, value) in [
            ("paused", json!("oui")),
            ("models", json!([])),
            ("models", json!("principal")),
            ("models", json!(["principal", 3])),
            ("models", json!(["../v1/fichiers"])),
            ("models", json!(["a", "b", "c", "d", "e"])),
            ("debounce_seconds", json!(-1)),
            ("debounce_seconds", json!(3600)),
            ("max_file_mb", json!(0)),
            ("max_file_mb", json!(5000)),
            ("web_search", json!("oui")),
            ("web_search_daily", json!(-1)),
            ("web_search_daily", json!(5000)),
            ("daily_tokens", json!(1000)),
            ("inconnu", json!(1)),
        ] {
            live.apply(&[row(key, value.clone())]);
            assert_eq!(live.get(), defaults(), "{key} {value}");
        }
    }

    async fn set(pool: &PgPool, key: &str, value: Value) -> Result<(), sqlx::Error> {
        sqlx::query(
            "insert into settings (key, value) values ($1, $2::jsonb)
             on conflict (key) do update set value = excluded.value, updated_at = clock_timestamp()",
        )
        .bind(key)
        .bind(value.to_string())
        .execute(pool)
        .await?;
        Ok(())
    }

    async fn status(pool: &PgPool) -> Result<Value, Box<dyn std::error::Error>> {
        let text: String =
            sqlx::query_scalar("select value::text from settings where key = 'status'")
                .fetch_one(pool)
                .await?;
        Ok(serde_json::from_str(&text)?)
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL et openssl"]
    async fn le_serveur_relit_les_reglages_et_publie_son_etat(pool: PgPool) -> TestResult {
        let session = get(async || Json(json!({ "name": "default", "status": "WORKING" })));
        let url = serve(Router::new().route("/api/sessions/default", session)).await?;
        let mut state = AppState::for_tests(pool.clone(), &url, echo().await?.0)?;
        state.library = Some(Library::new(drive(&["d1"], vec![]).await?.drive).into());
        let mut seen = Seen::default();

        set(&pool, "debounce_seconds", json!(2)).await?;
        tick(&state, &mut seen).await?;
        tick(&state, &mut seen).await?;

        assert_eq!(state.settings.get().debounce, Duration::from_secs(2));
        assert_eq!(
            status(&pool).await?,
            json!({
                "whatsapp": "WORKING", "library": true, "timezone": "America/Port-au-Prince",
                "paused": false, "models": ["principal", "secours"],
                "debounce_seconds": 2, "max_file_mb": 40,
                "web_search": false, "web_search_daily": 20,
            })
        );
        // Un événement par changement, pas toutes les 30 secondes.
        let events: Vec<String> =
            sqlx::query_scalar("select meta->>'status' from events where kind = 'waha_status'")
                .fetch_all(&pool)
                .await?;
        assert_eq!(events, ["WORKING"]);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn sans_whatsapp_ni_bibliotheque_l_etat_le_dit(pool: PgPool) -> TestResult {
        let state = AppState::for_tests(pool.clone(), "http://127.0.0.1:1", echo().await?.0)?;
        tick(&state, &mut Seen::default()).await?;
        let status = status(&pool).await?;
        assert_eq!(status["whatsapp"], "UNREACHABLE");
        assert_eq!(status["library"], false);
        Ok(())
    }

    async fn woken(wake: &Notify) -> bool {
        tokio::time::timeout(Duration::from_millis(50), wake.notified())
            .await
            .is_ok()
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL et openssl"]
    async fn chaque_demande_de_synchronisation_compte_une_fois(pool: PgPool) -> TestResult {
        let mut state = AppState::for_tests(pool.clone(), "http://127.0.0.1:1", echo().await?.0)?;
        let library = std::sync::Arc::new(Library::new(drive(&["d1"], vec![]).await?.drive));
        state.library = Some(library.clone());
        let mut seen = Seen::default();

        // Au démarrage, les livres se synchronisent déjà.
        set(&pool, "sync", json!(true)).await?;
        tick(&state, &mut seen).await?;
        assert!(!woken(&library.wake).await);

        set(&pool, "sync", json!(true)).await?;
        tick(&state, &mut seen).await?;
        assert!(woken(&library.wake).await);
        tick(&state, &mut seen).await?;
        assert!(!woken(&library.wake).await);
        Ok(())
    }
}
