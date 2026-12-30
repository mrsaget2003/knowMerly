//! Envoi de messages par WAHA.

use std::time::Duration;

use serde_json::json;

use crate::config::WahaConfig;

#[derive(Clone)]
pub struct Waha {
    client: reqwest::Client,
    config: WahaConfig,
}

impl Waha {
    pub fn new(config: WahaConfig) -> Result<Self, reqwest::Error> {
        let client = reqwest::Client::builder()
            .timeout(Duration::from_secs(15))
            .build()?;
        Ok(Self { client, config })
    }

    pub async fn send_text(&self, chat_id: &str, text: &str) -> Result<(), reqwest::Error> {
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
