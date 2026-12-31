//! Envoi de messages par WAHA.

use std::time::Duration;

use base64::{Engine, prelude::BASE64_STANDARD};
use serde_json::json;

use crate::config::WahaConfig;

const RETRY_DELAYS: [Duration; 2] = [Duration::from_secs(1), Duration::from_secs(3)];

const FILE_TIMEOUT: Duration = Duration::from_secs(120);

/// Un simple confort : ne doit pas retarder la réponse.
const TYPING_TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Clone)]
pub struct Waha {
    client: reqwest::Client,
    config: WahaConfig,
}

impl Waha {
    pub fn new(config: WahaConfig) -> Result<Self, reqwest::Error> {
        let client = crate::http::client(Duration::from_secs(15))?;
        Ok(Self { client, config })
    }

    /// Réessaie deux fois si WAHA ne répond pas ou se dit en panne.
    pub async fn send_text(&self, chat_id: &str, text: &str) -> Result<(), reqwest::Error> {
        for delay in RETRY_DELAYS {
            match self.try_send_text(chat_id, text).await {
                Err(error) if is_temporary(&error) => tokio::time::sleep(delay).await,
                result => return result,
            }
        }
        self.try_send_text(chat_id, text).await
    }

    /// Montre « écrit… » dans la conversation, jusqu'au prochain message.
    pub async fn start_typing(&self, chat_id: &str) -> Result<(), reqwest::Error> {
        self.client
            .post(format!("{}/api/startTyping", self.config.base_url))
            .header("X-Api-Key", &self.config.api_key)
            .timeout(TYPING_TIMEOUT)
            .json(&json!({ "session": self.config.session, "chatId": chat_id }))
            .send()
            .await?
            .error_for_status()?;
        Ok(())
    }

    /// Un seul essai : après un délai dépassé, le livre est peut-être déjà parti.
    pub async fn send_file(
        &self,
        chat_id: &str,
        mime: &str,
        name: &str,
        content: &[u8],
    ) -> Result<(), reqwest::Error> {
        let file = json!({
            "mimetype": mime, "filename": name, "data": BASE64_STANDARD.encode(content),
        });
        self.client
            .post(format!("{}/api/sendFile", self.config.base_url))
            .header("X-Api-Key", &self.config.api_key)
            .timeout(FILE_TIMEOUT)
            .json(&json!({ "session": self.config.session, "chatId": chat_id, "file": file }))
            .send()
            .await?
            .error_for_status()?;
        Ok(())
    }

    /// Le statut donné par WAHA, comme « WORKING » ou « SCAN_QR_CODE ».
    /// https://waha.devlike.pro/docs/how-to/sessions
    pub async fn status(&self) -> String {
        let url = format!(
            "{}/api/sessions/{}",
            self.config.base_url, self.config.session
        );
        let request = self
            .client
            .get(url)
            .header("X-Api-Key", &self.config.api_key);
        let answer = async { request.send().await?.error_for_status()?.json().await };
        let body: serde_json::Value = match answer.await {
            Ok(body) => body,
            Err(error) => {
                tracing::debug!(%error, "WAHA injoignable");
                return "UNREACHABLE".into();
            }
        };
        body["status"]
            .as_str()
            .filter(|status| status.len() <= 40)
            .unwrap_or("UNKNOWN")
            .into()
    }

    async fn try_send_text(&self, chat_id: &str, text: &str) -> Result<(), reqwest::Error> {
        self.client
            .post(format!("{}/api/sendText", self.config.base_url))
            .header("X-Api-Key", &self.config.api_key)
            .json(&json!({ "session": self.config.session, "chatId": chat_id, "text": text }))
            .send()
            .await?
            .error_for_status()?;
        Ok(())
    }
}

fn is_temporary(error: &reqwest::Error) -> bool {
    error
        .status()
        .is_none_or(|status| status.is_server_error() || status.as_u16() == 429)
}

/// Un faux WAHA qui note les textes et les fichiers reçus, dans l'ordre.
#[cfg(test)]
pub mod fake {
    use axum::{Json, Router, routing::post};
    use serde_json::Value;
    use tokio::sync::mpsc;

    use crate::llm::fake::serve;

    pub async fn waha() -> Result<(String, mpsc::UnboundedReceiver<Value>), std::io::Error> {
        let (sender, received) = mpsc::unbounded_channel();
        let note = post(async move |Json(body): Json<Value>| {
            let _ = sender.send(body);
        });
        let router = Router::new()
            .route("/api/sendFile", note.clone())
            .route("/api/sendText", note);
        Ok((serve(router).await?, received))
    }
}
