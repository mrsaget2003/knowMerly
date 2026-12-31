//! Tokens et pannes de Gemini, pour le tableau de bord. Jamais de texte.
//! https://ai.google.dev/gemini-api/docs/interactions/tokens

use serde_json::{Value, json};
use sqlx::PgPool;

use crate::events;

/// Écrit à côté de la réponse, sans la faire attendre.
pub fn count(pool: &PgPool, model: &str, usage: &Value) {
    let total = |fields: [&str; 2]| {
        let sum = fields
            .iter()
            .filter_map(|field| usage[field].as_u64())
            .sum::<u64>();
        i32::try_from(sum).unwrap_or(i32::MAX)
    };
    // Les outils ajoutent à la demande ; la réflexion est payée comme une réponse.
    let input = total(["total_input_tokens", "total_tool_use_tokens"]);
    let output = total(["total_output_tokens", "total_thought_tokens"]);
    let (pool, model) = (pool.clone(), model.to_string());
    tokio::spawn(async move {
        let result = sqlx::query(
            "insert into llm_usage (model, input_tokens, output_tokens) values ($1, $2, $3)",
        )
        .bind(model)
        .bind(input)
        .bind(output)
        .execute(&pool)
        .await;
        if let Err(error) = result {
            tracing::warn!(%error, "tokens non comptés");
        }
    });
}

/// `status` : le code HTTP, absent si Gemini n'a pas répondu.
pub fn failed(pool: &PgPool, model: &str, status: Option<u16>) {
    let (kind, meta) = match status {
        Some(429) => ("quota_reached", json!({ "model": model })),
        _ => ("llm_error", json!({ "model": model, "status": status })),
    };
    let pool = pool.clone();
    tokio::spawn(async move { events::record(&pool, kind, meta).await });
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::llm::{LlmError, fake, fake::Notes};

    type TestResult = Result<(), Box<dyn std::error::Error>>;

    /// L'écriture se fait à côté de la réponse : attendre qu'elle arrive.
    async fn eventually(pool: &PgPool, table: &'static str, rows: i64) -> TestResult {
        let count = match table {
            "llm_usage" => "select count(*) from llm_usage",
            _ => "select count(*) from events",
        };
        for _ in 0..100 {
            if sqlx::query_scalar::<_, i64>(count).fetch_one(pool).await? >= rows {
                return Ok(());
            }
            tokio::time::sleep(std::time::Duration::from_millis(20)).await;
        }
        Err(format!("{table} : pas {rows} lignes").into())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn chaque_appel_compte_ses_tokens(pool: PgPool) -> TestResult {
        let (gemini, _requests) = fake::gemini(|_, _| {
            let (status, mut body) = fake::says("completed", "Bonsoir.");
            body["usage"] = json!({
                "total_input_tokens": 120, "total_tool_use_tokens": 5,
                "total_output_tokens": 30, "total_thought_tokens": 7, "total_tokens": 162,
            });
            (status, body)
        })
        .await?;
        let gemini = gemini.counted_in(pool.clone());
        let answer = gemini.answer("", &[], "x", &mut Notes::default()).await;
        assert!(answer.is_ok());
        eventually(&pool, "llm_usage", 1).await?;

        let rows: Vec<(String, i32, i32)> =
            sqlx::query_as("select model, input_tokens, output_tokens from llm_usage")
                .fetch_all(&pool)
                .await?;
        // Les tokens de réflexion sont payés comme une réponse.
        assert_eq!(rows, [("principal".to_string(), 125, 37)]);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_quota_et_une_panne_laissent_un_evenement(pool: PgPool) -> TestResult {
        let (gemini, _requests) = fake::gemini(|call, _| match call {
            0 => (429, json!({})),
            1 => (503, json!({})),
            2 => fake::says("failed", ""),
            // Un refus de Google n'est pas une panne.
            _ => (400, json!({ "error": { "code": "safety" } })),
        })
        .await?;
        let gemini = gemini.counted_in(pool.clone());
        let answer = gemini
            .answer("", &[], "secret", &mut Notes::default())
            .await;
        assert_eq!(answer, Err(LlmError::Refused));
        eventually(&pool, "events", 3).await?;

        let rows: Vec<(String, Option<String>, String)> =
            sqlx::query_as("select kind, chat_id, meta::text from events order by kind, id")
                .fetch_all(&pool)
                .await?;
        let mut rows: Vec<String> = rows
            .into_iter()
            .map(|(kind, chat_id, meta)| {
                assert_eq!(chat_id, None);
                format!("{kind} {meta}")
            })
            .collect();
        rows.sort();
        assert_eq!(
            rows,
            [
                r#"llm_error {"model": "principal", "status": 200}"#,
                r#"llm_error {"model": "secours", "status": 503}"#,
                r#"quota_reached {"model": "principal"}"#,
            ]
        );
        Ok(())
    }
}
