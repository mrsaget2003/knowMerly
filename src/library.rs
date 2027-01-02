//! Les livres : synchronisation avec Drive, recherche et envoi.

use std::{collections::HashMap, error::Error, time::Duration};

use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::PgPool;
use tokio::sync::Notify;

use crate::{
    AppState, agenda,
    db::{self, Book},
    drive::{Drive, DriveError, File},
    epub, events,
    llm::{Document, LlmError, Tools},
    memory, wikisource,
};

const SYNC_EVERY: Duration = Duration::from_secs(6 * 3600);
const SYNC_RETRY: Duration = Duration::from_secs(600);
const TOO_LARGE: &str = "Ce livre est trop lourd pour que je l'envoie ici.";
const UNREADABLE: &str =
    "Je n'ai pas réussi à lire ce livre : il est peut-être abîmé, protégé ou trop long.";
/// Par message de la personne.
const MAX_SENT: usize = 3;
/// La limite de Gemini pour un PDF.
const MAX_READ: u64 = 50 << 20;
/// Environ 200 000 tokens : au-delà, l'offre gratuite de Gemini refuse souvent.
const MAX_TEXT: usize = 800_000;
/// En dessous, c'est une page vide ou une liste, pas un livre.
const MIN_TEXT: usize = 500;
const MAX_QUERY: usize = 100;
const PDF: &str = "application/pdf";
pub const CLOSED: &str = "Je n'arrive pas à ouvrir la bibliothèque pour le moment.";

pub struct Library {
    pub drive: Drive,
    /// Réveille la synchronisation, à la demande du tableau de bord.
    pub wake: Notify,
}

impl Library {
    pub fn new(drive: Drive) -> Self {
        let wake = Notify::new();
        Self { drive, wake }
    }

    /// Rend le nombre de livres.
    pub async fn sync(&self, pool: &PgPool) -> Result<usize, Box<dyn Error + Send + Sync>> {
        // Un même fichier peut être vu par deux dossiers.
        let books: HashMap<String, _> = self
            .drive
            .list()
            .await?
            .into_iter()
            .map(|file| (file.id.clone(), book(file)))
            .collect();
        let books: Vec<_> = books.into_values().collect();
        db::replace_books(pool, &books).await?;
        events::record(pool, "library_synced", json!({ "books": books.len() })).await;
        Ok(books.len())
    }

    /// Au démarrage, puis toutes les 6 heures ou à la demande.
    pub async fn keep_in_sync(&self, pool: PgPool) {
        loop {
            let pause = match self.sync(&pool).await {
                Ok(books) => {
                    tracing::info!(books, "bibliothèque à jour");
                    SYNC_EVERY
                }
                Err(error) => {
                    tracing::error!(%error, "bibliothèque non synchronisée");
                    events::record(&pool, "library_error", json!({})).await;
                    SYNC_RETRY
                }
            };
            tokio::select! {
                () = tokio::time::sleep(pause) => {}
                () = self.wake.notified() => {}
            }
        }
    }
}

fn book(file: File) -> (Book, Option<String>) {
    let (title, author) = title_and_author(&file.name);
    let book = Book {
        drive_id: file.id,
        title,
        author,
        folder: Some(file.folder),
        mime: file.mime,
        size_bytes: file.size,
        source: None,
    };
    (book, file.modified_at)
}

/// « Auteur - Titre.pdf » ; sans tiret, tout le nom est le titre.
fn title_and_author(name: &str) -> (String, Option<String>) {
    let name = name.replace('_', " ");
    let name = match name.rsplit_once('.') {
        Some((start, end)) if ["pdf", "epub"].contains(&end.to_lowercase().as_str()) => start,
        _ => &name,
    }
    .trim();
    match name.split_once(" - ") {
        Some((author, title)) => (title.trim().into(), Some(author.trim().into())),
        None => (name.into(), None),
    }
}

/// Un site de `data/site/web.json`.
#[derive(Deserialize)]
pub struct Site {
    pub nom: String,
    pub domaine: String,
    pub proposer: bool,
    pub visiter: bool,
    pub telecharger: bool,
}

pub fn sites() -> Result<Vec<Site>, serde_json::Error> {
    #[derive(Deserialize)]
    struct File {
        sites: Vec<Site>,
    }
    let file: File = serde_json::from_str(include_str!("../data/site/web.json"))?;
    Ok(file.sites)
}

/// Les adresses à donner quand un livre manque.
pub fn suggestions() -> Result<String, serde_json::Error> {
    let lines: Vec<String> = sites()?
        .iter()
        .filter(|site| site.proposer)
        .map(|site| format!("{} : https://{}", site.nom, site.domaine))
        .collect();
    Ok(lines.join("\n"))
}

/// Les outils donnés à Gemini. Le destinataire vient du serveur, jamais du modèle.
pub struct Shelf<'a> {
    pub state: &'a AppState,
    pub chat_id: &'a str,
    /// Titres des livres envoyés pendant cette réponse.
    pub sent: Vec<String>,
    /// Confirmations des tâches et des rappels, à dire même si Gemini tombe en panne.
    pub done: Vec<String>,
    /// Téléchargements et lectures annoncés pendant cette réponse.
    announced: usize,
}

impl<'a> Shelf<'a> {
    pub fn new(state: &'a AppState, chat_id: &'a str) -> Self {
        Self {
            state,
            chat_id,
            sent: Vec::new(),
            done: Vec::new(),
            announced: 0,
        }
    }
}

impl Tools for Shelf<'_> {
    fn declarations(&self) -> Vec<Value> {
        let tool = |name: &str, description: &str, field: &str, about: &str| {
            json!({
                "type": "function",
                "name": name,
                "description": description,
                "parameters": {
                    "type": "object",
                    "properties": { field: { "type": "string", "description": about } },
                    "required": [field],
                },
            })
        };
        let mut tools = Vec::new();
        if self.state.library.is_some() {
            tools.push(tool(
                "search_books",
                "Cherche dans la bibliothèque. Rend 5 livres au plus, avec leur book_id, et le nombre total de livres.",
                "query",
                "Titre, auteur ou thème, en quelques mots. Vide : 5 livres au hasard.",
            ));
        }
        if self.state.wikisource.is_some() {
            tools.push(tool(
                "search_web",
                "Cherche un livre libre de droits sur un site légal, quand la bibliothèque ne l'a pas. Ne télécharge rien. Rend 5 livres au plus, avec leur book_id et le nom du site.",
                "query",
                "Titre et auteur seulement. Jamais rien sur la personne.",
            ));
        }
        if !tools.is_empty() {
            let book_id = "Le book_id donné par une recherche.";
            tools.push(tool(
                "send_book",
                "Envoie le fichier d'un livre à la personne, seulement si elle le demande. Un livre du web est d'abord téléchargé.",
                "book_id",
                book_id,
            ));
            tools.push(tool(
                "summarize_book",
                "Lit un livre et rend son résumé, seulement si la personne le demande.",
                "book_id",
                book_id,
            ));
        }
        tools.push(tool(
            "recall_memory",
            "Cherche dans ce que la personne a dit il y a longtemps. Rend 5 souvenirs au plus.",
            "query",
            "Quelques mots simples, avec des synonymes : « chien animal ».",
        ));
        if self.state.settings.get().web_search {
            tools.push(tool(
                "search_info",
                "Cherche une information d'actualité ou un fait sur le web et rend une réponse avec ses sources.",
                "query",
                "La question, en quelques mots. Jamais rien d'intime sur la personne.",
            ));
        }
        tools.extend(agenda::declarations());
        tools
    }

    async fn call(&mut self, name: &str, arguments: &Value) -> Value {
        let text = |field: &str| arguments[field].as_str().unwrap_or_default();
        let result = match name {
            "search_books" => self.search(text("query")).await,
            "search_web" => self.search_web(text("query")).await,
            "search_info" => self.search_info(text("query")).await,
            "send_book" => self.send(text("book_id")).await,
            "summarize_book" => self.summarize(text("book_id")).await,
            "recall_memory" => memory::recall(&self.state.pool, self.chat_id, text("query"))
                .await
                .map(|facts| json!({ "souvenirs": facts }))
                .map_err(|error| {
                    tracing::error!(%error, "souvenirs illisibles");
                    "souvenirs indisponibles pour le moment".into()
                }),
            _ => {
                let state = self.state;
                let result =
                    agenda::call(&state.pool, &state.timezone, self.chat_id, name, arguments).await;
                if let Ok(Some(text)) = result.as_ref().map(|done| done["confirmation"].as_str())
                    && !self.done.iter().any(|done| done == text)
                {
                    self.done.push(text.into());
                }
                result
            }
        };
        result.unwrap_or_else(|error| json!({ "erreur": error }))
    }
}

impl Shelf<'_> {
    async fn search(&self, query: &str) -> Result<Value, String> {
        let pool = &self.state.pool;
        let books = db::search_books(pool, query).await.map_err(closed)?;
        events::note(pool, "book_searched", json!({ "found": books.len() }));
        let total = db::count_books(pool).await.map_err(closed)?;
        let books: Vec<Value> = books
            .iter()
            .map(|book| json!({ "book_id": book.drive_id, "titre": book.title, "auteur": book.author }))
            .collect();
        Ok(json!({ "total": total, "livres": books }))
    }

    async fn search_web(&self, query: &str) -> Result<Value, String> {
        let site = self.state.wikisource.as_ref().ok_or(CLOSED)?;
        let query: String = query.trim().chars().take(MAX_QUERY).collect();
        if query.is_empty() {
            return Err("donner un titre ou un auteur".into());
        }
        let books = site.search(&query).await.map_err(web_closed)?;
        db::save_web_books(&self.state.pool, &books)
            .await
            .map_err(closed)?;
        let books: Vec<Value> = books
            .iter()
            .map(|book| json!({ "book_id": book.drive_id, "titre": name(book), "site": book.source }))
            .collect();
        Ok(json!({ "livres": books }))
    }

    /// Une recherche web : réponse et sources, avec quota quotidien par personne.
    async fn search_info(&self, query: &str) -> Result<Value, String> {
        let settings = self.state.settings.get();
        if !settings.web_search {
            return Err("la recherche web n'est pas activée".into());
        }
        let query: String = query.trim().chars().take(MAX_QUERY).collect();
        if query.is_empty() {
            return Err("donner une question".into());
        }
        let cle = format!("web:{}", self.chat_id);
        if !db::bump_quota(&self.state.pool, &cle, settings.web_search_daily as i32)
            .await
            .map_err(closed)?
        {
            return Err("limite de recherches atteinte pour aujourd'hui : réessayer demain".into());
        }
        let answer = self
            .state
            .gemini
            .search(&query)
            .await
            .map_err(|error| match error {
                LlmError::Quota => "trop de recherches pour le moment : réessayer plus tard",
                LlmError::Unavailable | LlmError::Unreadable => {
                    "la recherche ne répond pas pour le moment"
                }
                LlmError::Refused => "je ne peux pas chercher cela",
            })?;
        events::record(
            &self.state.pool,
            "web_searched",
            json!({ "sources": answer.sources.len() }),
        )
        .await;
        let sources: Vec<Value> = answer
            .sources
            .iter()
            .map(|source| json!({ "titre": source.title, "url": source.url }))
            .collect();
        Ok(json!({ "reponse": answer.text, "sources": sources }))
    }

    /// Seul un identifiant de la table books mène à un fichier.
    async fn find(&self, book_id: &str) -> Result<Book, String> {
        db::find_book(&self.state.pool, book_id)
            .await
            .map_err(closed)?
            .ok_or_else(|| "livre inconnu : chercher son book_id d'abord".into())
    }

    async fn send(&mut self, book_id: &str) -> Result<Value, String> {
        let book = self.find(book_id).await?;
        let title = name(&book);
        let answer = match &book.source {
            Some(site) => json!({ "envoye": title, "site": site }),
            None => json!({ "envoye": title }),
        };
        if self.sent.contains(&title) {
            return Ok(answer);
        }
        if self.sent.len() >= MAX_SENT {
            return Err(format!(
                "déjà {MAX_SENT} livres envoyés : attendre le prochain message"
            ));
        }
        if book.source.is_some() {
            self.announce(&book, "Un instant.").await?;
        }
        let max_bytes = self.state.settings.get().max_file_bytes;
        let content = self.content(&book, max_bytes).await?.ok_or(TOO_LARGE)?;

        let extension = if book.mime == PDF { "pdf" } else { "epub" };
        let file = match &book.author {
            Some(author) => format!("{author} - {title}.{extension}"),
            None => format!("{title}.{extension}"),
        };
        self.state
            .waha
            .send_file(self.chat_id, &book.mime, &file, &content)
            .await
            .map_err(|error| {
                tracing::error!(%error, "livre non envoyé");
                "le fichier n'a pas pu être envoyé".to_string()
            })?;
        events::record(&self.state.pool, "book_sent", json!({})).await;
        self.sent.push(title);
        Ok(answer)
    }

    async fn summarize(&mut self, book_id: &str) -> Result<Value, String> {
        let book = self.find(book_id).await?;
        let title = name(&book);
        let answer = |summary: &str| json!({ "titre": title, "resume": summary });
        if let Some(summary) = db::summary(&self.state.pool, book_id)
            .await
            .map_err(closed)?
        {
            events::record(&self.state.pool, "summary_cached", json!({})).await;
            return Ok(answer(&summary));
        }

        self.announce(
            &book,
            "Je le lis ensuite : cela peut prendre quelques minutes.",
        )
        .await?;
        let content = self.content(&book, MAX_READ).await?.ok_or(UNREADABLE)?;
        let gemini = &self.state.gemini;
        let summary = if book.mime == PDF {
            gemini.summarize(&title, Document::Pdf(&content)).await
        } else {
            let text = epub::text(&content)
                .filter(|text| (MIN_TEXT..=MAX_TEXT).contains(&text.len()))
                .ok_or(UNREADABLE)?;
            gemini.summarize(&title, Document::Text(&text)).await
        };
        let summary = summary.map_err(|error| match error {
            LlmError::Quota => "trop de demandes pour le moment : réessayer plus tard",
            LlmError::Unavailable => "Gemini ne répond pas pour le moment : réessayer plus tard",
            LlmError::Refused | LlmError::Unreadable => UNREADABLE,
        })?;
        // Sans cache, le résumé reste bon : il sera seulement refait.
        if let Err(error) = db::save_summary(&self.state.pool, book_id, &summary).await {
            tracing::error!(%error, "résumé non gardé");
        }
        events::record(&self.state.pool, "summary_created", json!({})).await;
        Ok(answer(&summary))
    }

    /// Dit à la personne ce qui va être téléchargé ou lu, et d'où. Sans ce message, rien ne part.
    async fn announce(&mut self, book: &Book, then: &str) -> Result<(), String> {
        if self.announced >= MAX_SENT {
            return Err("trop de livres à la fois : attendre le prochain message".into());
        }
        self.announced += 1;
        let title = name(book);
        let text = match (&book.source, wikisource::page_url(book)) {
            (Some(site), Some(url)) => format!(
                "Je télécharge « {title} » depuis {site}, un site légal et gratuit. {then}\nPage d'origine : {url}"
            ),
            _ => format!("Je lis « {title} ». Cela peut prendre quelques minutes."),
        };
        let waha = &self.state.waha;
        waha.send_text(self.chat_id, &text).await.map_err(|error| {
            tracing::error!(%error, "annonce non envoyée");
            "la personne n'a pas pu être prévenue : rien n'a été téléchargé".to_string()
        })?;
        if let Err(error) = waha.start_typing(self.chat_id).await {
            tracing::debug!(%error, "« écrit… » non affiché");
        }
        Ok(())
    }

    /// Rien si le fichier dépasse `max_bytes`. Un livre du web a sa propre limite.
    async fn content(&self, book: &Book, max_bytes: u64) -> Result<Option<Vec<u8>>, String> {
        if book.source.is_some() {
            let site = self.state.wikisource.as_ref().ok_or(CLOSED)?;
            return site
                .download(book, self.state.settings.get().max_file_bytes)
                .await
                .map_err(web_closed);
        }
        let library = self.state.library.as_ref().ok_or(CLOSED)?;
        if book.size_bytes.is_some_and(|size| size > max_bytes as i64) {
            return Ok(None);
        }
        match library.drive.download(&book.drive_id, max_bytes).await {
            Ok(content) => Ok(Some(content)),
            Err(DriveError::TooLarge) => Ok(None),
            Err(error) => Err(closed(error)),
        }
    }
}

/// « Candide/Garnier 1877 » sur Wikisource : une barre est interdite dans un nom de fichier.
fn name(book: &Book) -> String {
    book.title.replace('/', ", ")
}

fn web_closed(error: reqwest::Error) -> String {
    // Sans l'adresse : elle contient ce que la personne cherche.
    tracing::warn!(error = %error.without_url(), "site de livres indisponible");
    "Le site de livres ne répond pas pour le moment.".into()
}

fn closed(error: impl std::fmt::Display) -> String {
    tracing::error!(%error, "bibliothèque indisponible");
    CLOSED.into()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::drive::fake::{self, FOLDER, PDF};

    type TestResult = Result<(), Box<dyn std::error::Error + Send + Sync>>;

    #[test]
    fn le_nom_du_fichier_donne_l_auteur_et_le_titre() {
        for (name, title, author) in [
            (
                "Jacques Roumain - Gouverneurs de la rosée.pdf",
                "Gouverneurs de la rosée",
                Some("Jacques Roumain"),
            ),
            ("Le_petit_livre.epub", "Le petit livre", None),
            (
                "Auteur - Titre - Tome 2.PDF",
                "Titre - Tome 2",
                Some("Auteur"),
            ),
            ("Mi-temps.pdf", "Mi-temps", None),
            (" - .pdf", "-", None),
        ] {
            assert_eq!(
                title_and_author(name),
                (title.to_string(), author.map(String::from)),
                "{name}"
            );
        }
    }

    #[test]
    fn seuls_les_sites_a_proposer_sont_cites() -> TestResult {
        let sites = suggestions()?;
        assert!(sites.contains("https://fr.wikisource.org"), "{sites}");
        assert!(!sites.contains("pglaf"), "{sites}");
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL et openssl"]
    async fn la_synchronisation_ajoute_corrige_et_retire(pool: PgPool) -> TestResult {
        let library = async |folders: &[&str],
                             items|
               -> Result<Library, Box<dyn std::error::Error + Send + Sync>> {
            let fake = fake::drive(folders, items)
                .await
                .map_err(|error| error.to_string())?;
            Ok(Library::new(fake.drive))
        };
        let titles = async || -> Result<Vec<String>, sqlx::Error> {
            sqlx::query_scalar("select title from books order by title")
                .fetch_all(&pool)
                .await
        };
        let root = ("", "d1", "Romans", FOLDER, "");

        let first = library(
            &["d1"],
            vec![
                root,
                ("d1", "a", "X - Un.pdf", PDF, "un"),
                ("d1", "b", "Deux.pdf", PDF, "deux"),
            ],
        )
        .await?;
        assert_eq!(first.sync(&pool).await?, 2);
        assert_eq!(titles().await?, ["Deux", "Un"]);

        let second = library(
            &["d1"],
            vec![root, ("d1", "a", "X - Un, corrigé.pdf", PDF, "un")],
        )
        .await?;
        assert_eq!(second.sync(&pool).await?, 1);
        assert_eq!(titles().await?, ["Un, corrigé"]);

        // Un dossier qui n'est plus partagé ne vide pas la bibliothèque.
        let broken = library(&["d1"], vec![]).await?;
        assert!(broken.sync(&pool).await.is_err());
        assert_eq!(titles().await?, ["Un, corrigé"]);
        Ok(())
    }
}
