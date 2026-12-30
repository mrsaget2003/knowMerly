//! Messages entrants : signature, filtre, doublons, puis réponse.

use axum::{
    body::Bytes,
    extract::State,
    http::{HeaderMap, StatusCode},
};
use hmac::{Hmac, KeyInit, Mac};
use serde::Deserialize;
use sha2::Sha512;

use crate::{AppState, db};

const TEXT_ONLY: &str = "Pour l'instant, je ne lis que les messages écrits.";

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

    match db::claim_message(&state.pool, &message.id).await {
        Ok(true) => {
            tokio::spawn(reply(state, message));
            StatusCode::OK
        }
        Ok(false) => StatusCode::OK,
        Err(error) => {
            tracing::error!(%error, "message non enregistré");
            StatusCode::SERVICE_UNAVAILABLE
        }
    }
}

/// Un simple écho, en attendant la personnalité de Merly.
async fn reply(state: AppState, message: Message) {
    let text = message
        .body
        .filter(|body| !message.has_media && !body.trim().is_empty())
        .unwrap_or_else(|| TEXT_ONLY.into());
    if let Err(error) = state.waha.send_text(&message.from, &text).await {
        tracing::error!(%error, "réponse non envoyée");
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
    use std::time::Duration;

    use axum::{Json, Router, routing::post};
    use serde_json::{Value, json};
    use sqlx::PgPool;
    use tokio::{net::TcpListener, sync::mpsc, time::timeout};

    use super::*;
    use crate::{app, config::WahaConfig, waha::Waha};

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

    async fn serve(router: Router) -> Result<String, std::io::Error> {
        let listener = TcpListener::bind("127.0.0.1:0").await?;
        let url = format!("http://{}", listener.local_addr()?);
        tokio::spawn(async move { axum::serve(listener, router).await });
        Ok(url)
    }

    struct Bench {
        url: String,
        sent: mpsc::UnboundedReceiver<(Option<String>, Value)>,
        client: reqwest::Client,
    }

    impl Bench {
        /// Le vrai serveur, devant un faux WAHA qui note ce qu'il reçoit.
        async fn start(pool: PgPool) -> Result<Self, Box<dyn std::error::Error>> {
            let (sender, sent) = mpsc::unbounded_channel();
            let waha = Router::new().route(
                "/api/sendText",
                post(async move |headers: HeaderMap, Json(body): Json<Value>| {
                    let key = headers.get("x-api-key").and_then(|v| v.to_str().ok());
                    let _ = sender.send((key.map(String::from), body));
                    StatusCode::CREATED
                }),
            );
            let state = AppState {
                pool,
                waha: Waha::new(WahaConfig {
                    base_url: serve(waha).await?,
                    api_key: "cle".into(),
                    session: "default".into(),
                })?,
                hmac_key: WAHA_KEY.into(),
                allowed_chat_ids: [ALLOWED.to_string()].into(),
            };
            Ok(Self {
                url: serve(app(state)).await?,
                sent,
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
            let (_, body) = timeout(Duration::from_secs(5), self.sent.recv())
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
    async fn repond_par_un_echo(pool: PgPool) -> TestResult {
        let mut bench = Bench::start(pool).await?;
        assert_eq!(bench.post(incoming("m1", ALLOWED, "bonsoir")).await?, 200);

        let sent = timeout(Duration::from_secs(5), bench.sent.recv()).await?;
        let expected = json!({ "session": "default", "chatId": ALLOWED, "text": "bonsoir" });
        assert_eq!(sent, Some((Some("cle".to_string()), expected)));
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_doublon_ne_recoit_qu_une_reponse(pool: PgPool) -> TestResult {
        let mut bench = Bench::start(pool).await?;
        for (id, body) in [("m1", "un"), ("m1", "un"), ("m2", "deux")] {
            assert_eq!(bench.post(incoming(id, ALLOWED, body)).await?, 200);
        }
        let mut texts = [bench.next_text().await, bench.next_text().await];
        texts.sort();
        assert_eq!(texts, [Some("deux".into()), Some("un".into())]);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn les_autres_sont_ignores_sans_trace(pool: PgPool) -> TestResult {
        let mut bench = Bench::start(pool.clone()).await?;
        let status = json!({ "event": "session.status", "payload": { "status": "WORKING" } });
        assert_eq!(bench.post(status).await?, 200);
        assert_eq!(bench.post(incoming("m1", "222@lid", "inconnu")).await?, 200);
        assert_eq!(bench.post(incoming("m2", "9@g.us", "groupe")).await?, 200);
        assert_eq!(bench.post(incoming("m3", ALLOWED, "bonsoir")).await?, 200);

        assert_eq!(bench.next_text().await.as_deref(), Some("bonsoir"));
        let ids: Vec<String> = sqlx::query_scalar("select message_id from processed")
            .fetch_all(&pool)
            .await?;
        assert_eq!(ids, ["m3"]);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn audio_ou_image_recoit_une_explication(pool: PgPool) -> TestResult {
        let mut bench = Bench::start(pool).await?;
        let mut event = incoming("m1", ALLOWED, "");
        event["payload"]["hasMedia"] = json!(true);
        assert_eq!(bench.post(event).await?, 200);
        assert_eq!(bench.next_text().await.as_deref(), Some(TEXT_ONLY));
        Ok(())
    }
}
