//! Messages entrants : signature, filtre, doublons, puis réponse.

use axum::{
    body::Bytes,
    extract::State,
    http::{HeaderMap, StatusCode},
};
use hmac::{Hmac, KeyInit, Mac};
use serde::Deserialize;
use serde_json::json;
use sha2::{Digest, Sha256, Sha512};
use tokio::sync::Mutex;

use crate::{
    AppState,
    conversation::{self, TROUBLE},
    db, events,
    safety::is_distress,
};

#[derive(Deserialize)]
struct Event {
    event: String,
    #[serde(default)]
    payload: serde_json::Value,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Message {
    id: String,
    from: String,
    from_me: bool,
    body: Option<String>,
    #[serde(default)]
    has_media: bool,
}

impl Message {
    /// Absent pour un audio ou une image.
    fn text(&self) -> Option<&str> {
        let body = self.body.as_deref()?;
        (!self.has_media && !body.trim().is_empty()).then_some(body)
    }
}

/// Une conversation.
#[derive(Default)]
pub struct Turn {
    /// Une réponse à la fois.
    speaking: Mutex<()>,
    waiting: Mutex<Waiting>,
}

/// Des messages rapprochés, qui auront une seule réponse.
#[derive(Default)]
struct Waiting {
    texts: Vec<String>,
    /// Augmente à chaque message : seul le dernier répond.
    last: usize,
}

/// Répond avant de traiter le message. En cas de panne de la base, le 503 demande
/// à WAHA de renvoyer le message plus tard.
pub async fn receive(State(state): State<AppState>, headers: HeaderMap, body: Bytes) -> StatusCode {
    let signature = headers
        .get("X-Webhook-Hmac")
        .and_then(|value| value.to_str().ok())
        .unwrap_or_default();
    if !signature_is_valid(state.hmac_key.as_bytes(), &body, signature) {
        tracing::warn!("webhook refusé : signature invalide");
        return StatusCode::UNAUTHORIZED;
    }

    let Ok(event) = serde_json::from_slice::<Event>(&body) else {
        return StatusCode::BAD_REQUEST;
    };
    if event.event != "message" {
        return StatusCode::OK;
    }
    let Ok(message) = serde_json::from_value::<Message>(event.payload) else {
        return StatusCode::BAD_REQUEST;
    };
    // Les messages de Merly, les groupes, les statuts et les chaînes n'ont jamais de réponse.
    if message.from_me {
        return StatusCode::OK;
    }
    if !is_private(&message.from) {
        events::note(&state.pool, "message_ignored", json!({ "reason": "group" }));
        return StatusCode::OK;
    }
    match is_accepted(&state, &message.from).await {
        Ok(true) => {}
        Ok(false) => {
            events::note(
                &state.pool,
                "message_ignored",
                json!({ "reason": "not_allowed" }),
            );
            let busy = state.busy.clone().read_owned().await;
            tokio::spawn(async move {
                refuse(&state, &message).await;
                drop(busy);
            });
            return StatusCode::OK;
        }
        Err(()) => return StatusCode::SERVICE_UNAVAILABLE,
    }

    let distress = message.body.as_deref().is_some_and(is_distress);
    match db::claim_message(&state.pool, &message.id).await {
        Ok(true) => {}
        Ok(false) => return StatusCode::OK,
        // L'aide n'attend pas que la base revienne.
        Err(error) if distress => tracing::error!(%error, "détresse traitée sans la base"),
        Err(error) => {
            tracing::error!(%error, "message non enregistré");
            return StatusCode::SERVICE_UNAVAILABLE;
        }
    }
    events::note(&state.pool, "message_received", json!({}));
    let busy = state.busy.clone().read_owned().await;
    if distress {
        let question = message.body.unwrap_or_default();
        tokio::spawn(async move {
            help(&state, &message.from, &question).await;
            drop(busy);
        });
    } else {
        // Avant de répondre à WAHA, pour garder l'ordre des messages.
        let rank = queue(&state, &message).await;
        tokio::spawn(async move {
            answer(state, message, rank).await;
            drop(busy);
        });
    }
    StatusCode::OK
}

/// Met un message de conversation en attente et rend son rang. Une commande n'attend pas,
/// et /effacer oublie aussi ce qui attendait.
async fn queue(state: &AppState, message: &Message) -> Option<usize> {
    let text = message.text()?;
    let turn = state.turn(&message.from);
    let mut waiting = turn.waiting.lock().await;
    if let Some((name, _)) = conversation::command(text) {
        if name == "effacer" {
            waiting.texts.clear();
        }
        return None;
    }
    waiting.texts.push(text.into());
    waiting.last += 1;
    Some(waiting.last)
}

/// Passe avant l'accord, les commandes et la conversation. Fonctionne sans la base.
async fn help(state: &AppState, chat_id: &str, question: &str) {
    let contacts = match db::contacts(&state.pool, chat_id).await {
        Ok(contacts) => contacts,
        Err(error) => {
            tracing::error!(%error, "proches de confiance illisibles");
            Vec::new()
        }
    };
    let text = state.aide.distress_message(&contacts);
    if let Err(error) = state.waha.send_text(chat_id, &text).await {
        tracing::error!(%error, "message d'aide non envoyé");
        return;
    }
    events::note(&state.pool, "crisis_detected", json!({}));

    // Gemini lira cet échange : les proches n'y figurent pas.
    let kept = contacts.iter().fold(text, |text, contact| {
        text.replace(&format!("\n{contact}"), "")
    });
    if let Err(error) = db::save_exchange(&state.pool, chat_id, question, &kept).await {
        tracing::error!(%error, "échange non enregistré");
    }
}

/// `rank` : le rang d'un message de conversation, donné par `queue`.
async fn answer(state: AppState, message: Message, rank: Option<usize>) {
    let turn = state.turn(&message.from);
    // Avant l'accord, chaque réponse compte : rien n'est regroupé.
    let agreed = db::has_consented(&state.pool, &message.from).await;
    if rank.is_some() && matches!(agreed, Ok(Some(true))) {
        tokio::time::sleep(state.settings.get().debounce).await;
    }
    let _speaking = turn.speaking.lock().await;
    let group = match rank {
        Some(rank) => {
            let mut waiting = turn.waiting.lock().await;
            // Un message plus récent répondra pour tous, ou /effacer est passé.
            if waiting.last != rank || waiting.texts.is_empty() {
                return;
            }
            Some(std::mem::take(&mut waiting.texts).join("\n"))
        }
        None => None,
    };
    if let Some(text) = &group
        && is_distress(text)
    {
        return help(&state, &message.from, text).await;
    }
    if let Err(error) = state.waha.start_typing(&message.from).await {
        tracing::debug!(%error, "indicateur d'écriture non envoyé");
    }
    let text = group.as_deref().or(message.text());
    let reply = conversation::reply(&state, &message.from, text)
        .await
        .unwrap_or_else(|error| {
            tracing::error!(%error, "réponse impossible");
            conversation::say(TROUBLE)
        });
    if let Err(error) = state.waha.send_text(&message.from, &reply.text).await {
        tracing::error!(%error, "réponse non envoyée");
        return;
    }
    events::note(&state.pool, "reply_sent", json!({}));
    if let Err(error) = conversation::sent(&state.pool, &message.from, text, &reply).await {
        tracing::error!(%error, "échange non enregistré");
    }
}

/// `signature` : HMAC SHA-512 du corps brut, en hexadécimal. Comparaison à temps constant.
fn signature_is_valid(key: &[u8], body: &[u8], signature: &str) -> bool {
    let bytes: Option<Vec<u8>> = signature
        .as_bytes()
        .chunks(2)
        .map(|pair| u8::from_str_radix(std::str::from_utf8(pair).ok()?, 16).ok())
        .collect();
    let (Some(bytes), Ok(mac)) = (bytes, Hmac::<Sha512>::new_from_slice(key)) else {
        return false;
    };
    mac.chain_update(body).verify_slice(&bytes).is_ok()
}

/// Seules les conversations privées finissent par `@c.us` ou `@lid`.
fn is_private(chat_id: &str) -> bool {
    chat_id.ends_with("@c.us") || chat_id.ends_with("@lid")
}

/// Autorisé par ALLOWED_CHAT_IDS ou par le tableau de bord. `Err` : impossible à savoir
/// pour l'instant, WAHA renverra le message.
async fn is_accepted(state: &AppState, chat_id: &str) -> Result<bool, ()> {
    if state.allowed_chat_ids.iter().any(|id| id == chat_id) {
        return Ok(true);
    }
    let failed = |error: &dyn std::fmt::Display| {
        tracing::error!(%error, "autorisation illisible");
        // Une personne déjà admise reste servie pendant une panne : la détresse n'attend pas.
        state.has_turn(chat_id).then_some(true).ok_or(())
    };
    match db::is_granted(&state.pool, chat_id).await {
        Ok(true) => return Ok(true),
        Ok(false) => {}
        Err(error) => return failed(&error),
    }
    // Premier message d'un numéro ajouté au tableau de bord.
    let phone = match chat_id.strip_suffix("@c.us") {
        Some(phone) => Some(phone.to_string()),
        None => match state.waha.phone_of(chat_id).await {
            Ok(phone) => phone,
            Err(error) => return failed(&error),
        },
    };
    let Some(phone) = phone else {
        return Ok(false);
    };
    match db::grant(&state.pool, &phone, chat_id).await {
        Ok(granted) => Ok(granted),
        Err(error) => failed(&error),
    }
}

/// Dit à un inconnu comment demander l'accès. Son message n'est ni lu par Gemini ni gardé.
async fn refuse(state: &AppState, message: &Message) {
    let Some(contact) = &state.access_contact else {
        return;
    };
    let access = format!(
        "Bonjour, je suis Merly. Ce numéro n'a pas encore accès. Pour le demander, écrivez à {contact}."
    );
    // En détresse, les numéros d'aide partent tout de suite, même à un inconnu.
    let text = if message.body.as_deref().is_some_and(is_distress) {
        format!("{}\n\n{access}", state.aide.distress_message(&[]))
    } else {
        if state.settings.get().paused {
            return;
        }
        let sender: String = Sha256::digest(&message.from)
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        match db::refusal_due(&state.pool, &sender).await {
            Ok(true) => access,
            Ok(false) => return,
            Err(error) => return tracing::error!(%error, "réponse d'accès non comptée"),
        }
    };
    if let Err(error) = state.waha.send_text(&message.from, &text).await {
        tracing::error!(%error, "réponse d'accès non envoyée");
    }
}

#[cfg(test)]
mod tests {
    use std::{
        sync::{
            Arc,
            atomic::{AtomicUsize, Ordering},
        },
        time::Duration,
    };

    use axum::{
        Json, Router,
        extract::Path,
        routing::{get, post},
    };
    use serde_json::{Value, json};
    use sqlx::PgPool;
    use tokio::{
        sync::{RwLock, mpsc},
        time::timeout,
    };

    use super::*;
    use crate::settings::Live;
    use crate::{
        app,
        llm::fake::{self, Requests, serve},
    };

    type TestResult = Result<(), Box<dyn std::error::Error>>;

    /// Exemple publié par WAHA : https://waha.devlike.pro/docs/how-to/events/#hmac-authentication
    const WAHA_KEY: &str = "my-secret-key";
    const WAHA_BODY: &str = r#"{"event":"message","session":"default","engine":"WEBJS"}"#;
    const WAHA_HMAC: &str = "208f8a55dde9e05519e898b10b89bf0d0b3b0fdf11fdbf09b6b90476301b98d8097c462b2b17a6ce93b6b47a136cf2e78a33a63f6752c2c1631777076153fa89";

    const ALLOWED: &str = "111@lid";

    fn valid(body: &str, signature: &str) -> bool {
        signature_is_valid(WAHA_KEY.as_bytes(), body.as_bytes(), signature)
    }

    #[test]
    fn la_signature_de_waha_est_acceptee() {
        assert!(valid(WAHA_BODY, WAHA_HMAC));
    }

    #[test]
    fn une_signature_fausse_est_refusee() {
        assert!(!valid(&WAHA_BODY.replace("default", "autre"), WAHA_HMAC));
        for signature in ["", "zz", "é", &WAHA_HMAC[..126], &WAHA_HMAC[1..]] {
            assert!(!valid(WAHA_BODY, signature), "{signature}");
        }
    }

    #[test]
    fn seules_les_conversations_privees_comptent() {
        assert!(is_private("111@lid") && is_private("509@c.us"));
        for from in ["9@g.us", "status@broadcast", "7@newsletter", ""] {
            assert!(!is_private(from), "{from}");
        }
    }

    struct Bench {
        url: String,
        sent: mpsc::UnboundedReceiver<(Option<String>, Value)>,
        typing: mpsc::UnboundedReceiver<Value>,
        gemini: Requests,
        settings: Live,
        busy: Arc<RwLock<()>>,
        client: reqwest::Client,
    }

    impl Bench {
        /// Le vrai serveur, devant un faux WAHA qui note ce qu'il reçoit.
        async fn start(pool: PgPool) -> Result<Self, Box<dyn std::error::Error>> {
            Self::start_with(pool, 0, None).await
        }

        /// Les `failures` premiers envois échouent.
        async fn start_with(
            pool: PgPool,
            failures: usize,
            debounce: Option<Duration>,
        ) -> Result<Self, Box<dyn std::error::Error>> {
            let (sender, sent) = mpsc::unbounded_channel();
            let (typing_sender, typing) = mpsc::unbounded_channel();
            let left = Arc::new(AtomicUsize::new(failures));
            let waha = Router::new().route(
                "/api/sendText",
                post(async move |headers: HeaderMap, Json(body): Json<Value>| {
                    let failed = left
                        .try_update(Ordering::SeqCst, Ordering::SeqCst, |n| n.checked_sub(1))
                        .is_ok();
                    if failed {
                        return StatusCode::INTERNAL_SERVER_ERROR;
                    }
                    let key = headers.get("x-api-key").and_then(|v| v.to_str().ok());
                    let _ = sender.send((key.map(String::from), body));
                    StatusCode::CREATED
                }),
            );
            let waha = waha.route(
                "/api/startTyping",
                post(async move |Json(body): Json<Value>| {
                    let _ = typing_sender.send(body);
                }),
            );
            let (gemini, requests) = fake::echo().await?;
            let state = AppState::for_tests(pool, &serve(waha).await?, gemini)?;
            if let Some(debounce) = debounce {
                state
                    .settings
                    .change(|settings| settings.debounce = debounce);
            }
            Ok(Self {
                settings: state.settings.clone(),
                busy: state.busy.clone(),
                url: serve(app(state)).await?,
                sent,
                typing,
                gemini: requests,
                client: reqwest::Client::new(),
            })
        }

        async fn post_signed(&self, body: String, signature: &str) -> Result<u16, reqwest::Error> {
            let response = self
                .client
                .post(format!("{}/webhooks/waha", self.url))
                .header("X-Webhook-Hmac", signature)
                .body(body)
                .send()
                .await?;
            Ok(response.status().as_u16())
        }

        async fn post(&self, event: Value) -> Result<u16, reqwest::Error> {
            let body = event.to_string();
            let signature = sign(body.as_bytes());
            self.post_signed(body, &signature).await
        }

        async fn next_text(&mut self) -> Option<String> {
            let (_, body) = timeout(Duration::from_secs(10), self.sent.recv())
                .await
                .ok()??;
            body["text"].as_str().map(String::from)
        }
    }

    fn sign(body: &[u8]) -> String {
        let mac = Hmac::<Sha512>::new_from_slice(WAHA_KEY.as_bytes());
        let bytes = mac.map(|mac| mac.chain_update(body).finalize().into_bytes());
        bytes
            .iter()
            .flatten()
            .map(|byte| format!("{byte:02x}"))
            .collect()
    }

    fn incoming(id: &str, from: &str, body: &str) -> Value {
        json!({ "event": "message", "session": "default", "payload": {
            "id": id, "from": from, "fromMe": false, "body": body, "hasMedia": false,
        }})
    }

    async fn agree(pool: &PgPool) -> Result<(), sqlx::Error> {
        db::mark_informed(pool, ALLOWED).await?;
        db::give_consent(pool, ALLOWED).await
    }

    fn unreachable_pool() -> Result<PgPool, sqlx::Error> {
        sqlx::postgres::PgPoolOptions::new()
            .acquire_timeout(Duration::from_millis(200))
            .connect_lazy("postgres://personne@127.0.0.1:1/rien")
    }

    #[tokio::test]
    async fn sans_bonne_signature_401() -> TestResult {
        let bench = Bench::start(unreachable_pool()?).await?;
        let body = incoming("m1", ALLOWED, "bonsoir").to_string();
        assert_eq!(bench.post_signed(body.clone(), "").await?, 401);
        assert_eq!(bench.post_signed(body, WAHA_HMAC).await?, 401);
        Ok(())
    }

    #[tokio::test]
    async fn signe_mais_illisible_400() -> TestResult {
        let bench = Bench::start(unreachable_pool()?).await?;
        assert_eq!(bench.post(json!("bonsoir")).await?, 400);
        Ok(())
    }

    /// WAHA renvoie le message plus tard s'il ne reçoit pas de succès.
    #[tokio::test]
    async fn base_en_panne_503() -> TestResult {
        let bench = Bench::start(unreachable_pool()?).await?;
        assert_eq!(bench.post(incoming("m1", ALLOWED, "bonsoir")).await?, 503);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn repond_avec_gemini_et_montre_qu_elle_ecrit(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        let mut bench = Bench::start(pool).await?;
        assert_eq!(bench.post(incoming("m1", ALLOWED, "bonsoir")).await?, 200);

        let sent = timeout(Duration::from_secs(5), bench.sent.recv()).await?;
        let expected =
            json!({ "session": "default", "chatId": ALLOWED, "text": "Réponse à bonsoir" });
        assert_eq!(sent, Some((Some("cle".to_string()), expected)));
        let expected = json!({ "session": "default", "chatId": ALLOWED });
        assert_eq!(bench.typing.try_recv().ok(), Some(expected));
        Ok(())
    }

    const CONTACT: &str = "acces@exemple.test";

    /// Un WAHA qui connaît le numéro derrière l'identifiant masqué « 333 ».
    async fn guarded(
        pool: PgPool,
    ) -> Result<(String, mpsc::UnboundedReceiver<(String, String)>), Box<dyn std::error::Error>>
    {
        let (sender, sent) = mpsc::unbounded_channel();
        let waha = Router::new()
            .route(
                "/api/sendText",
                post(async move |Json(body): Json<Value>| {
                    let field = |name: &str| body[name].as_str().unwrap_or_default().to_string();
                    let _ = sender.send((field("chatId"), field("text")));
                }),
            )
            .route(
                "/api/default/lids/{lid}",
                get(async move |Path(lid): Path<String>| {
                    let pn = (lid == "333").then_some("50933330000@c.us");
                    Json(json!({ "lid": format!("{lid}@lid"), "pn": pn }))
                }),
            );
        let (gemini, _) = fake::echo().await?;
        let mut state = AppState::for_tests(pool, &serve(waha).await?, gemini)?;
        state.access_contact = Some(CONTACT.into());
        Ok((serve(app(state)).await?, sent))
    }

    async fn deliver(url: &str, id: &str, from: &str, body: &str) -> Result<u16, reqwest::Error> {
        let body = incoming(id, from, body).to_string();
        let response = reqwest::Client::new()
            .post(format!("{url}/webhooks/waha"))
            .header("X-Webhook-Hmac", sign(body.as_bytes()))
            .body(body)
            .send()
            .await?;
        Ok(response.status().as_u16())
    }

    async fn next(
        sent: &mut mpsc::UnboundedReceiver<(String, String)>,
    ) -> Option<(String, String)> {
        timeout(Duration::from_secs(2), sent.recv()).await.ok()?
    }

    async fn grant(pool: &PgPool, phone: &str) -> Result<(), sqlx::Error> {
        sqlx::query("insert into access (phone, name) values ($1, 'Amie')")
            .bind(phone)
            .execute(pool)
            .await?;
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_numero_ajoute_au_tableau_de_bord_recoit_une_reponse(pool: PgPool) -> TestResult {
        grant(&pool, "50933330000").await?;
        grant(&pool, "50944440000").await?;
        let (url, mut sent) = guarded(pool.clone()).await?;

        for (id, from) in [("m1", "333@lid"), ("m2", "50944440000@c.us")] {
            assert_eq!(deliver(&url, id, from, "bonsoir").await?, 200);
            let (to, text) = next(&mut sent).await.ok_or("aucune réponse")?;
            assert_eq!(to, from);
            assert!(!text.contains(CONTACT), "{text}");
        }
        let allowed = db::allowed(&pool, &[ALLOWED.to_string()]).await?;
        assert_eq!(allowed, ["111@lid", "333@lid", "50944440000@c.us"]);

        // Retiré du tableau de bord : de nouveau un inconnu.
        sqlx::query("delete from access").execute(&pool).await?;
        assert_eq!(deliver(&url, "m3", "333@lid", "encore").await?, 200);
        let (_, text) = next(&mut sent).await.ok_or("aucune réponse")?;
        assert!(text.contains(CONTACT), "{text}");
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_inconnu_apprend_une_fois_par_jour_comment_demander_l_acces(
        pool: PgPool,
    ) -> TestResult {
        let (url, mut sent) = guarded(pool.clone()).await?;
        assert_eq!(deliver(&url, "m1", "999@lid", "bonjour").await?, 200);
        let (to, text) = next(&mut sent).await.ok_or("aucune réponse")?;
        assert_eq!(to, "999@lid");
        assert!(text.contains(CONTACT), "{text}");

        for (id, from) in [
            ("m2", "999@lid"),
            ("m3", "9@g.us"),
            ("m4", "status@broadcast"),
        ] {
            assert_eq!(deliver(&url, id, from, "allô ?").await?, 200);
        }
        assert_eq!(next(&mut sent).await, None);

        // La détresse n'attend pas le lendemain, et reçoit les numéros d'aide.
        assert_eq!(deliver(&url, "m5", "999@lid", "je veux mourir").await?, 200);
        let (_, text) = next(&mut sent).await.ok_or("aucune aide")?;
        assert!(
            text.contains("en sécurité") && text.contains(CONTACT),
            "{text}"
        );

        // Rien de ce qu'il a écrit ni de son identifiant n'est gardé.
        let kept: Vec<String> = sqlx::query_scalar(
            "select sender from refusals union all select chat_id from messages",
        )
        .fetch_all(&pool)
        .await?;
        assert!(kept.iter().all(|row| !row.contains("999")), "{kept:?}");
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_doublon_ne_recoit_qu_une_reponse(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        let mut bench = Bench::start(pool).await?;
        for (id, body) in [("m1", "un"), ("m1", "un"), ("m2", "deux")] {
            assert_eq!(bench.post(incoming(id, ALLOWED, body)).await?, 200);
        }
        assert_eq!(
            bench.next_text().await.as_deref(),
            Some("Réponse à un\ndeux")
        );
        tokio::time::sleep(Duration::from_millis(800)).await;
        assert!(bench.sent.try_recv().is_err());
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn les_autres_sont_ignores_sans_trace(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        let mut bench = Bench::start(pool.clone()).await?;
        let status = json!({ "event": "session.status", "payload": { "status": "WORKING" } });
        assert_eq!(bench.post(status).await?, 200);
        assert_eq!(bench.post(incoming("m1", "222@lid", "inconnu")).await?, 200);
        assert_eq!(bench.post(incoming("m2", "9@g.us", "groupe")).await?, 200);
        assert_eq!(bench.post(incoming("m3", ALLOWED, "bonsoir")).await?, 200);

        assert_eq!(
            bench.next_text().await.as_deref(),
            Some("Réponse à bonsoir")
        );
        let ids: Vec<String> = sqlx::query_scalar("select message_id from processed")
            .fetch_all(&pool)
            .await?;
        assert_eq!(ids, ["m3"]);

        // Le journal dit pourquoi, jamais qui.
        let events = events(&pool, 4).await?;
        let expected = [
            ("message_ignored", r#"{"reason": "group"}"#),
            ("message_ignored", r#"{"reason": "not_allowed"}"#),
            ("message_received", "{}"),
            ("reply_sent", "{}"),
        ];
        assert_eq!(events, expected.map(|(k, m)| (k.into(), m.into())));
        Ok(())
    }

    /// Les événements notés, une fois qu'il y en a `count`.
    async fn events(pool: &PgPool, count: usize) -> Result<Vec<(String, String)>, sqlx::Error> {
        let mut found = Vec::new();
        for _ in 0..50 {
            found = sqlx::query_as(
                "select kind, meta::text from events where chat_id is null
                 and kind not in ('llm_error', 'quota_reached') order by 1, 2",
            )
            .fetch_all(pool)
            .await?;
            if found.len() >= count {
                break;
            }
            tokio::time::sleep(Duration::from_millis(100)).await;
        }
        Ok(found)
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn l_accord_l_effacement_et_la_detresse_sont_notes_sans_nom(pool: PgPool) -> TestResult {
        db::mark_informed(&pool, ALLOWED).await?;
        let mut bench = Bench::start(pool.clone()).await?;
        for (id, body) in [
            ("m1", "oui"),
            ("m2", "/effacer"),
            ("m3", "je n'en peux plus"),
        ] {
            assert_eq!(bench.post(incoming(id, ALLOWED, body)).await?, 200);
            bench.next_text().await;
        }
        let kinds: Vec<String> = events(&pool, 8).await?.into_iter().map(|e| e.0).collect();
        let expected = [
            "consent_given",
            "crisis_detected",
            "history_erased",
            "message_received",
            "message_received",
            "message_received",
            "reply_sent",
            "reply_sent",
        ];
        assert_eq!(kinds, expected);
        Ok(())
    }

    /// Railway arrête l'ancien serveur à chaque mise à jour.
    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn l_arret_attend_les_reponses_en_cours(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        let mut bench = Bench::start(pool).await?;
        assert!(crate::drain(&bench.busy, Duration::from_millis(50)).await);
        assert_eq!(bench.post(incoming("m1", ALLOWED, "bonsoir")).await?, 200);
        assert!(!crate::drain(&bench.busy, Duration::from_millis(20)).await);
        assert!(crate::drain(&bench.busy, Duration::from_secs(10)).await);
        assert_eq!(
            bench
                .sent
                .try_recv()
                .ok()
                .map(|(_, body)| body["text"].clone()),
            Some(json!("Réponse à bonsoir"))
        );
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn audio_ou_image_recoit_une_explication(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        let mut bench = Bench::start(pool).await?;
        let mut event = incoming("m1", ALLOWED, "");
        event["payload"]["hasMedia"] = json!(true);
        assert_eq!(bench.post(event).await?, 200);
        assert_eq!(
            bench.next_text().await.as_deref(),
            Some("Pour l'instant, je ne lis que les messages écrits.")
        );
        Ok(())
    }

    /// Le message d'aide part même si la base est en panne et si WAHA échoue deux fois.
    #[tokio::test]
    async fn la_detresse_passe_malgre_les_pannes() -> TestResult {
        let mut bench = Bench::start_with(unreachable_pool()?, 2, None).await?;
        let event = incoming("m1", ALLOWED, "je n'en peux plus");
        assert_eq!(bench.post(event).await?, 200);
        let text = bench.next_text().await.unwrap_or_default();
        assert!(text.contains("+509 29 19 9000"), "{text}");
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn la_pause_n_arrete_jamais_l_aide(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        let mut bench = Bench::start(pool).await?;
        bench.settings.change(|settings| settings.paused = true);
        // Même coupée en deux messages.
        for (id, text) in [
            ("m1", "je n'en peux plus"),
            ("m2", "je veux"),
            ("m3", "mourir"),
        ] {
            bench.post(incoming(id, ALLOWED, text)).await?;
        }
        for _ in 0..2 {
            let text = bench.next_text().await.unwrap_or_default();
            assert!(text.contains("+509 29 19 9000"), "{text}");
        }
        assert!(bench.gemini.try_recv().is_err());
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn la_detresse_passe_avant_l_accord(pool: PgPool) -> TestResult {
        let mut bench = Bench::start(pool.clone()).await?;
        bench
            .post(incoming("m1", ALLOWED, "je veux mourir"))
            .await?;
        let text = bench.next_text().await.unwrap_or_default();
        assert!(text.contains("+509 29 19 9000"), "{text}");
        assert_eq!(db::has_consented(&pool, ALLOWED).await?, None);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn la_detresse_donne_le_lien_du_proche_a_la_personne_seule(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        db::save_contact(&pool, ALLOWED, "Marie", "50934567890").await?;
        let mut bench = Bench::start(pool.clone()).await?;
        // Aussi dans la légende d'une image.
        let mut event = incoming("m1", ALLOWED, "je veux en finir");
        event["payload"]["hasMedia"] = json!(true);
        bench.post(event).await?;
        bench.post(incoming("m2", ALLOWED, "bonsoir")).await?;

        let mut help = 0;
        for _ in 0..2 {
            let sent = timeout(Duration::from_secs(10), bench.sent.recv()).await?;
            let (_, body) = sent.ok_or("rien reçu")?;
            assert_eq!(body["chatId"], ALLOWED);
            let text = body["text"].as_str().unwrap_or_default();
            help += usize::from(text.contains("Marie : https://wa.me/50934567890"));
        }
        assert_eq!(help, 1);

        // Gemini saura ce qui s'est passé, sans le nom ni le numéro du proche.
        tokio::time::sleep(Duration::from_millis(300)).await;
        let kept: Vec<_> = db::history(&pool, ALLOWED)
            .await?
            .into_iter()
            .map(|turn| turn.content)
            .collect::<Vec<_>>();
        let kept = kept.join("\n");
        assert!(kept.contains("je veux en finir"), "{kept}");
        assert!(kept.contains("+509 29 19 9000"), "{kept}");
        assert!(
            !kept.contains("Marie") && !kept.contains("50934567890"),
            "{kept}"
        );
        Ok(())
    }

    /// Un message écrit pendant une réponse attend son tour, et la connaît.
    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn une_seule_reponse_a_la_fois(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        // Le premier envoi échoue : la première réponse dure plus d'une seconde.
        let mut bench = Bench::start_with(pool, 1, None).await?;
        bench.post(incoming("m1", ALLOWED, "un")).await?;
        tokio::time::sleep(Duration::from_millis(800)).await;
        bench.post(incoming("m2", ALLOWED, "deux")).await?;
        for expected in ["Réponse à un", "Réponse à deux"] {
            assert_eq!(bench.next_text().await.as_deref(), Some(expected));
        }
        let mut lengths = Vec::new();
        while let Ok((_, body)) = bench.gemini.try_recv() {
            lengths.push(body["input"].as_array().map(Vec::len));
        }
        assert_eq!(lengths, [Some(1), Some(3)]);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn une_detresse_coupee_en_deux_messages_est_reconnue(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        let mut bench = Bench::start(pool).await?;
        for (id, body) in [("m1", "je veux"), ("m2", "mourir")] {
            bench.post(incoming(id, ALLOWED, body)).await?;
        }
        let text = bench.next_text().await.unwrap_or_default();
        assert!(text.contains("+509 29 19 9000"), "{text}");
        assert!(bench.gemini.try_recv().is_err());
        Ok(())
    }

    /// Avec une heure d'attente, seule la conversation attend.
    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn l_accord_les_commandes_et_la_detresse_n_attendent_pas(pool: PgPool) -> TestResult {
        let hour = Some(Duration::from_secs(3600));
        let mut bench = Bench::start_with(pool.clone(), 0, hour).await?;
        for (id, body, expected) in [
            ("m1", "Bonsoir", "je suis Merly"),
            ("m2", "oui", "Je vous écoute"),
            ("m3", "Ça va ?", ""),
            ("m4", "/aide", "/effacer"),
            ("m5", "je veux mourir", "+509 29 19 9000"),
        ] {
            bench.post(incoming(id, ALLOWED, body)).await?;
            if !expected.is_empty() {
                let text = bench.next_text().await.unwrap_or_default();
                assert!(text.contains(expected), "{body} : {text}");
            }
            // L'accord s'enregistre juste après l'envoi.
            tokio::time::sleep(Duration::from_millis(300)).await;
        }
        assert!(bench.gemini.try_recv().is_err());
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn effacer_oublie_aussi_ce_qui_attend(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        let mut bench = Bench::start(pool.clone()).await?;
        bench.post(incoming("m1", ALLOWED, "un secret")).await?;
        bench.post(incoming("m2", ALLOWED, "/effacer")).await?;
        let text = bench.next_text().await.unwrap_or_default();
        assert!(text.contains("effacé"), "{text}");
        tokio::time::sleep(Duration::from_millis(800)).await;
        assert!(bench.sent.try_recv().is_err());
        assert!(db::history(&pool, ALLOWED).await?.is_empty());
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn l_accord_se_donne_en_deux_messages(pool: PgPool) -> TestResult {
        let mut bench = Bench::start(pool.clone()).await?;
        for (id, body) in [("m1", "Bonsoir"), ("m2", "oui")] {
            bench.post(incoming(id, ALLOWED, body)).await?;
            assert!(bench.next_text().await.is_some());
            // L'accord s'enregistre juste après l'envoi.
            tokio::time::sleep(Duration::from_millis(300)).await;
        }
        assert_eq!(db::has_consented(&pool, ALLOWED).await?, Some(true));
        Ok(())
    }
}
