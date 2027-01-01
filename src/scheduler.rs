//! Envoie les rappels et le bonjour quotidien à l'heure.

use std::{error::Error, time::Duration};

use crate::{AppState, agenda::spoken, db};

const CHECK_EVERY: Duration = Duration::from_secs(30);
/// Au-delà, le retard est dit.
const LATE_MINUTES: i32 = 5;
/// Tâches rappelées avec le bonjour.
const MAX_TASKS: usize = 5;

/// Un par jour, à tour de rôle. Jamais de reproche pour un silence.
const HELLOS: [&str; 7] = [
    "Bonjour. J'espère que la nuit a été douce. Je vous souhaite une belle journée.",
    "Bonjour. Une nouvelle journée commence : prenez-la à votre rythme.",
    "Bonjour. Je pense à vous ce matin. Que la journée vous soit légère.",
    "Bonjour. Un verre d'eau, une grande respiration, et la journée peut commencer.",
    "Bonjour. Je vous souhaite au moins une bonne surprise aujourd'hui.",
    "Bonjour. Si la journée est chargée, une chose à la fois suffit.",
    "Bonjour. Que quelqu'un ou quelque chose vous fasse sourire aujourd'hui.",
];

/// Ne s'arrête jamais.
pub async fn keep(state: AppState) {
    loop {
        if let Err(error) = tick(&state).await {
            tracing::warn!(%error, "rappels non vérifiés");
        }
        tokio::time::sleep(CHECK_EVERY).await;
    }
}

/// Envoie tout ce qui est dû. Un envoi raté n'empêche pas les autres et sera refait.
/// En pause, tout attend : un rappel partira ensuite, avec son retard.
async fn tick(state: &AppState) -> Result<(), sqlx::Error> {
    if state.settings.get().paused {
        return Ok(());
    }
    let allowed = db::allowed(&state.pool, &state.allowed_chat_ids).await?;
    for id in db::due_reminders(&state.pool, &allowed).await? {
        if let Err(error) = remind(state, id).await {
            tracing::error!(%error, "rappel non envoyé, nouvel essai bientôt");
        }
    }
    for chat_id in db::due_hellos(&state.pool, &allowed, &state.timezone).await? {
        if let Err(error) = hello(state, &chat_id).await {
            tracing::error!(%error, "bonjour non envoyé, nouvel essai bientôt");
        }
    }
    Ok(())
}

/// La ligne reste verrouillée pendant l'envoi : deux serveurs n'envoient pas le même rappel,
/// et un arrêt au milieu le laisse à envoyer.
async fn remind(state: &AppState, id: i64) -> Result<(), Box<dyn Error + Send + Sync>> {
    let mut transaction = state.pool.begin().await?;
    let Some(reminder) = db::take_reminder(&mut transaction, id, &state.timezone).await? else {
        return Ok(());
    };
    let text = if reminder.late_minutes < LATE_MINUTES {
        format!("Petit rappel : {}.", reminder.body)
    } else {
        format!(
            "Petit rappel, avec du retard de ma part : {}. C'était prévu {}.",
            reminder.body,
            spoken(&reminder.due)
        )
    };
    state.waha.send_text(&reminder.chat_id, &text).await?;
    transaction.commit().await?;
    Ok(())
}

async fn hello(state: &AppState, chat_id: &str) -> Result<(), Box<dyn Error + Send + Sync>> {
    let mut transaction = state.pool.begin().await?;
    let Some(day) = db::take_hello(&mut transaction, chat_id, &state.timezone).await? else {
        return Ok(());
    };
    let rank = usize::try_from(day)?
        .checked_rem(HELLOS.len())
        .unwrap_or_default();
    let mut text = HELLOS.get(rank).copied().unwrap_or("Bonjour.").to_string();
    let tasks = db::tasks(&state.pool, chat_id).await?;
    if !tasks.is_empty() {
        text.push_str("\n\nVos tâches :");
        for (_, title) in tasks.iter().take(MAX_TASKS) {
            text.push_str(&format!("\n• {title}"));
        }
        if tasks.len() > MAX_TASKS {
            text.push_str(&format!("\net {} de plus.", tasks.len() - MAX_TASKS));
        }
    }
    state.waha.send_text(chat_id, &text).await?;
    transaction.commit().await?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use serde_json::Value;
    use sqlx::PgPool;
    use tokio::sync::mpsc::UnboundedReceiver;

    use super::*;
    use crate::{db, llm::fake, waha};

    const CHAT: &str = "111@lid";
    const REMOVED: &str = "222@lid";

    type TestResult = Result<(), Box<dyn std::error::Error>>;

    async fn start(
        pool: &PgPool,
    ) -> Result<(AppState, UnboundedReceiver<Value>), Box<dyn std::error::Error>> {
        for id in [CHAT, REMOVED] {
            db::mark_informed(pool, id).await?;
            db::give_consent(pool, id).await?;
        }
        let (url, sent) = waha::fake::waha().await?;
        let state = AppState::for_tests(pool.clone(), &url, fake::echo().await?.0)?;
        Ok((state, sent))
    }

    /// Un rappel dû il y a `minutes`.
    async fn due(
        pool: &PgPool,
        id: &str,
        body: &str,
        minutes: i32,
        repeat: Option<&str>,
    ) -> Result<(), sqlx::Error> {
        sqlx::query(
            "insert into reminders (chat_id, body, due_at, repeat)
             values ($1, $2, now() - make_interval(mins => $3), $4)",
        )
        .bind(id)
        .bind(body)
        .bind(minutes)
        .bind(repeat)
        .execute(pool)
        .await?;
        Ok(())
    }

    fn texts(sent: &mut UnboundedReceiver<Value>) -> Vec<String> {
        std::iter::from_fn(|| sent.try_recv().ok())
            .map(|body| {
                assert_eq!(body["chatId"], CHAT);
                body["text"].as_str().unwrap_or_default().to_string()
            })
            .collect()
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_rappel_part_une_seule_fois(pool: PgPool) -> TestResult {
        let (state, mut sent) = start(&pool).await?;
        due(&pool, CHAT, "appeler votre mère", 1, None).await?;
        due(&pool, CHAT, "plus tard", -60, None).await?;
        // Retirée de ALLOWED_CHAT_IDS : plus aucun message.
        due(&pool, REMOVED, "secret", 1, None).await?;
        for _ in 0..2 {
            tick(&state).await?;
        }
        let texts = texts(&mut sent);
        assert_eq!(texts.len(), 1, "{texts:?}");
        assert!(texts[0].contains("appeler votre mère"), "{texts:?}");
        assert!(!texts[0].contains("retard"), "{texts:?}");
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn sans_accord_aucun_rappel(pool: PgPool) -> TestResult {
        let (state, mut sent) = start(&pool).await?;
        due(&pool, CHAT, "appeler", 1, None).await?;
        sqlx::query("update users set consented_at = null, daily_hello_at = '00:00'")
            .execute(&pool)
            .await?;
        tick(&state).await?;
        assert!(texts(&mut sent).is_empty());
        Ok(())
    }

    /// Le serveur est resté arrêté deux jours et demi.
    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_retard_est_dit_une_fois_puis_le_rythme_reprend(pool: PgPool) -> TestResult {
        let (state, mut sent) = start(&pool).await?;
        for repeat in ["daily", "weekly"] {
            due(&pool, CHAT, repeat, 60 * 60, Some(repeat)).await?;
        }
        let local = "select to_char(due_at at time zone 'America/Port-au-Prince', 'HH24:MI') from reminders order by id";
        let before: Vec<String> = sqlx::query_scalar(local).fetch_all(&pool).await?;
        for _ in 0..2 {
            tick(&state).await?;
        }
        let texts = texts(&mut sent);
        assert_eq!(texts.len(), 2, "{texts:?}");
        assert!(
            texts.iter().all(|text| text.contains("retard")),
            "{texts:?}"
        );
        assert_eq!(
            sqlx::query_scalar::<_, String>(local)
                .fetch_all(&pool)
                .await?,
            before
        );
        let days: Vec<i32> = sqlx::query_scalar(
            "select ceil(extract(epoch from due_at - now()) / 86400)::int4 from reminders order by id",
        )
        .fetch_all(&pool)
        .await?;
        assert_eq!(days, [1, 5]);
        Ok(())
    }

    /// Au changement d'heure, un rappel de 18 h reste à 18 h.
    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn l_heure_d_ete_ne_decale_pas_un_rappel(pool: PgPool) -> TestResult {
        for (due_at, now, expected) in [
            // Le 14 mars 2027, Haïti passe de UTC-5 à UTC-4 ; le 7 novembre, l'inverse.
            (
                "2027-03-13 23:00Z",
                "2027-03-13 23:00:20Z",
                "2027-03-14 22:00",
            ),
            (
                "2027-11-06 22:00Z",
                "2027-11-06 22:00:20Z",
                "2027-11-07 23:00",
            ),
        ] {
            let next: String = sqlx::query_scalar(
                "select to_char(next_due($1::timestamptz, 'daily', 'America/Port-au-Prince', $2::timestamptz)
                   at time zone 'UTC', 'YYYY-MM-DD HH24:MI')",
            )
            .bind(due_at)
            .bind(now)
            .fetch_one(&pool)
            .await?;
            assert_eq!(next, expected);
        }
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn whatsapp_en_panne_le_rappel_attend(pool: PgPool) -> TestResult {
        let (state, mut sent) = start(&pool).await?;
        due(&pool, CHAT, "appeler", 1, None).await?;
        let down = AppState::for_tests(pool.clone(), "http://127.0.0.1:1", fake::echo().await?.0)?;
        tick(&down).await?;
        tick(&state).await?;
        assert_eq!(texts(&mut sent).len(), 1);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn le_bonjour_part_une_fois_par_jour_si_on_l_a_demande(pool: PgPool) -> TestResult {
        let (mut state, mut sent) = start(&pool).await?;
        // Un fuseau où il est environ midi, pour ne pas dépendre de l'heure du test.
        let zone: String = sqlx::query_scalar(
            "select 'Etc/GMT' || to_char(extract(hour from now() at time zone 'UTC')::int - 12, 'FMSG00')",
        )
        .fetch_one(&pool)
        .await?;
        state.timezone = zone
            .replace("+0", "+")
            .replace("-0", "-")
            .replace("+0", "")
            .into();
        tick(&state).await?;
        assert!(texts(&mut sent).is_empty(), "désactivé par défaut");

        sqlx::query("insert into tasks (chat_id, title, done_at) values ($1, 'Lire', null), ($1, 'Faite', now())")
            .bind(CHAT)
            .execute(&pool)
            .await?;
        // Trop tard pour un bonjour : attendre demain.
        for (minutes, expected) in [(180, 0), (-10, 0), (1, 1), (1, 0)] {
            sqlx::query(
                "update users set daily_hello_at = (now() at time zone $1 - make_interval(mins => $2))::time",
            )
            .bind(&*state.timezone)
            .bind(minutes)
            .execute(&pool)
            .await?;
            tick(&state).await?;
            let texts = texts(&mut sent);
            assert_eq!(texts.len(), expected, "{minutes} : {texts:?}");
            for text in texts {
                assert!(text.contains("Lire") && !text.contains("Faite"), "{text}");
            }
        }
        Ok(())
    }

    /// Après la pause, il part avec son retard : rien n'est perdu.
    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn en_pause_un_rappel_attend(pool: PgPool) -> TestResult {
        let (state, mut sent) = start(&pool).await?;
        due(&pool, CHAT, "appeler votre mère", 1, None).await?;
        state.settings.change(|settings| settings.paused = true);
        tick(&state).await?;
        assert!(texts(&mut sent).is_empty());

        state.settings.change(|settings| settings.paused = false);
        tick(&state).await?;
        assert_eq!(texts(&mut sent).len(), 1);
        Ok(())
    }
}
