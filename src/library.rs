//! Les livres : synchronisation avec Drive, recherche et envoi.

use std::{collections::HashMap, error::Error, time::Duration};

use serde::Deserialize;
use serde_json::{Value, json};
use sqlx::PgPool;

use crate::{
    AppState,
    db::{self, Book},
    drive::{Drive, DriveError, File},
    llm::Tools,
};

const SYNC_EVERY: Duration = Duration::from_secs(6 * 3600);
const SYNC_RETRY: Duration = Duration::from_secs(600);
const TOO_LARGE: &str = "Ce livre est trop lourd pour que je l'envoie ici.";
/// Par message de la personne.
const MAX_SENT: usize = 3;
pub const CLOSED: &str = "Je n'arrive pas à ouvrir la bibliothèque pour le moment.";

pub struct Library {
    pub drive: Drive,
    pub max_bytes: u64,
}

impl Library {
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
        Ok(books.len())
    }

    /// Au démarrage, puis toutes les 6 heures.
    pub async fn keep_in_sync(&self, pool: PgPool) {
        loop {
            let pause = match self.sync(&pool).await {
                Ok(books) => {
                    tracing::info!(books, "bibliothèque à jour");
                    SYNC_EVERY
                }
                Err(error) => {
                    tracing::error!(%error, "bibliothèque non synchronisée");
                    SYNC_RETRY
                }
            };
            tokio::time::sleep(pause).await;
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

/// Les sites légaux de `data/site/web.json` à proposer quand un livre manque.
pub fn sites() -> Result<String, serde_json::Error> {
    #[derive(Deserialize)]
    struct File {
        sites: Vec<Site>,
    }
    #[derive(Deserialize)]
    struct Site {
        nom: String,
        domaine: String,
        proposer: bool,
    }
    let file: File = serde_json::from_str(include_str!("../data/site/web.json"))?;
    let lines: Vec<String> = file
        .sites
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
}

impl Tools for Shelf<'_> {
    fn declarations(&self) -> Vec<Value> {
        if self.state.library.is_none() {
            return Vec::new();
        }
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
        vec![
            tool(
                "search_books",
                "Cherche dans la bibliothèque. Rend 5 livres au plus, avec leur book_id, et le nombre total de livres.",
                "query",
                "Titre, auteur ou thème, en quelques mots. Vide : 5 livres au hasard.",
            ),
            tool(
                "send_book",
                "Envoie le fichier d'un livre à la personne, seulement si elle le demande.",
                "book_id",
                "Le book_id donné par search_books.",
            ),
        ]
    }

    async fn call(&mut self, name: &str, arguments: &Value) -> Value {
        let text = |field: &str| arguments[field].as_str().unwrap_or_default();
        let result = match name {
            "search_books" => self.search(text("query")).await,
            "send_book" => self.send(text("book_id")).await,
            _ => Err("outil inconnu".into()),
        };
        result.unwrap_or_else(|error| json!({ "erreur": error }))
    }
}

impl Shelf<'_> {
    async fn search(&self, query: &str) -> Result<Value, String> {
        let pool = &self.state.pool;
        let books = db::search_books(pool, query).await.map_err(closed)?;
        let total = db::count_books(pool).await.map_err(closed)?;
        let books: Vec<Value> = books
            .iter()
            .map(|book| json!({ "book_id": book.drive_id, "titre": book.title, "auteur": book.author }))
            .collect();
        Ok(json!({ "total": total, "livres": books }))
    }

    async fn send(&mut self, book_id: &str) -> Result<Value, String> {
        let library = self.state.library.as_ref().ok_or(CLOSED)?;
        // Seul un identifiant de la table books mène à un fichier.
        let book = db::find_book(&self.state.pool, book_id)
            .await
            .map_err(closed)?
            .ok_or("livre inconnu : chercher son book_id avec search_books")?;
        if self.sent.contains(&book.title) {
            return Ok(json!({ "envoye": book.title }));
        }
        if self.sent.len() >= MAX_SENT {
            return Err(format!(
                "déjà {MAX_SENT} livres envoyés : attendre le prochain message"
            ));
        }
        if book
            .size_bytes
            .is_some_and(|size| size > library.max_bytes as i64)
        {
            return Err(TOO_LARGE.into());
        }

        let content = match library
            .drive
            .download(&book.drive_id, library.max_bytes)
            .await
        {
            Ok(content) => content,
            Err(DriveError::TooLarge) => return Err(TOO_LARGE.into()),
            Err(error) => return Err(closed(error)),
        };
        let extension = if book.mime == "application/pdf" {
            "pdf"
        } else {
            "epub"
        };
        let name = match &book.author {
            Some(author) => format!("{author} - {}.{extension}", book.title),
            None => format!("{}.{extension}", book.title),
        };
        self.state
            .waha
            .send_file(self.chat_id, &book.mime, &name, &content)
            .await
            .map_err(|error| {
                tracing::error!(%error, "livre non envoyé");
                "le fichier n'a pas pu être envoyé".to_string()
            })?;
        self.sent.push(book.title.clone());
        Ok(json!({ "envoye": book.title }))
    }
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
        let sites = sites()?;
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
            Ok(Library {
                drive: fake.drive,
                max_bytes: 100,
            })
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
