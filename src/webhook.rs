//! Messages entrants : signature, filtre, doublons, puis réponse.

use axum::{
    body::Bytes,
    extract::State,
    http::{HeaderMap, StatusCode},
};
use hmac::{Hmac, KeyInit, Mac};
use serde::Deserialize;
use sha2::Sha512;

use crate::{
    AppState,
    conversation::{self, TROUBLE},
    db,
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
    if !is_accepted(&message, &state.allowed_chat_ids) {
        tracing::debug!("message ignoré");
        return StatusCode::OK;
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
    if distress {
        tokio::spawn(help(state, message));
    } else {
        tokio::spawn(answer(state, message));
    }
    StatusCode::OK
}

/// Passe avant l'accord, les commandes et la conversation. Fonctionne sans la base.
async fn help(state: AppState, message: Message) {
    let chat_id = message.from;
    let contacts = match db::contacts(&state.pool, &chat_id).await {
        Ok(contacts) => contacts,
        Err(error) => {
            tracing::error!(%error, "proches de confiance illisibles");
            Vec::new()
        }
    };
    let text = state.aide.distress_message(&contacts);
    if let Err(error) = state.waha.send_text(&chat_id, &text).await {
        tracing::error!(%error, "message d'aide non envoyé");
        return;
    }

    // Gemini lira cet échange : les proches n'y figurent pas.
    let kept = contacts.iter().fold(text, |text, contact| {
        text.replace(&format!("\n{contact}"), "")
    });
    let question = message.body.unwrap_or_default();
    if let Err(error) = db::save_exchange(&state.pool, &chat_id, &question, &kept).await {
        tracing::error!(%error, "échange non enregistré");
    }
}

async fn answer(state: AppState, message: Message) {
    let _turn = match state.turns.get(&message.from) {
        Some(turn) => Some(turn.lock().await),
        None => None,
    };
    if let Err(error) = state.waha.start_typing(&message.from).await {
        tracing::debug!(%error, "indicateur d'écriture non envoyé");
    }
    let text = message
        .body
        .as_deref()
        .filter(|body| !message.has_media && !body.trim().is_empty());
    let reply = conversation::reply(&state.pool, &state.aide, &state.gemini, &message.from, text)
        .await
        .unwrap_or_else(|error| {
            tracing::error!(%error, "réponse impossible");
            conversation::say(TROUBLE)
        });
    if let Err(error) = state.waha.send_text(&message.from, &reply.text).await {
        tracing::error!(%error, "réponse non envoyée");
        return;
    }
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
fn is_accepted(message: &Message, allowed: &[String]) -> bool {
    let is_private = message.from.ends_with("@c.us") || message.from.ends_with("@lid");
    !message.from_me && is_private && allowed.contains(&message.from)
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

    use axum::{Json, Router, routing::post};
    use serde_json::{Value, json};
    use sqlx::PgPool;
    use tokio::{sync::mpsc, time::timeout};

    use super::*;
    use crate::{
        aide::Aide,
        app,
        config::WahaConfig,
        llm::fake::{self, Requests, serve},
        turns,
        waha::Waha,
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

    fn message(from: &str, from_me: bool) -> Message {
        Message {
            id: "m1".into(),
            from: from.into(),
            from_me,
            body: None,
            has_media: false,
        }
    }

    #[test]
    fn seule_une_personne_autorisee_est_acceptee() {
        // Un groupe est refusé même s'il est autorisé par erreur.
        let allowed = [
            ALLOWED,
            "509@c.us",
            "9@g.us",
            "status@broadcast",
            "7@newsletter",
        ]
        .map(String::from);
        let accepted = |from, from_me| is_accepted(&message(from, from_me), &allowed);

        assert!(accepted(ALLOWED, false));
        assert!(accepted("509@c.us", false));
        assert!(!accepted(ALLOWED, true));
        for from in ["222@lid", "9@g.us", "status@broadcast", "7@newsletter", ""] {
            assert!(!accepted(from, false), "{from}");
        }
        assert!(!is_accepted(&message(ALLOWED, false), &[]));
    }

    struct Bench {
        url: String,
        sent: mpsc::UnboundedReceiver<(Option<String>, Value)>,
        typing: mpsc::UnboundedReceiver<Value>,
        gemini: Requests,
        client: reqwest::Client,
    }

    impl Bench {
        /// Le vrai serveur, devant un faux WAHA qui note ce qu'il reçoit.
        async fn start(pool: PgPool) -> Result<Self, Box<dyn std::error::Error>> {
            Self::start_with_failures(pool, 0).await
        }

        /// Les `failures` premiers envois échouent.
        async fn start_with_failures(
            pool: PgPool,
            failures: usize,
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
            let state = AppState {
                pool,
                waha: Waha::new(WahaConfig {
                    base_url: serve(waha).await?,
                    api_key: "cle".into(),
                    session: "default".into(),
                })?,
                aide: Aide::load()?.into(),
                gemini: gemini.into(),
                hmac_key: WAHA_KEY.into(),
                allowed_chat_ids: [ALLOWED.to_string()].into(),
                turns: turns(&[ALLOWED.to_string()]),
            };
            Ok(Self {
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

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_doublon_ne_recoit_qu_une_reponse(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        let mut bench = Bench::start(pool).await?;
        for (id, body) in [("m1", "un"), ("m1", "un"), ("m2", "deux")] {
            assert_eq!(bench.post(incoming(id, ALLOWED, body)).await?, 200);
        }
        let mut texts = [bench.next_text().await, bench.next_text().await];
        texts.sort();
        assert_eq!(
            texts,
            [Some("Réponse à deux".into()), Some("Réponse à un".into())]
        );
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
        let mut bench = Bench::start_with_failures(unreachable_pool()?, 2).await?;
        let event = incoming("m1", ALLOWED, "je n'en peux plus");
        assert_eq!(bench.post(event).await?, 200);
        let text = bench.next_text().await.unwrap_or_default();
        assert!(text.contains("+509 29 19 9000"), "{text}");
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

    /// Le deuxième message attend la réponse au premier, et la connaît.
    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn deux_messages_rapides_sont_traites_l_un_apres_l_autre(pool: PgPool) -> TestResult {
        agree(&pool).await?;
        let mut bench = Bench::start(pool).await?;
        bench.post(incoming("m1", ALLOWED, "un")).await?;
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
