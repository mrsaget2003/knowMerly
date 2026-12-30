//! Accès à PostgreSQL.

use sqlx::{PgPool, migrate::MigrateError};

/// Applique les migrations manquantes. Elles sont incluses dans le programme.
pub async fn migrate(pool: &PgPool) -> Result<(), MigrateError> {
    sqlx::migrate!().run(pool).await
}

/// Vrai la première fois seulement : WAHA peut envoyer deux fois le même message.
pub async fn claim_message(pool: &PgPool, message_id: &str) -> Result<bool, sqlx::Error> {
    let result =
        sqlx::query("insert into processed (message_id) values ($1) on conflict do nothing")
            .bind(message_id)
            .execute(pool)
            .await?;
    Ok(result.rows_affected() == 1)
}

/// Ces tests demandent une base PostgreSQL, donc `cargo test` les saute :
/// `DATABASE_URL=… cargo test -- --ignored`. sqlx crée une base jetable par test.
#[cfg(test)]
mod tests {
    use super::*;

    const TABLES: [&str; 12] = [
        "_sqlx_migrations",
        "books",
        "events",
        "llm_usage",
        "memories",
        "messages",
        "processed",
        "reminders",
        "settings",
        "summaries",
        "tasks",
        "users",
    ];

    #[sqlx::test(migrations = false)]
    #[ignore = "demande une base PostgreSQL"]
    async fn migrate_cree_les_tables_du_trd(
        pool: PgPool,
    ) -> Result<(), Box<dyn std::error::Error>> {
        migrate(&pool).await?;

        let tables: Vec<String> = sqlx::query_scalar(
            "select tablename::text from pg_tables where schemaname = 'public' order by tablename collate \"C\"",
        )
        .fetch_all(&pool)
        .await?;
        assert_eq!(tables, TABLES);
        Ok(())
    }

    /// Supabase expose le schéma public : une table sans RLS y serait lisible.
    #[sqlx::test(migrations = false)]
    #[ignore = "demande une base PostgreSQL"]
    async fn toutes_les_tables_ont_rls(pool: PgPool) -> Result<(), Box<dyn std::error::Error>> {
        migrate(&pool).await?;

        let (total, ouvertes): (i64, Vec<String>) = sqlx::query_as(
            "select count(*), coalesce(array_agg(tablename::text) filter (where not rowsecurity), '{}') from pg_tables where schemaname = 'public'",
        )
        .fetch_one(&pool)
        .await?;
        assert_ne!(total, 0);
        assert_eq!(ouvertes, Vec::<String>::new());
        Ok(())
    }

    #[sqlx::test(migrations = false)]
    #[ignore = "demande une base PostgreSQL"]
    async fn migrate_deux_fois_garde_les_donnees(
        pool: PgPool,
    ) -> Result<(), Box<dyn std::error::Error>> {
        migrate(&pool).await?;
        sqlx::query("insert into settings (key, value) values ('essai', '1')")
            .execute(&pool)
            .await?;
        migrate(&pool).await?;

        let lignes: i64 = sqlx::query_scalar("select count(*) from settings")
            .fetch_one(&pool)
            .await?;
        assert_eq!(lignes, 1);
        Ok(())
    }
}
