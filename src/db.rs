//! Accès à PostgreSQL.

use std::fmt;

use sqlx::{
    PgConnection, PgPool,
    migrate::MigrateError,
    postgres::{PgConnectOptions, PgSslMode},
};

const SUPABASE_CA: &[u8] = include_bytes!("../certs/supabase-ca.crt");

/// Sans `sslmode` dans l'adresse, la connexion est chiffrée ou refusée, sauf sur cet ordinateur.
/// Sinon, sqlx continuerait en clair si le serveur refuse le chiffrement.
pub fn options(url: &str) -> Result<PgConnectOptions, sqlx::Error> {
    let options: PgConnectOptions = url.trim().parse()?;
    let is_local = ["localhost", "127.0.0.1", "::1", "[::1]"].contains(&options.get_host())
        || options.get_socket().is_some();
    // Supabase signe avec son propre certificat : on le vérifie, nom du serveur compris.
    let host = options.get_host();
    if host.ends_with(".supabase.com") || host.ends_with(".supabase.co") {
        return Ok(options
            .ssl_mode(PgSslMode::VerifyFull)
            .ssl_root_cert_from_pem(SUPABASE_CA.to_vec()));
    }
    // `Prefer` est la valeur par défaut de sqlx.
    if is_local || !matches!(options.get_ssl_mode(), PgSslMode::Prefer) {
        return Ok(options);
    }
    Ok(options.ssl_mode(PgSslMode::Require))
}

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

/// Les identifiants qui ont droit à une réponse : ceux du serveur, puis ceux du tableau de bord.
pub async fn allowed(pool: &PgPool, fixed: &[String]) -> Result<Vec<String>, sqlx::Error> {
    let added: Vec<String> =
        sqlx::query_scalar("select chat_id from access where chat_id is not null order by chat_id")
            .fetch_all(pool)
            .await?;
    let mut allowed = fixed.to_vec();
    allowed.extend(added.into_iter().filter(|id| !fixed.contains(id)));
    Ok(allowed)
}

/// Vrai si cet identifiant a déjà été reconnu.
pub async fn is_granted(pool: &PgPool, chat_id: &str) -> Result<bool, sqlx::Error> {
    sqlx::query_scalar("select exists (select 1 from access where chat_id = $1)")
        .bind(chat_id)
        .fetch_one(pool)
        .await
}

/// Relie un numéro autorisé à l'identifiant sous lequel WhatsApp le montre.
/// Faux si ce numéro n'est pas autorisé.
pub async fn grant(pool: &PgPool, phone: &str, chat_id: &str) -> Result<bool, sqlx::Error> {
    let result = sqlx::query("update access set chat_id = $2 where phone = $1")
        .bind(phone)
        .bind(chat_id)
        .execute(pool)
        .await?;
    Ok(result.rows_affected() == 1)
}

/// Vrai une fois par jour et par inconnu, 30 fois par jour en tout : au-delà, WhatsApp
/// pourrait bloquer le numéro de Merly.
pub async fn refusal_due(pool: &PgPool, sender: &str) -> Result<bool, sqlx::Error> {
    let result = sqlx::query(
        "insert into refusals (sender)
         select $1 where (select count(*) from refusals where sent_at > now() - interval '1 day') < 30
         on conflict (sender) do update set sent_at = now()
           where refusals.sent_at < now() - interval '1 day'",
    )
    .bind(sender)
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

/// Effacer et retenir passent l'un après l'autre : un souvenir effacé ne revient pas.
const LOCK_USER: &str = "select 1 from users where chat_id = $1 for update";

/// Messages, souvenirs, tâches, rappels et bonjour quotidien, tous ou aucun.
pub async fn erase_history(pool: &PgPool, chat_id: &str) -> Result<(), sqlx::Error> {
    let mut transaction = pool.begin().await?;
    for query in [
        LOCK_USER,
        "delete from messages where chat_id = $1",
        "delete from memories where chat_id = $1",
        "delete from tasks where chat_id = $1",
        "delete from reminders where chat_id = $1",
        "update users set daily_hello_at = null where chat_id = $1",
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

/// Un fait durable sur la personne, ou la façon dont elle aime qu'on lui parle.
#[derive(Debug, Default, PartialEq, sqlx::FromRow)]
pub struct Memory {
    /// Donné par la base : la personne s'en sert avec /oublier.
    pub id: i64,
    pub fact: String,
    pub keywords: Vec<String>,
    /// Accompagne chaque message.
    pub core: bool,
    /// Une façon de parler, pas un fait. Accompagne aussi chaque message.
    pub style: bool,
}

/// Du plus ancien au plus récent.
pub async fn memories(pool: &PgPool, chat_id: &str) -> Result<Vec<Memory>, sqlx::Error> {
    sqlx::query_as(
        "select id, fact, keywords, core, style from memories where chat_id = $1 order by id",
    )
    .bind(chat_id)
    .fetch_all(pool)
    .await
}

/// Jusqu'à 5 faits où l'un des mots se trouve, malgré les fautes. `words` : sans accents.
pub async fn search_memories(
    pool: &PgPool,
    chat_id: &str,
    words: &[&str],
) -> Result<Vec<String>, sqlx::Error> {
    sqlx::query_scalar(
        "select fact from memories, lateral (
           select max(word_similarity(word, unaccent(lower(concat_ws(' ', fact, array_to_string(keywords, ' '))))))
             as score from unnest($2::text[]) as word
         ) as match
         where chat_id = $1 and not style and score > 0.5
         order by score desc, id desc
         limit 5",
    )
    .bind(chat_id)
    .bind(words)
    .fetch_all(pool)
    .await
}

/// Rend les souvenirs retirés, parmi ceux de cette personne.
pub async fn forget(pool: &PgPool, chat_id: &str, ids: &[i64]) -> Result<Vec<String>, sqlx::Error> {
    sqlx::query_scalar("delete from memories where chat_id = $1 and id = any($2) returning fact")
        .bind(chat_id)
        .bind(ids)
        .fetch_all(pool)
        .await
}

/// Les 100 premiers messages de la personne pas encore lus, écrits avant le dernier soir :
/// `hour` heures, dans le fuseau `timezone`. Rien sans accord.
pub async fn unread_messages(
    pool: &PgPool,
    chat_id: &str,
    hour: i32,
    timezone: &str,
) -> Result<Vec<(i64, String)>, sqlx::Error> {
    sqlx::query_as(
        "select id, content from messages join users using (chat_id)
         where chat_id = $1 and role = 'user' and consented_at is not null and id > remembered_id
           and created_at < (date_trunc('day', now() at time zone $3 - make_interval(hours => $2))
             + make_interval(hours => $2)) at time zone $3
         order by id
         limit 100",
    )
    .bind(chat_id)
    .bind(hour)
    .bind(timezone)
    .fetch_all(pool)
    .await
}

/// Garde les faits lus jusqu'au message `last`. Rien si la personne l'a effacé entre-temps.
pub async fn save_memories(
    pool: &PgPool,
    chat_id: &str,
    last: i64,
    memories: &[Memory],
) -> Result<(), sqlx::Error> {
    let mut transaction = pool.begin().await?;
    sqlx::query(LOCK_USER)
        .bind(chat_id)
        .execute(&mut *transaction)
        .await?;
    let read = sqlx::query(
        "update users set remembered_id = $2
         where chat_id = $1 and exists (select 1 from messages where id = $2)",
    )
    .bind(chat_id)
    .bind(last)
    .execute(&mut *transaction)
    .await?;
    if read.rows_affected() == 0 {
        return Ok(());
    }
    for memory in memories {
        sqlx::query(
            "insert into memories (chat_id, fact, keywords, core, style) values ($1, $2, $3, $4, $5)",
        )
        .bind(chat_id)
        .bind(&memory.fact)
        .bind(&memory.keywords)
        .bind(memory.core)
        .bind(memory.style)
        .execute(&mut *transaction)
        .await?;
    }
    transaction.commit().await
}

/// Les tâches à faire, de la plus ancienne à la plus récente.
pub async fn tasks(pool: &PgPool, chat_id: &str) -> Result<Vec<(i64, String)>, sqlx::Error> {
    sqlx::query_as("select id, title from tasks where chat_id = $1 and done_at is null order by id")
        .bind(chat_id)
        .fetch_all(pool)
        .await
}

pub async fn add_task(pool: &PgPool, chat_id: &str, title: &str) -> Result<(), sqlx::Error> {
    sqlx::query("insert into tasks (chat_id, title) values ($1, $2)")
        .bind(chat_id)
        .bind(title)
        .execute(pool)
        .await?;
    Ok(())
}

pub async fn complete_task(
    pool: &PgPool,
    chat_id: &str,
    id: i64,
) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar(
        "update tasks set done_at = now()
         where chat_id = $1 and id = $2 and done_at is null returning title",
    )
    .bind(chat_id)
    .bind(id)
    .fetch_optional(pool)
    .await
}

/// Une date sous la forme « ID DD MM YYYY HH24 MI », que `agenda::spoken` met en français.
#[derive(sqlx::FromRow)]
pub struct Reminder {
    pub id: i64,
    pub body: String,
    pub due: String,
    pub repeat: Option<String>,
}

/// Les rappels à venir, du plus proche au plus lointain.
pub async fn reminders(
    pool: &PgPool,
    chat_id: &str,
    zone: &str,
) -> Result<Vec<Reminder>, sqlx::Error> {
    sqlx::query_as(
        "select id, body, to_char(due_at at time zone $2, 'ID DD MM YYYY HH24 MI') as due, repeat
         from reminders where chat_id = $1 and (sent_at is null or repeat is not null)
         order by due_at, id",
    )
    .bind(chat_id)
    .bind(zone)
    .fetch_all(pool)
    .await
}

#[derive(sqlx::FromRow)]
pub struct Due {
    pub spoken: String,
    pub past: bool,
    pub far: bool,
}

/// `due_at` : « 2026-12-31T18:00 », à l'heure de `zone`.
pub async fn check_due(pool: &PgPool, due_at: &str, zone: &str) -> Result<Due, sqlx::Error> {
    sqlx::query_as(
        "select to_char(due_at at time zone $2, 'ID DD MM YYYY HH24 MI') as spoken,
           due_at <= now() as past, due_at > now() + interval '2 years' as far
         from (select $1::text::timestamp at time zone $2 as due_at) as wanted",
    )
    .bind(due_at)
    .bind(zone)
    .fetch_one(pool)
    .await
}

pub async fn add_reminder(
    pool: &PgPool,
    chat_id: &str,
    body: &str,
    due_at: &str,
    repeat: Option<&str>,
    zone: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "insert into reminders (chat_id, body, due_at, repeat)
         values ($1, $2, $3::text::timestamp at time zone $5, $4)",
    )
    .bind(chat_id)
    .bind(body)
    .bind(due_at)
    .bind(repeat)
    .bind(zone)
    .execute(pool)
    .await?;
    Ok(())
}

pub async fn cancel_reminder(
    pool: &PgPool,
    chat_id: &str,
    id: i64,
) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar(
        "delete from reminders
         where chat_id = $1 and id = $2 and (sent_at is null or repeat is not null) returning body",
    )
    .bind(chat_id)
    .bind(id)
    .fetch_optional(pool)
    .await
}

/// Ceux des 12 dernières heures : la personne y répond peut-être.
pub async fn sent_reminders(pool: &PgPool, chat_id: &str) -> Result<Vec<String>, sqlx::Error> {
    sqlx::query_scalar(
        "select body from reminders
         where chat_id = $1 and sent_at > now() - interval '12 hours' order by sent_at",
    )
    .bind(chat_id)
    .fetch_all(pool)
    .await
}

/// Aujourd'hui et les 7 jours suivants : la date pour `agenda::spoken`, puis « 2026-12-31 ».
pub async fn calendar(pool: &PgPool, zone: &str) -> Result<Vec<(String, String)>, sqlx::Error> {
    sqlx::query_as(
        "select to_char(day, 'ID DD MM YYYY HH24 MI'), to_char(day, 'YYYY-MM-DD')
         from generate_series(0, 7) as n, lateral (select now() at time zone $1 + make_interval(days => n) as day) as days
         order by n",
    )
    .bind(zone)
    .fetch_all(pool)
    .await
}

/// `time` : « 07:30 ». Si l'heure est passée, le premier bonjour part demain.
pub async fn set_daily_hello(
    pool: &PgPool,
    chat_id: &str,
    time: Option<&str>,
    zone: &str,
) -> Result<(), sqlx::Error> {
    sqlx::query(
        "update users set daily_hello_at = $2::text::time,
           hello_sent_on = case when local::time >= $2::text::time then local::date end
         from (select now() at time zone $3 as local) as clock
         where chat_id = $1",
    )
    .bind(chat_id)
    .bind(time)
    .bind(zone)
    .execute(pool)
    .await?;
    Ok(())
}

/// Seulement pour les personnes autorisées et d'accord.
pub async fn due_reminders(pool: &PgPool, chat_ids: &[String]) -> Result<Vec<i64>, sqlx::Error> {
    sqlx::query_scalar(
        "select id from reminders join users using (chat_id)
         where chat_id = any($1) and consented_at is not null
           and due_at <= now() and (sent_at is null or repeat is not null)
         order by due_at, id",
    )
    .bind(chat_ids)
    .fetch_all(pool)
    .await
}

#[derive(sqlx::FromRow)]
pub struct DueReminder {
    pub chat_id: String,
    pub body: String,
    pub due: String,
    pub late_minutes: i32,
}

/// Marque un rappel comme envoyé, ou le reporte à sa prochaine date s'il se répète.
/// À valider une fois le message parti. `None` : un autre serveur s'en occupe.
pub async fn take_reminder(
    connection: &mut PgConnection,
    id: i64,
    zone: &str,
) -> Result<Option<DueReminder>, sqlx::Error> {
    sqlx::query_as(
        "with due as (
           select id, due_at from reminders
           where id = $1 and due_at <= now() and (sent_at is null or repeat is not null)
           for update skip locked
         )
         update reminders set sent_at = now(),
           due_at = public.next_due(due.due_at, repeat, $2, now())
         from due where reminders.id = due.id
         returning chat_id, body, to_char(due.due_at at time zone $2, 'ID DD MM YYYY HH24 MI') as due,
           (extract(epoch from now() - due.due_at) / 60)::int4 as late_minutes",
    )
    .bind(id)
    .bind(zone)
    .fetch_optional(connection)
    .await
}

/// Ceux dont l'heure est passée depuis moins de 2 heures, une fois par jour.
pub async fn due_hellos(
    pool: &PgPool,
    chat_ids: &[String],
    zone: &str,
) -> Result<Vec<String>, sqlx::Error> {
    sqlx::query_scalar(
        "select chat_id from users, (select now() at time zone $2 as local) as clock
         where chat_id = any($1) and consented_at is not null
           and hello_sent_on is distinct from local::date
           and local >= local::date + daily_hello_at
           and local < local::date + daily_hello_at + interval '2 hours'",
    )
    .bind(chat_ids)
    .bind(zone)
    .fetch_all(pool)
    .await
}

/// Note le bonjour du jour et rend le rang de ce jour dans l'année. À valider une fois parti.
pub async fn take_hello(
    connection: &mut PgConnection,
    chat_id: &str,
    zone: &str,
) -> Result<Option<i32>, sqlx::Error> {
    sqlx::query_scalar(
        "update users set hello_sent_on = (now() at time zone $2)::date
         where chat_id = $1 and daily_hello_at is not null
           and hello_sent_on is distinct from (now() at time zone $2)::date
         returning extract(doy from hello_sent_on)::int4",
    )
    .bind(chat_id)
    .bind(zone)
    .fetch_optional(connection)
    .await
}

#[derive(Debug, Default, PartialEq, sqlx::FromRow)]
pub struct Book {
    pub drive_id: String,
    pub title: String,
    pub author: Option<String>,
    pub folder: Option<String>,
    pub mime: String,
    pub size_bytes: Option<i64>,
    /// Le site d'où vient le livre. Absent : Drive.
    pub source: Option<String>,
}

/// Remplace la liste des livres de Drive, sans toucher aux résumés de ceux qui restent.
/// `modified_at` : la date de Drive, au format RFC 3339.
pub async fn replace_books(
    pool: &PgPool,
    books: &[(Book, Option<String>)],
) -> Result<(), sqlx::Error> {
    let mut transaction = pool.begin().await?;
    for (book, modified_at) in books {
        sqlx::query(
            "insert into books (drive_id, title, author, folder, mime, size_bytes, modified_at)
             values ($1, $2, $3, $4, $5, $6, $7::timestamptz)
             on conflict (drive_id) do update set
               title = excluded.title, author = excluded.author, folder = excluded.folder,
               mime = excluded.mime, size_bytes = excluded.size_bytes, modified_at = excluded.modified_at",
        )
        .bind(&book.drive_id)
        .bind(&book.title)
        .bind(&book.author)
        .bind(&book.folder)
        .bind(&book.mime)
        .bind(book.size_bytes)
        .bind(modified_at)
        .execute(&mut *transaction)
        .await?;
    }
    let ids: Vec<&str> = books
        .iter()
        .map(|(book, _)| book.drive_id.as_str())
        .collect();
    sqlx::query("delete from books where source is null and drive_id <> all($1)")
        .bind(ids)
        .execute(&mut *transaction)
        .await?;
    transaction.commit().await
}

/// Jusqu'à 5 livres de Drive, les plus proches d'abord. Sans recherche : 5 au hasard.
pub async fn search_books(pool: &PgPool, query: &str) -> Result<Vec<Book>, sqlx::Error> {
    sqlx::query_as(
        "select drive_id, title, author, folder, mime, size_bytes, source
         from books, lateral (select case when $1 = '' then random() else word_similarity(
           unaccent(lower($1)), unaccent(lower(concat_ws(' ', author, title, author, folder)))
         ) end as score) as match
         where source is null and ($1 = '' or score > 0.4)
         order by score desc
         limit 5",
    )
    .bind(query.trim())
    .fetch_all(pool)
    .await
}

pub async fn count_books(pool: &PgPool) -> Result<i64, sqlx::Error> {
    sqlx::query_scalar("select count(*) from books where source is null")
        .fetch_one(pool)
        .await
}

pub async fn find_book(pool: &PgPool, drive_id: &str) -> Result<Option<Book>, sqlx::Error> {
    sqlx::query_as(
        "select drive_id, title, author, folder, mime, size_bytes, source from books where drive_id = $1",
    )
    .bind(drive_id)
    .fetch_optional(pool)
    .await
}

/// Garde les livres trouvés sur un site : Gemini les désigne ensuite par leur identifiant.
pub async fn save_web_books(pool: &PgPool, books: &[Book]) -> Result<(), sqlx::Error> {
    for book in books {
        sqlx::query(
            "insert into books (drive_id, title, mime, source) values ($1, $2, $3, $4)
             on conflict (drive_id) do update set title = excluded.title, source = excluded.source",
        )
        .bind(&book.drive_id)
        .bind(&book.title)
        .bind(&book.mime)
        .bind(&book.source)
        .execute(pool)
        .await?;
    }
    Ok(())
}

/// Le résumé en cache, si le fichier n'a pas changé depuis.
pub async fn summary(pool: &PgPool, drive_id: &str) -> Result<Option<String>, sqlx::Error> {
    sqlx::query_scalar(
        "select content from summaries join books using (drive_id)
         where drive_id = $1 and scope = 'livre' and source_modified_at is not distinct from modified_at",
    )
    .bind(drive_id)
    .fetch_optional(pool)
    .await
}

pub async fn save_summary(pool: &PgPool, drive_id: &str, text: &str) -> Result<(), sqlx::Error> {
    sqlx::query(
        "insert into summaries (drive_id, content, source_modified_at)
         select drive_id, $2, modified_at from books where drive_id = $1
         on conflict (drive_id, scope) do update set
           content = excluded.content, source_modified_at = excluded.source_modified_at",
    )
    .bind(drive_id)
    .bind(text)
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

/// Incrémente le compteur du jour pour `cle` et rend vrai tant qu'on reste sous `limite`.
/// Réutilise `site_quota` (nettoyée par `retention`). Même requête que le site.
// `allow(dead_code)` retiré en Task 5, quand search_info l'appelle.
#[allow(dead_code)]
pub async fn bump_quota(pool: &PgPool, cle: &str, limite: i32) -> Result<bool, sqlx::Error> {
    let n: Option<i32> = sqlx::query_scalar(
        "insert into site_quota (cle, jour) values ($1, current_date)
         on conflict (cle, jour) do update set n = site_quota.n + 1 where site_quota.n < $2
         returning n",
    )
    .bind(cle)
    .bind(limite)
    .fetch_optional(pool)
    .await?;
    Ok(n.is_some())
}

/// Ces tests demandent une base PostgreSQL, donc `cargo test` les saute :
/// `DATABASE_URL=… cargo test -- --ignored`. sqlx crée une base jetable par test.
#[cfg(test)]
mod tests {
    use super::*;

    const TABLES: [&str; 16] = [
        "_sqlx_migrations",
        "access",
        "books",
        "events",
        "llm_usage",
        "memories",
        "messages",
        "processed",
        "refusals",
        "reminders",
        "settings",
        "site_quota",
        "summaries",
        "tasks",
        "trusted_contacts",
        "users",
    ];

    #[test]
    fn une_base_distante_est_toujours_chiffree() -> Result<(), sqlx::Error> {
        for (url, expected) in [
            (
                "postgres://a:b@x.pooler.supabase.com:5432/postgres",
                "VerifyFull",
            ),
            ("postgres://a@localhost/merly", "Prefer"),
            ("postgres://a@127.0.0.1:5432/merly", "Prefer"),
            ("postgres://a@base/merly?sslmode=disable", "Disable"),
            ("postgres://a@base/merly?sslmode=verify-full", "VerifyFull"),
            (
                "postgres://a@x.pooler.supabase.com:5432/postgres",
                "VerifyFull",
            ),
            (
                "postgres://a@db.x.supabase.co/postgres?sslmode=require",
                "VerifyFull",
            ),
            (
                "postgres://a@supabase.com.pirate.example/postgres",
                "Require",
            ),
        ] {
            let mode = options(url)?.get_ssl_mode();
            assert_eq!(format!("{mode:?}"), expected, "{url}");
        }
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn le_quota_quotidien_s_incremente_et_se_bloque(pool: PgPool) -> Result<(), sqlx::Error> {
        // Limite 2 : deux passages, puis blocage.
        assert!(bump_quota(&pool, "web:111@lid", 2).await?);
        assert!(bump_quota(&pool, "web:111@lid", 2).await?);
        assert!(!bump_quota(&pool, "web:111@lid", 2).await?);
        // Une autre personne a son propre compte.
        assert!(bump_quota(&pool, "web:222@lid", 2).await?);
        Ok(())
    }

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
            "select count(*), coalesce(array_agg(tablename::text) filter (where not rowsecurity), '{}') from pg_tables where schemaname in ('public', 'web_auth')",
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

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn un_livre_se_trouve_malgre_les_accents_et_les_fautes(
        pool: PgPool,
    ) -> Result<(), sqlx::Error> {
        let books: Vec<_> = [
            (
                "Gouverneurs de la rosée",
                "Jacques Roumain",
                "Romans haïtiens",
            ),
            ("La confiance en soi", "Charles Pépin", "Psychologie"),
            ("L'Étranger", "Albert Camus", "Romans"),
            ("Les Misérables", "Victor Hugo", "Romans"),
            ("Le Petit Prince", "Antoine de Saint-Exupéry", "Contes"),
            ("Candide", "Voltaire", "Contes"),
        ]
        .into_iter()
        .map(|(title, author, folder)| {
            let book = Book {
                drive_id: title.into(),
                title: title.into(),
                author: Some(author.into()),
                folder: Some(folder.into()),
                mime: "application/pdf".into(),
                size_bytes: Some(1),
                source: None,
            };
            (book, Some("2026-12-01T10:00:00.000Z".to_string()))
        })
        .collect();
        replace_books(&pool, &books).await?;

        for (query, expected) in [
            ("confiance en soi", "La confiance en soi"),
            ("ROUMAIN", "Gouverneurs de la rosée"),
            ("gouverneur de la rosee", "Gouverneurs de la rosée"),
            ("etranger camus", "L'Étranger"),
            ("victor ugo", "Les Misérables"),
            ("psychologie", "La confiance en soi"),
        ] {
            let found = search_books(&pool, query).await?;
            let first = found.first().map(|book| book.title.as_str());
            assert_eq!(first, Some(expected), "{query}");
        }
        assert!(
            search_books(&pool, "astrophysique quantique")
                .await?
                .is_empty()
        );
        assert_eq!(search_books(&pool, " ").await?.len(), 5);
        assert_eq!(count_books(&pool).await?, 6);
        assert_eq!(
            find_book(&pool, "Candide").await?.as_ref(),
            books.last().map(|b| &b.0)
        );
        assert_eq!(find_book(&pool, "../secret").await?, None);
        Ok(())
    }
}
