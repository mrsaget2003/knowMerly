//! Tâches, rappels et bonjour quotidien : ce que Gemini peut créer, lire et retirer.

use serde_json::{Value, json};
use sqlx::PgPool;

use crate::{db, safety::is_distress};

/// Tâches ouvertes et rappels à venir, par personne.
const MAX_ITEMS: usize = 50;
const MAX_LENGTH: usize = 300;

const DAYS: [&str; 7] = [
    "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche",
];
const MONTHS: [&str; 12] = [
    "janvier",
    "février",
    "mars",
    "avril",
    "mai",
    "juin",
    "juillet",
    "août",
    "septembre",
    "octobre",
    "novembre",
    "décembre",
];

const BAD_DATE: &str = "date illisible : écrire AAAA-MM-JJTHH:MM, à l'heure locale";
const BAD_TEXT: &str = "texte vide, trop long ou inquiétant";
const UNKNOWN_ID: &str = "numéro inconnu : le chercher d'abord dans la liste";

pub fn declarations() -> Vec<Value> {
    let tool = |name: &str, description: &str, properties: Value| {
        let required: Vec<&String> = properties
            .as_object()
            .into_iter()
            .flatten()
            .map(|p| p.0)
            .collect();
        json!({
            "type": "function",
            "name": name,
            "description": description,
            "parameters": { "type": "object", "properties": properties, "required": required },
        })
    };
    let text = |about: &str| json!({ "type": "string", "description": about });
    let id = |about: &str| json!({ "type": "integer", "description": about });
    vec![
        tool(
            "add_task",
            "Ajoute une tâche, sans heure, à la liste de la personne.",
            json!({ "title": text("La tâche, en quelques mots.") }),
        ),
        tool(
            "list_tasks",
            "Rend les tâches à faire, avec leur task_id.",
            json!({}),
        ),
        tool(
            "complete_task",
            "Coche une tâche faite ou abandonnée.",
            json!({ "task_id": id("Le task_id donné par list_tasks.") }),
        ),
        tool(
            "create_reminder",
            "Crée un rappel, seulement après l'accord de la personne sur le jour et l'heure.",
            json!({
                "body": text("Ce qu'il faut rappeler, qui se lit après « Petit rappel : ». Exemple : appeler votre mère."),
                "due_at": text("Jour et heure locale, au format AAAA-MM-JJTHH:MM."),
                "repeat": { "type": "string", "enum": ["none", "daily", "weekly"], "description": "none, sauf si la personne veut une répétition." },
            }),
        ),
        tool(
            "list_reminders",
            "Rend les rappels à venir, avec leur reminder_id.",
            json!({}),
        ),
        tool(
            "cancel_reminder",
            "Annule un rappel.",
            json!({ "reminder_id": id("Le reminder_id donné par list_reminders.") }),
        ),
        tool(
            "set_daily_hello",
            "Règle ou arrête le bonjour quotidien, seulement si la personne le demande.",
            json!({ "time": text("L'heure locale, au format HH:MM. Vide : arrêter.") }),
        ),
    ]
}

/// Une action réussie rend une `confirmation` à redire à la personne.
pub async fn call(
    pool: &PgPool,
    zone: &str,
    chat_id: &str,
    name: &str,
    arguments: &Value,
) -> Result<Value, String> {
    let text = |field: &str| arguments[field].as_str().unwrap_or_default();
    let id = |field: &str| arguments[field].as_i64().ok_or(UNKNOWN_ID);
    let confirm = |text: String| Ok(json!({ "confirmation": text }));
    match name {
        "add_task" => {
            let title = sentence(text("title"))?;
            let tasks = db::tasks(pool, chat_id).await.map_err(broken)?;
            let known = tasks
                .iter()
                .any(|(_, task)| task.to_lowercase() == title.to_lowercase());
            if !known {
                room(tasks.len())?;
                db::add_task(pool, chat_id, &title).await.map_err(broken)?;
            }
            confirm(format!("C'est dans vos tâches : {title}."))
        }
        "list_tasks" => {
            let tasks = db::tasks(pool, chat_id).await.map_err(broken)?;
            let tasks: Vec<Value> = tasks
                .iter()
                .map(|(id, title)| json!({ "task_id": id, "tache": title }))
                .collect();
            Ok(json!({ "taches": tasks }))
        }
        "complete_task" => {
            let title = db::complete_task(pool, chat_id, id("task_id")?)
                .await
                .map_err(broken)?
                .ok_or(UNKNOWN_ID)?;
            confirm(format!("C'est coché : {title}."))
        }
        "create_reminder" => {
            let body = sentence(text("body"))?;
            let repeat = match text("repeat") {
                "" | "none" => None,
                repeat @ ("daily" | "weekly") => Some(repeat),
                _ => return Err("repeat : none, daily ou weekly".into()),
            };
            let due_at = local_time(text("due_at")).ok_or(BAD_DATE)?;
            let reminders = db::reminders(pool, chat_id, zone).await.map_err(broken)?;
            let due = db::check_due(pool, due_at, zone).await.map_err(bad_date)?;
            let known = reminders.iter().any(|reminder| {
                reminder.body == body
                    && reminder.due == due.spoken
                    && reminder.repeat.as_deref() == repeat
            });
            if !known {
                if due.past {
                    return Err("cette heure est déjà passée : demander le jour et l'heure".into());
                }
                if due.far {
                    return Err("date trop lointaine : deux ans au plus".into());
                }
                room(reminders.len())?;
                db::add_reminder(pool, chat_id, &body, due_at, repeat, zone)
                    .await
                    .map_err(broken)?;
            }
            confirm(format!(
                "C'est noté : {body}, {}{}.",
                spoken(&due.spoken),
                rhythm(repeat)
            ))
        }
        "list_reminders" => {
            let reminders = db::reminders(pool, chat_id, zone).await.map_err(broken)?;
            let reminders: Vec<Value> = reminders
                .iter()
                .map(|reminder| {
                    json!({
                        "reminder_id": reminder.id,
                        "rappel": reminder.body,
                        "quand": format!("{}{}", rhythm_first(reminder.repeat.as_deref()), spoken(&reminder.due)),
                    })
                })
                .collect();
            Ok(json!({ "rappels": reminders }))
        }
        "cancel_reminder" => {
            let body = db::cancel_reminder(pool, chat_id, id("reminder_id")?)
                .await
                .map_err(broken)?
                .ok_or(UNKNOWN_ID)?;
            confirm(format!("Rappel annulé : {body}."))
        }
        "set_daily_hello" => {
            let time = text("time").trim();
            if time.is_empty() {
                db::set_daily_hello(pool, chat_id, None, zone)
                    .await
                    .map_err(broken)?;
                return confirm("Le bonjour quotidien est arrêté.".into());
            }
            let (hour, minute) = clock(time).ok_or("heure illisible : écrire HH:MM")?;
            db::set_daily_hello(pool, chat_id, Some(time), zone)
                .await
                .map_err(broken)?;
            confirm(format!(
                "Je vous dirai bonjour chaque jour à {}. Pour arrêter, dites-le-moi.",
                hour_text(hour, minute)
            ))
        }
        _ => Err("outil inconnu".into()),
    }
}

/// La date, les jours qui suivent et les derniers rappels envoyés, pour Gemini.
pub async fn context(pool: &PgPool, zone: &str, chat_id: &str) -> Result<String, sqlx::Error> {
    let days = db::calendar(pool, zone).await?;
    let mut days = days.iter().map(|(raw, iso)| (spoken(raw), iso));
    let Some((now, today)) = days.next() else {
        return Ok(String::new());
    };
    let next: Vec<String> = days
        .map(|(day, iso)| {
            let day = day.split(" à ").next().unwrap_or_default().to_string();
            format!("{day} = {iso}")
        })
        .collect();
    let mut text = format!(
        "Nous sommes le {now}, heure locale ({today}).\nJours suivants : {}.",
        next.join(" ; ")
    );
    let sent = db::sent_reminders(pool, chat_id).await?;
    if !sent.is_empty() {
        text.push_str(&format!(
            "\nRappels que tu lui as envoyés depuis 12 heures : {}.",
            sent.join(" ; ")
        ));
    }
    Ok(text)
}

/// « 4 31 12 2026 18 05 », comme `db::MOMENT`, devient « jeudi 31 décembre 2026 à 18 h 05 ».
pub fn spoken(raw: &str) -> String {
    let parts: Vec<usize> = raw
        .split(' ')
        .filter_map(|part| part.parse().ok())
        .collect();
    let [weekday, day, month, year, hour, minute] = parts[..] else {
        return raw.into();
    };
    let name = |names: &[&'static str], rank: usize| {
        rank.checked_sub(1)
            .and_then(|i| names.get(i).copied())
            .unwrap_or_default()
    };
    let first = if day == 1 { "er" } else { "" };
    format!(
        "{} {day}{first} {} {year} à {}",
        name(&DAYS, weekday),
        name(&MONTHS, month),
        hour_text(hour, minute)
    )
}

fn hour_text(hour: usize, minute: usize) -> String {
    match minute {
        0 => format!("{hour} h"),
        _ => format!("{hour} h {minute:02}"),
    }
}

fn rhythm(repeat: Option<&str>) -> &'static str {
    match repeat {
        Some("daily") => ", puis chaque jour",
        Some("weekly") => ", puis chaque semaine",
        _ => "",
    }
}

fn rhythm_first(repeat: Option<&str>) -> &'static str {
    match repeat {
        Some("daily") => "chaque jour, prochain : ",
        Some("weekly") => "chaque semaine, prochain : ",
        _ => "",
    }
}

fn sentence(text: &str) -> Result<String, String> {
    let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    let text = text.trim_end_matches('.');
    let accepted = !text.is_empty() && text.chars().count() <= MAX_LENGTH && !is_distress(text);
    accepted.then(|| text.into()).ok_or_else(|| BAD_TEXT.into())
}

/// « 2026-12-31T18:00 », avec ou sans secondes. PostgreSQL lit aussi « demain » ou « infinity ».
fn local_time(text: &str) -> Option<&str> {
    let text = text.trim();
    let text = text
        .strip_suffix(":00")
        .filter(|text| text.len() == 16)
        .unwrap_or(text);
    let shape = text
        .chars()
        .map(|c| if c.is_ascii_digit() { '0' } else { c });
    shape.eq("0000-00-00T00:00".chars()).then_some(text)
}

fn clock(text: &str) -> Option<(usize, usize)> {
    let (hour, minute) = text.split_once(':')?;
    let digits = |part: &str| part.len() == 2 && part.chars().all(|c| c.is_ascii_digit());
    if !digits(hour) || !digits(minute) {
        return None;
    }
    let (hour, minute) = (hour.parse().ok()?, minute.parse().ok()?);
    (hour < 24 && minute < 60).then_some((hour, minute))
}

fn room(count: usize) -> Result<(), String> {
    if count < MAX_ITEMS {
        return Ok(());
    }
    Err(format!("déjà {MAX_ITEMS} : en retirer d'abord"))
}

fn broken(error: sqlx::Error) -> String {
    tracing::error!(%error, "tâches ou rappels indisponibles");
    "indisponible pour le moment : réessayer plus tard".into()
}

/// Le 31 février a la bonne forme, mais n'existe pas.
fn bad_date(error: sqlx::Error) -> String {
    let code = error.as_database_error().and_then(|error| error.code());
    if code.is_some_and(|code| code.starts_with("22")) {
        return BAD_DATE.into();
    }
    broken(error)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::db;

    const CHAT: &str = "111@lid";
    const OTHER: &str = "222@lid";
    const HAITI: &str = "America/Port-au-Prince";

    type TestResult = Result<(), Box<dyn std::error::Error>>;

    #[test]
    fn une_date_se_dit_en_francais() {
        assert_eq!(
            spoken("4 31 12 2026 18 05"),
            "jeudi 31 décembre 2026 à 18 h 05"
        );
        assert_eq!(
            spoken("5 01 01 2027 08 00"),
            "vendredi 1er janvier 2027 à 8 h"
        );
        assert_eq!(spoken("7 14 03 2027 00 00"), "dimanche 14 mars 2027 à 0 h");
    }

    async fn people(pool: &PgPool) -> Result<(), sqlx::Error> {
        for id in [CHAT, OTHER] {
            db::mark_informed(pool, id).await?;
            db::give_consent(pool, id).await?;
        }
        Ok(())
    }

    async fn ask(
        pool: &PgPool,
        chat_id: &str,
        name: &str,
        arguments: Value,
    ) -> Result<Value, String> {
        call(pool, HAITI, chat_id, name, &arguments).await
    }

    /// Demain à cette heure, comme Gemini l'écrit.
    async fn tomorrow(pool: &PgPool, time: &str) -> Result<String, sqlx::Error> {
        sqlx::query_scalar(
            "select to_char(now() at time zone $1 + interval '1 day', 'YYYY-MM-DD') || 'T' || $2",
        )
        .bind(HAITI)
        .bind(time)
        .fetch_one(pool)
        .await
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_rappel_se_cree_a_l_heure_d_haiti_et_s_annule(pool: PgPool) -> TestResult {
        people(&pool).await?;
        let due_at = tomorrow(&pool, "18:00").await?;
        let wanted = json!({ "body": " appeler\nvotre mère ", "due_at": due_at, "repeat": "none" });
        // Gemini demande parfois deux fois la même chose.
        for _ in 0..2 {
            let made = ask(&pool, CHAT, "create_reminder", wanted.clone()).await?;
            let text = made["confirmation"].as_str().unwrap_or_default();
            assert!(text.contains("appeler votre mère"), "{text}");
            assert!(text.contains("à 18 h"), "{text}");
        }
        let hours: Vec<String> = sqlx::query_scalar(
            "select to_char(due_at at time zone 'America/Port-au-Prince', 'YYYY-MM-DD\"T\"HH24:MI') from reminders",
        )
        .fetch_all(&pool)
        .await?;
        assert_eq!(hours, [due_at.as_str()]);

        let list = ask(&pool, CHAT, "list_reminders", json!({})).await?;
        let item = &list["rappels"][0];
        assert_eq!(item["rappel"], "appeler votre mère");
        assert!(
            item["quand"]
                .as_str()
                .is_some_and(|q| q.ends_with("à 18 h"))
        );
        let id = item["reminder_id"].clone();
        let cancel = json!({ "reminder_id": id });
        assert_eq!(
            ask(&pool, OTHER, "list_reminders", json!({})).await?["rappels"],
            json!([])
        );
        assert!(
            ask(&pool, OTHER, "cancel_reminder", cancel.clone())
                .await
                .is_err()
        );
        let done = ask(&pool, CHAT, "cancel_reminder", cancel.clone()).await?;
        assert!(
            done["confirmation"]
                .to_string()
                .contains("appeler votre mère")
        );
        assert!(ask(&pool, CHAT, "cancel_reminder", cancel).await.is_err());
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_rappel_impossible_est_refuse(pool: PgPool) -> TestResult {
        people(&pool).await?;
        let good = tomorrow(&pool, "18:00").await?;
        let long = "a".repeat(400);
        for (body, due_at, repeat, expected) in [
            ("appeler", "2020-01-01T10:00", "none", "passée"),
            ("appeler", "2099-01-01T10:00", "none", "lointaine"),
            ("appeler", "2027-02-31T10:00", "none", "date"),
            ("appeler", "demain", "none", "date"),
            ("appeler", "infinity", "none", "date"),
            ("appeler", "", "none", "date"),
            ("appeler", &good, "monthly", "repeat"),
            (" ", &good, "none", "texte"),
            (&long, &good, "none", "texte"),
        ] {
            let wanted = json!({ "body": body, "due_at": due_at, "repeat": repeat });
            let error = ask(&pool, CHAT, "create_reminder", wanted).await.err();
            let error = error.unwrap_or_default();
            assert!(error.contains(expected), "{due_at} {repeat} : {error}");
        }
        let left: i64 = sqlx::query_scalar("select count(*) from reminders")
            .fetch_one(&pool)
            .await?;
        assert_eq!(left, 0);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn une_tache_s_ajoute_se_lit_et_se_coche(pool: PgPool) -> TestResult {
        people(&pool).await?;
        for title in ["Payer l'eau", "payer l'eau", "Lire"] {
            let made = ask(&pool, CHAT, "add_task", json!({ "title": title })).await?;
            assert!(made["confirmation"].is_string());
        }
        assert!(
            ask(&pool, CHAT, "add_task", json!({ "title": "" }))
                .await
                .is_err()
        );
        let list = ask(&pool, CHAT, "list_tasks", json!({})).await?;
        assert_eq!(list["taches"].as_array().map(Vec::len), Some(2));
        assert_eq!(list["taches"][0]["tache"], "Payer l'eau");
        let id = json!({ "task_id": list["taches"][0]["task_id"] });
        assert!(
            ask(&pool, OTHER, "complete_task", id.clone())
                .await
                .is_err()
        );
        ask(&pool, CHAT, "complete_task", id.clone()).await?;
        assert!(ask(&pool, CHAT, "complete_task", id).await.is_err());
        let list = ask(&pool, CHAT, "list_tasks", json!({})).await?;
        assert_eq!(list["taches"].as_array().map(Vec::len), Some(1));
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn le_bonjour_se_regle_et_s_arrete(pool: PgPool) -> TestResult {
        people(&pool).await?;
        let hour = async || {
            sqlx::query_scalar::<_, Option<String>>(
                "select to_char(daily_hello_at, 'HH24:MI') from users where chat_id = $1",
            )
            .bind(CHAT)
            .fetch_one(&pool)
            .await
        };
        assert_eq!(hour().await?, None);
        let made = ask(&pool, CHAT, "set_daily_hello", json!({ "time": "07:30" })).await?;
        assert!(
            made["confirmation"].to_string().contains("7 h 30"),
            "{made}"
        );
        assert_eq!(hour().await?.as_deref(), Some("07:30"));
        for time in ["25:00", "matin", "allballs", "7"] {
            let result = ask(&pool, CHAT, "set_daily_hello", json!({ "time": time })).await;
            assert!(result.is_err(), "{time}");
        }
        ask(&pool, CHAT, "set_daily_hello", json!({ "time": "" })).await?;
        assert_eq!(hour().await?, None);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn gemini_connait_la_date_et_les_derniers_rappels(pool: PgPool) -> TestResult {
        people(&pool).await?;
        for (id, body, ago) in [
            (CHAT, "boire de l'eau", 1),
            (CHAT, "vieux", 30),
            (OTHER, "autre", 1),
        ] {
            sqlx::query(
                "insert into reminders (chat_id, body, due_at, sent_at)
                 values ($1, $2, now(), now() - make_interval(hours => $3))",
            )
            .bind(id)
            .bind(body)
            .bind(ago)
            .execute(&pool)
            .await?;
        }
        let text = context(&pool, HAITI, CHAT).await?;
        let today: String =
            sqlx::query_scalar("select to_char(now() at time zone $1, 'YYYY-MM-DD')")
                .bind(HAITI)
                .fetch_one(&pool)
                .await?;
        assert!(text.contains(&today), "{text}");
        assert!(
            text.contains(&tomorrow(&pool, "").await?.replace('T', "")),
            "{text}"
        );
        assert!(text.contains("boire de l'eau"), "{text}");
        assert!(!text.contains("vieux") && !text.contains("autre"), "{text}");
        Ok(())
    }
}
