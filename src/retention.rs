//! Efface les vieilles données, une fois par jour.

use std::time::Duration;

use sqlx::PgPool;

const EVERY: Duration = Duration::from_secs(24 * 60 * 60);
/// Après une panne de la base.
const RETRY: Duration = Duration::from_secs(10 * 60);

/// Ne s'arrête jamais. Le premier passage a lieu au démarrage.
pub async fn keep(pool: PgPool, history_days: i32) {
    loop {
        let wait = match sweep(&pool, history_days).await {
            Ok(rows) => {
                tracing::info!(rows, "vieilles données effacées");
                EVERY
            }
            Err(error) => {
                tracing::warn!(%error, "vieilles données non effacées, nouvel essai bientôt");
                RETRY
            }
        };
        tokio::time::sleep(wait).await;
    }
}

/// Rend le nombre de lignes effacées.
async fn sweep(pool: &PgPool, history_days: i32) -> Result<u64, sqlx::Error> {
    let mut rows =
        sqlx::query("delete from messages where created_at < now() - make_interval(days => $1)")
            .bind(history_days)
            .execute(pool)
            .await?
            .rows_affected();
    for query in [
        "delete from processed where created_at < now() - interval '7 days'",
        "delete from refusals where sent_at < now() - interval '2 days'",
        "delete from site_quota where jour < current_date - 2",
        "delete from events where created_at < now() - interval '90 days'",
        // Le tableau de bord y note l'adresse IP de l'administrateur.
        "delete from web_auth.session where \"expiresAt\" < now()",
        "delete from web_auth.\"rateLimit\"
         where \"lastRequest\" < extract(epoch from now() - interval '1 day') * 1000",
    ] {
        rows += sqlx::query(query).execute(pool).await?.rows_affected();
    }
    Ok(rows)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db;

    type TestResult = Result<(), Box<dyn std::error::Error>>;

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn seules_les_vieilles_donnees_sont_effacees(pool: PgPool) -> TestResult {
        db::mark_informed(&pool, "111@lid").await?;
        for query in [
            "insert into messages (chat_id, role, content, created_at)
             select '111@lid', 'user', n::text, now() - make_interval(days => n) from unnest(array[1, 29, 31]) n",
            "insert into processed (message_id, created_at)
             select n::text, now() - make_interval(days => n) from unnest(array[1, 6, 8]) n",
            "insert into events (kind, created_at)
             select n::text, now() - make_interval(days => n) from unnest(array[1, 89, 91]) n",
            "insert into memories (chat_id, fact, created_at) values ('111@lid', 'Vous avez un chien.', now() - interval '300 days')",
            "insert into web_auth.\"user\" (id, name, email, \"emailVerified\") values ('u', 'a', 'a@exemple.test', true)",
            "insert into web_auth.session (id, \"expiresAt\", token, \"updatedAt\", \"userId\")
             values ('ouverte', now() + interval '1 day', 'a', now(), 'u'), ('finie', now() - interval '1 day', 'b', now(), 'u')",
            "insert into web_auth.\"rateLimit\" (id, key, count, \"lastRequest\")
             select n::text, n::text, 1, extract(epoch from now() - make_interval(hours => n)) * 1000 from unnest(array[1, 25]) n",
        ] {
            sqlx::query(query).execute(&pool).await?;
        }

        assert_eq!(sweep(&pool, 30).await?, 5);
        let left: Vec<String> = sqlx::query_scalar(
            "select content from messages union all select message_id from processed
             union all select kind from events union all select id from web_auth.session
             union all select id from web_auth.\"rateLimit\" union all select fact from memories",
        )
        .fetch_all(&pool)
        .await?;
        let expected = [
            "1",
            "29",
            "1",
            "6",
            "1",
            "89",
            "ouverte",
            "1",
            "Vous avez un chien.",
        ];
        assert_eq!(left, expected);
        assert_eq!(sweep(&pool, 30).await?, 0);
        Ok(())
    }
}
