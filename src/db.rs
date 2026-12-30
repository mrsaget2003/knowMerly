//! Accès à PostgreSQL.

use std::fmt;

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

#[derive(sqlx::FromRow)]
pub struct Contact {
    pub id: i64,
    pub name: String,
    /// Chiffres seulement, avec l'indicatif, comme dans un lien `wa.me`.
    pub phone: String,
}

impl fmt::Display for Contact {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} : https://wa.me/{}", self.name, self.phone)
    }
}

/// `None` : la personne n'a pas encore été informée.
pub async fn has_consented(pool: &PgPool, chat_id: &str) -> Result<Option<bool>, sqlx::Error> {
    sqlx::query_scalar("select consented_at is not null from users where chat_id = $1")
        .bind(chat_id)
        .fetch_optional(pool)
        .await
}

pub async fn mark_informed(pool: &PgPool, chat_id: &str) -> Result<(), sqlx::Error> {
    sqlx::query("insert into users (chat_id) values ($1) on conflict do nothing")
        .bind(chat_id)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn give_consent(pool: &PgPool, chat_id: &str) -> Result<(), sqlx::Error> {
    sqlx::query("update users set consented_at = now() where chat_id = $1")
        .bind(chat_id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Messages, souvenirs, tâches et rappels, tous ou aucun.
pub async fn erase_history(pool: &PgPool, chat_id: &str) -> Result<(), sqlx::Error> {
    let mut transaction = pool.begin().await?;
    for query in [
        "delete from messages where chat_id = $1",
        "delete from memories where chat_id = $1",
        "delete from tasks where chat_id = $1",
        "delete from reminders where chat_id = $1",
    ] {
        sqlx::query(query)
            .bind(chat_id)
            .execute(&mut *transaction)
            .await?;
    }
    transaction.commit().await
}

pub async fn contacts(pool: &PgPool, chat_id: &str) -> Result<Vec<Contact>, sqlx::Error> {
    sqlx::query_as("select id, name, phone from trusted_contacts where chat_id = $1 order by id")
        .bind(chat_id)
        .fetch_all(pool)
        .await
}

#[derive(sqlx::FromRow)]
pub struct Turn {
    /// `user` ou `assistant`.
    pub role: String,
    pub content: String,
}

/// Les 20 derniers messages, du plus ancien au plus récent.
pub async fn history(pool: &PgPool, chat_id: &str) -> Result<Vec<Turn>, sqlx::Error> {
    sqlx::query_as(
        "select role, content from
           (select id, role, content from messages where chat_id = $1 order by id desc limit 20) as last
         order by id",
    )
    .bind(chat_id)
    .fetch_all(pool)
    .await
}

/// Rien n'est gardé sans accord.
pub async fn save_exchange(
    pool: &PgPool,
    chat_id: &str,
    question: &str,
    answer: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "insert into messages (chat_id, role, content)
         select chat_id, role, content
         from users, (values (1, 'user', $2), (2, 'assistant', $3)) as turn (rank, role, content)
         where chat_id = $1 and consented_at is not null
         order by rank",
    )
    .bind(chat_id)
    .bind(question)
    .bind(answer)
    .execute(pool)
    .await?;
    Ok(())
}

/// Un numéro déjà enregistré change seulement de nom.
pub async fn save_contact(
    pool: &PgPool,
    chat_id: &str,
    name: &str,
    phone: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "insert into trusted_contacts (chat_id, name, phone) values ($1, $2, $3)
         on conflict (chat_id, phone) do update set name = excluded.name",
    )
    .bind(chat_id)
    .bind(name)
    .bind(phone)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn remove_contact(pool: &PgPool, id: i64) -> Result<(), sqlx::Error> {
    sqlx::query("delete from trusted_contacts where id = $1")
        .bind(id)
        .execute(pool)
        .await?;
    Ok(())
}

/// Ces tests demandent une base PostgreSQL, donc `cargo test` les saute :
/// `DATABASE_URL=… cargo test -- --ignored`. sqlx crée une base jetable par test.
#[cfg(test)]
mod tests {
    use super::*;

    const TABLES: [&str; 13] = [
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
        "trusted_contacts",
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

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn l_historique_garde_les_20_derniers_messages_avec_accord(
        pool: PgPool,
    ) -> Result<(), sqlx::Error> {
        for id in ["a", "b"] {
            mark_informed(&pool, id).await?;
        }
        save_exchange(&pool, "a", "sans accord", "non").await?;
        give_consent(&pool, "a").await?;
        give_consent(&pool, "b").await?;
        save_exchange(&pool, "b", "autre personne", "non").await?;
        for n in 1..=11 {
            save_exchange(&pool, "a", &format!("q{n}"), &format!("r{n}")).await?;
        }

        let turns: Vec<_> = history(&pool, "a")
            .await?
            .into_iter()
            .map(|turn| (turn.role, turn.content))
            .collect();
        let expected: Vec<_> = (2..=11)
            .flat_map(|n| {
                [
                    ("user".to_string(), format!("q{n}")),
                    ("assistant".to_string(), format!("r{n}")),
                ]
            })
            .collect();
        assert_eq!(turns, expected);
        Ok(())
    }
}
