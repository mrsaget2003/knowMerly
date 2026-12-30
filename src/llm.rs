//! Conversation avec Gemini, sans stockage chez Google.
//! https://aistudio.google.com/docs/text-generation#stateless-conversations

use std::time::Duration;

use serde_json::{Value, json};

use crate::{config::GeminiConfig, db::Turn, http};

/// Pour un seul essai, puis pour tous les essais d'une même demande.
/// Le modèle principal met parfois 25 s : le secours répond alors plus vite.
const TIMEOUT: Duration = Duration::from_secs(10);
const TOTAL_TIMEOUT: Duration = Duration::from_secs(45);
const PAUSE: Duration = Duration::from_secs(1);
/// Par message : chercher, envoyer, puis répondre en demandent trois.
const MAX_ROUNDS: usize = 5;

#[derive(Debug, PartialEq, Eq)]
pub enum LlmError {
    /// Le message ou la réponse a été bloqué par les filtres de Google.
    Refused,
    Quota,
    Unavailable,
}

/// Ce que Gemini peut demander au serveur de faire.
pub trait Tools {
    /// Les fonctions, au format de Google. Vide : aucun outil.
    fn declarations(&self) -> Vec<Value>;
    fn call(&mut self, name: &str, arguments: &Value) -> impl Future<Output = Value> + Send;
}

enum Answer {
    Text(String),
    /// Les étapes de Gemini, avec au moins une fonction à appeler.
    Calls(Vec<Value>),
}

pub struct Gemini {
    client: reqwest::Client,
    config: GeminiConfig,
}

impl Gemini {
    pub fn new(config: GeminiConfig) -> Result<Self, reqwest::Error> {
        let client = http::client(TIMEOUT)?;
        Ok(Self { client, config })
    }

    pub async fn answer(
        &self,
        instructions: &str,
        history: &[Turn],
        text: &str,
        tools: &mut (impl Tools + Send),
    ) -> Result<String, LlmError> {
        let mut input: Vec<Value> = history
            .iter()
            .map(|turn| match turn.role.as_str() {
                "assistant" => step("model_output", &turn.content),
                _ => step("user_input", &turn.content),
            })
            .collect();
        input.push(step("user_input", text));
        let declarations = tools.declarations();

        for _ in 0..MAX_ROUNDS {
            let steps = match self.ask_any(instructions, &input, &declarations).await? {
                Answer::Text(text) => return Ok(text),
                Answer::Calls(steps) => steps,
            };
            let mut results = Vec::new();
            for call in steps.iter().filter(|step| is_call(step)) {
                let name = call["name"].as_str().unwrap_or_default();
                let result = tools.call(name, &call["arguments"]).await;
                results.push(json!({
                    "type": "function_result",
                    "name": name,
                    "call_id": call["id"],
                    "result": [{ "type": "text", "text": result.to_string() }],
                }));
            }
            // Google exige ses propres étapes telles quelles, signatures comprises.
            input.extend(steps);
            input.extend(results);
        }
        tracing::warn!("Gemini demande trop d'outils à la suite");
        Err(LlmError::Unavailable)
    }

    /// Essaie le modèle principal, puis ceux de secours, deux fois chacun.
    async fn ask_any(
        &self,
        instructions: &str,
        input: &[Value],
        tools: &[Value],
    ) -> Result<Answer, LlmError> {
        let tries = async {
            let mut last = LlmError::Unavailable;
            for round in 0..2 {
                if round > 0 {
                    tokio::time::sleep(PAUSE).await;
                }
                for model in &self.config.models {
                    match self.ask(model, instructions, input, tools).await {
                        Err(LlmError::Refused) => return Err(LlmError::Refused),
                        Err(error) => last = error,
                        answer => return answer,
                    }
                }
            }
            Err(last)
        };
        tokio::time::timeout(TOTAL_TIMEOUT, tries)
            .await
            .unwrap_or(Err(LlmError::Unavailable))
    }

    /// Aucun texte de la conversation dans les logs, même en cas d'erreur.
    async fn ask(
        &self,
        model: &str,
        instructions: &str,
        input: &[Value],
        tools: &[Value],
    ) -> Result<Answer, LlmError> {
        let mut request = json!({
            "model": model,
            "store": false,
            "system_instruction": instructions,
            "input": input,
            "generation_config": { "max_output_tokens": 1500, "thinking_level": "minimal" },
        });
        if !tools.is_empty() {
            request["tools"] = json!(tools);
        }
        let response = self
            .client
            .post(format!("{}/v1beta/interactions", self.config.url))
            .header("x-goog-api-key", &self.config.api_key)
            .header("Api-Revision", "2026-05-20")
            .json(&request)
            .send()
            .await
            .map_err(|error| {
                tracing::warn!(model, %error, "Gemini injoignable");
                LlmError::Unavailable
            })?;

        let status = response.status().as_u16();
        let body: Value = response.json().await.unwrap_or_default();
        if status == 200 {
            return read(&body).ok_or_else(|| {
                tracing::warn!(model, "réponse de Gemini vide ou illisible");
                LlmError::Unavailable
            });
        }
        // Un 404 veut souvent dire que Google a retiré le modèle.
        tracing::warn!(model, status, "Gemini a refusé la demande");
        match (status, body["error"]["code"].as_str()) {
            (_, Some("safety" | "jailbreak" | "prohibited_content" | "blocklist")) => {
                Err(LlmError::Refused)
            }
            (429, _) => Err(LlmError::Quota),
            _ => Err(LlmError::Unavailable),
        }
    }
}

fn step(kind: &str, text: &str) -> Value {
    json!({ "type": kind, "content": [{ "type": "text", "text": text }] })
}

fn is_call(step: &Value) -> bool {
    step["type"] == "function_call"
}

fn read(body: &Value) -> Option<Answer> {
    let list = |value: &Value| value.as_array().cloned().unwrap_or_default();
    let steps = list(&body["steps"]);
    if body["status"] == "requires_action" && steps.iter().any(is_call) {
        return Some(Answer::Calls(steps));
    }
    let text: String = steps
        .iter()
        .filter(|step| step["type"] == "model_output")
        .flat_map(|step| list(&step["content"]))
        .filter_map(|part| part["text"].as_str().map(String::from))
        .collect();
    let text = match body["status"].as_str()? {
        "completed" => text.trim(),
        // Coupée par la limite de longueur : garder les phrases entières.
        "incomplete" => {
            let (end, mark) = text.rmatch_indices(['.', '!', '?', '…']).next()?;
            text[..end + mark.len()].trim()
        }
        _ => return None,
    };
    // Le gras de WhatsApp n'a qu'une étoile.
    (!text.is_empty()).then(|| Answer::Text(text.replace("**", "*")))
}

/// Un faux Gemini, pour les tests de tous les modules.
#[cfg(test)]
pub mod fake {
    use std::{
        error::Error,
        sync::atomic::{AtomicUsize, Ordering},
    };

    use axum::{
        Json, Router,
        http::{HeaderMap, StatusCode},
        routing::post,
    };
    use serde_json::{Value, json};
    use tokio::{
        net::TcpListener,
        sync::mpsc::{UnboundedReceiver, unbounded_channel},
    };

    use super::*;

    pub type Requests = UnboundedReceiver<(Option<String>, Value)>;

    pub async fn serve(router: Router) -> Result<String, std::io::Error> {
        let listener = TcpListener::bind("127.0.0.1:0").await?;
        let url = format!("http://{}", listener.local_addr()?);
        tokio::spawn(async move { axum::serve(listener, router).await });
        Ok(url)
    }

    pub fn says(status: &str, text: &str) -> (u16, Value) {
        let steps = json!([
            { "type": "thought", "signature": "x" },
            { "type": "model_output", "content": [{ "type": "text", "text": text }] },
        ]);
        (200, json!({ "status": status, "steps": steps }))
    }

    /// `script` donne la réponse à chaque appel, selon son rang.
    pub async fn gemini(
        script: impl Fn(usize, &Value) -> (u16, Value) + Clone + Send + Sync + 'static,
    ) -> Result<(Gemini, Requests), Box<dyn Error>> {
        let (sender, requests) = unbounded_channel();
        let calls = std::sync::Arc::new(AtomicUsize::new(0));
        let router = Router::new().route(
            "/v1beta/interactions",
            post(async move |headers: HeaderMap, Json(body): Json<Value>| {
                let (status, answer) = script(calls.fetch_add(1, Ordering::SeqCst), &body);
                let key = headers.get("x-goog-api-key").and_then(|v| v.to_str().ok());
                let _ = sender.send((key.map(String::from), body));
                (
                    StatusCode::from_u16(status).unwrap_or(StatusCode::IM_A_TEAPOT),
                    Json(answer),
                )
            }),
        );
        let gemini = Gemini::new(GeminiConfig {
            url: serve(router).await?,
            api_key: "cle".into(),
            models: vec!["principal".into(), "secours".into()],
        })?;
        Ok((gemini, requests))
    }

    /// Gemini demande une fonction.
    pub fn calls(name: &str, arguments: Value) -> (u16, Value) {
        let steps = json!([
            { "type": "thought", "signature": "x" },
            { "type": "function_call", "id": "appel_1", "name": name, "arguments": arguments, "signature": "y" },
        ]);
        (200, json!({ "status": "requires_action", "steps": steps }))
    }

    /// Note les appels reçus.
    #[derive(Default)]
    pub struct Notes(pub Vec<(String, Value)>);

    impl Tools for Notes {
        fn declarations(&self) -> Vec<Value> {
            vec![json!({ "type": "function", "name": "search_books" })]
        }

        async fn call(&mut self, name: &str, arguments: &Value) -> Value {
            self.0.push((name.into(), arguments.clone()));
            json!({ "livres": 1 })
        }
    }

    /// Répond « Réponse à » suivi du dernier message.
    pub async fn echo() -> Result<(Gemini, Requests), Box<dyn Error>> {
        gemini(|_, body| {
            let last = body["input"].as_array().and_then(|steps| steps.last());
            let text = last.and_then(|step| step["content"][0]["text"].as_str());
            says("completed", &format!("Réponse à {}", text.unwrap_or("?")))
        })
        .await
    }
}

#[cfg(test)]
mod tests {
    use super::{fake::Notes, *};

    type TestResult = Result<(), Box<dyn std::error::Error>>;

    fn models(requests: &mut fake::Requests) -> Vec<String> {
        std::iter::from_fn(|| requests.try_recv().ok())
            .map(|(_, body)| body["model"].as_str().unwrap_or_default().to_string())
            .collect()
    }

    #[tokio::test]
    async fn la_conversation_part_en_entier_sans_etre_stockee() -> TestResult {
        let (gemini, mut requests) = fake::echo().await?;
        let history =
            [("user", "Bonsoir"), ("assistant", "Bonsoir à vous")].map(|(role, text)| Turn {
                role: role.into(),
                content: text.into(),
            });

        let answer = gemini
            .answer("Tu es Merly.", &history, "Ça va ?", &mut Notes::default())
            .await;

        assert_eq!(answer, Ok("Réponse à Ça va ?".into()));
        let (key, body) = requests.try_recv()?;
        assert_eq!(key.as_deref(), Some("cle"));
        assert_eq!(body["model"], "principal");
        assert_eq!(body["store"], false);
        assert_eq!(body["system_instruction"], "Tu es Merly.");
        assert_eq!(
            body["input"],
            json!([
                step("user_input", "Bonsoir"),
                step("model_output", "Bonsoir à vous"),
                step("user_input", "Ça va ?"),
            ])
        );
        Ok(())
    }

    #[tokio::test]
    async fn le_modele_de_secours_prend_le_relais() -> TestResult {
        for status in [404, 429, 500, 503] {
            let (gemini, mut requests) = fake::gemini(move |call, _| match call {
                0 => (status, json!({})),
                _ => fake::says("completed", "Me voici."),
            })
            .await?;
            let answer = gemini
                .answer("", &[], "Bonsoir", &mut Notes::default())
                .await;
            assert_eq!(answer, Ok("Me voici.".into()), "{status}");
            assert_eq!(models(&mut requests), ["principal", "secours"]);
        }
        Ok(())
    }

    #[tokio::test]
    async fn chaque_modele_est_essaye_deux_fois() -> TestResult {
        for (status, expected) in [(429, LlmError::Quota), (503, LlmError::Unavailable)] {
            let (gemini, mut requests) = fake::gemini(move |_, _| (status, json!({}))).await?;
            assert_eq!(
                gemini
                    .answer("", &[], "Bonsoir", &mut Notes::default())
                    .await,
                Err(expected)
            );
            assert_eq!(
                models(&mut requests),
                ["principal", "secours", "principal", "secours"]
            );
        }
        Ok(())
    }

    #[tokio::test]
    async fn un_message_bloque_n_est_pas_renvoye() -> TestResult {
        for code in ["safety", "jailbreak", "prohibited_content", "blocklist"] {
            let (gemini, mut requests) =
                fake::gemini(move |_, _| (400, json!({ "error": { "code": code } }))).await?;
            let answer = gemini.answer("", &[], "x", &mut Notes::default()).await;
            assert_eq!(answer, Err(LlmError::Refused), "{code}");
            assert_eq!(models(&mut requests).len(), 1);
        }
        Ok(())
    }

    #[tokio::test]
    async fn une_reponse_coupee_garde_ses_phrases_entieres() -> TestResult {
        let (gemini, _requests) =
            fake::gemini(|_, _| fake::says("incomplete", "Bonsoir ! Je suis **là**. Et je"))
                .await?;
        let answer = gemini
            .answer("", &[], "Bonsoir", &mut Notes::default())
            .await;
        // Le gras de WhatsApp n'a qu'une étoile.
        assert_eq!(answer, Ok("Bonsoir ! Je suis *là*.".into()));
        Ok(())
    }

    #[tokio::test]
    async fn une_reponse_vide_est_une_panne() -> TestResult {
        let (gemini, _requests) = fake::gemini(|call, _| match call {
            0 => fake::says("completed", "  "),
            1 => fake::says("failed", "perdu"),
            _ => (200, json!("illisible")),
        })
        .await?;
        let answer = gemini
            .answer("", &[], "Bonsoir", &mut Notes::default())
            .await;
        assert_eq!(answer, Err(LlmError::Unavailable));
        Ok(())
    }

    #[tokio::test]
    async fn gemini_se_sert_d_un_outil_puis_repond() -> TestResult {
        let (gemini, mut requests) = fake::gemini(|call, _| match call {
            0 => fake::calls("search_books", json!({ "query": "espoir" })),
            // Une panne après l'outil : l'outil ne doit pas être relancé.
            1 => (503, json!({})),
            _ => fake::says("completed", "J'en ai un."),
        })
        .await?;
        let mut notes = Notes::default();
        let answer = gemini.answer("", &[], "Un livre ?", &mut notes).await;

        assert_eq!(answer, Ok("J'en ai un.".into()));
        assert_eq!(
            notes.0,
            [("search_books".to_string(), json!({ "query": "espoir" }))]
        );
        let (_, first) = requests.try_recv()?;
        assert_eq!(first["tools"][0]["name"], "search_books");
        let (_, second) = requests.try_recv()?;
        let input = second["input"].as_array().ok_or("input")?;
        // Les étapes de Gemini repartent telles quelles, avec leurs signatures.
        let (_, asked) = fake::calls("search_books", json!({ "query": "espoir" }));
        assert_eq!(input[1], asked["steps"][0]);
        assert_eq!(input[2], asked["steps"][1]);
        assert_eq!(
            input[3],
            json!({
                "type": "function_result", "name": "search_books", "call_id": "appel_1",
                "result": [{ "type": "text", "text": "{\"livres\":1}" }],
            })
        );
        Ok(())
    }

    #[tokio::test]
    async fn les_outils_ne_tournent_pas_sans_fin() -> TestResult {
        let (gemini, _requests) =
            fake::gemini(|_, _| fake::calls("search_books", json!({}))).await?;
        let mut notes = Notes::default();
        let answer = gemini.answer("", &[], "x", &mut notes).await;
        assert_eq!(answer, Err(LlmError::Unavailable));
        assert_eq!(notes.0.len(), MAX_ROUNDS);
        Ok(())
    }
}
