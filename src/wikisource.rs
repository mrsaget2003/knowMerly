//! Les livres libres de Wikisource en français, dans la limite de `data/site/web.json`.
//! https://www.mediawiki.org/wiki/API:Search et https://ws-export.wmcloud.org

use std::{collections::HashSet, error::Error, time::Duration};

use reqwest::redirect::Policy;
use serde::Deserialize;

use crate::{
    db::Book,
    http,
    library::{Site, sites},
};

const SITE: &str = "fr.wikisource.org";
const EXPORT: &str = "ws-export.wmcloud.org";
/// L'export fabrique le livre à la demande : mesuré entre 8 s et 1 min.
const TIMEOUT: Duration = Duration::from_secs(120);

const SEARCH_TIMEOUT: Duration = Duration::from_secs(10);
const EPUB: &str = "application/epub+zip";
const PREFIX: &str = "wikisource-";
const MAX_RESULTS: usize = 5;

pub struct Wikisource {
    client: reqwest::Client,
    site: String,
    export: String,
    name: String,
    pub max_bytes: u64,
}

#[derive(Deserialize, Default)]
struct Found {
    #[serde(default)]
    query: Pages,
}

#[derive(Deserialize, Default)]
struct Pages {
    #[serde(default)]
    pages: Vec<Page>,
}

#[derive(Deserialize)]
struct Page {
    pageid: u64,
    title: String,
    index: u32,
    #[serde(default)]
    pageprops: serde_json::Map<String, serde_json::Value>,
}

impl Page {
    /// Une page « disambiguation » liste les éditions d'une œuvre, sans son texte.
    fn lists_editions(&self) -> bool {
        self.pageprops.contains_key("disambiguation")
    }

    /// « Candide/Garnier 1877 » est un livre si « Candide » liste des éditions.
    /// Sinon, une sous-page est un chapitre ou un poème.
    fn is_book(&self, editions: &HashSet<String>) -> bool {
        !self.lists_editions()
            && self
                .title
                .rsplit_once('/')
                .is_none_or(|(parent, part)| part == "Texte entier" || editions.contains(parent))
    }
}

/// La page d'origine d'un livre de Wikisource.
pub fn page_url(book: &Book) -> Option<String> {
    let id = book.drive_id.strip_prefix(PREFIX)?;
    Some(format!("https://{SITE}/?curid={id}"))
}

impl Wikisource {
    /// Absent si `web.json` ne permet plus de visiter Wikisource et de télécharger son export.
    pub fn new(contact: Option<&str>, max_bytes: u64) -> Result<Option<Self>, Box<dyn Error>> {
        Self::with_sites(&sites()?, contact, max_bytes)
    }

    fn with_sites(
        sites: &[Site],
        contact: Option<&str>,
        max_bytes: u64,
    ) -> Result<Option<Self>, Box<dyn Error>> {
        let find = |domain| sites.iter().find(|site| site.domaine == domain);
        let (Some(site), Some(export)) = (find(SITE), find(EXPORT)) else {
            return Ok(None);
        };
        if !site.visiter || !export.telecharger {
            return Ok(None);
        }
        // https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_User-Agent_Policy
        let agent = match contact {
            Some(contact) => format!("book-assistant/0.1 ({contact})"),
            None => "book-assistant/0.1".into(),
        };
        Ok(Some(Self {
            client: http::builder(TIMEOUT)
                .user_agent(agent)
                // Une redirection pourrait mener à un site absent de web.json.
                .redirect(Policy::none())
                .build()?,
            site: format!("https://{SITE}"),
            export: format!("https://{EXPORT}"),
            name: site.nom.clone(),
            max_bytes,
        }))
    }

    pub async fn search(&self, query: &str) -> Result<Vec<Book>, reqwest::Error> {
        let found: Found = self
            .client
            .get(format!("{}/w/api.php", self.site))
            .timeout(SEARCH_TIMEOUT)
            .query(&[
                ("action", "query"),
                ("format", "json"),
                ("formatversion", "2"),
                ("generator", "search"),
                ("gsrsearch", query),
                ("gsrnamespace", "0"),
                ("gsrlimit", "20"),
                ("prop", "pageprops"),
                ("ppprop", "disambiguation"),
            ])
            .send()
            .await?
            .error_for_status()?
            .json()
            .await?;
        let mut pages = found.query.pages;
        pages.sort_by_key(|page| page.index);
        let editions: HashSet<String> = pages
            .iter()
            .filter(|page| page.lists_editions())
            .map(|page| page.title.clone())
            .collect();
        Ok(pages
            .into_iter()
            .filter(|page| page.is_book(&editions))
            .take(MAX_RESULTS)
            .map(|page| Book {
                drive_id: format!("{PREFIX}{}", page.pageid),
                title: page.title,
                mime: EPUB.into(),
                source: Some(self.name.clone()),
                ..Book::default()
            })
            .collect())
    }

    /// Rien si le fichier est trop gros ou n'est pas un EPUB.
    pub async fn download(&self, book: &Book) -> Result<Option<Vec<u8>>, reqwest::Error> {
        let response = self
            .client
            .get(format!("{}/", self.export))
            .query(&[("format", "epub"), ("lang", "fr"), ("page", &book.title)])
            .send()
            .await?
            .error_for_status()?;
        let content = http::read(response, self.max_bytes).await?;
        Ok(content.filter(|content| content.starts_with(b"PK")))
    }
}

#[cfg(test)]
pub mod fake {
    use std::collections::HashMap;

    use axum::{
        Json, Router,
        extract::Query,
        http::{HeaderMap, StatusCode},
        response::{IntoResponse, Redirect, Response},
        routing::get,
    };
    use serde_json::json;
    use tokio::sync::mpsc::{UnboundedReceiver, unbounded_channel};

    use super::*;
    use crate::llm::fake::serve;

    /// L'agent et les paramètres de chaque demande.
    pub type Requests = UnboundedReceiver<(String, HashMap<String, String>)>;

    /// `book` : le fichier rendu par l'export.
    pub async fn wikisource(
        book: Vec<u8>,
        max_bytes: u64,
    ) -> Result<(Wikisource, Requests), Box<dyn Error>> {
        let (sender, requests) = unbounded_channel();
        let page = |id: u64, index: u64, title: &str| json!({ "pageid": id, "ns": 0, "title": title, "index": index });
        let mut editions = page(1, 1, "Candide, ou l’Optimisme");
        editions["pageprops"] = json!({ "disambiguation": "" });
        let found = json!({ "query": { "pages": [
            page(3, 4, "Candide, ou l’Optimisme/Garnier 1877/Chapitre 2"),
            page(4, 3, "Zadig/Le Basilic"),
            page(6, 6, "Micromégas/Texte entier"),
            page(5, 5, "Zadig"),
            page(2, 2, "Candide, ou l’Optimisme/Garnier 1877"),
            editions,
        ] } });
        let router = Router::new()
            .route(
                "/w/api.php",
                get({
                    let sender = sender.clone();
                    async move |headers: HeaderMap, Query(query): Query<HashMap<String, String>>| {
                        let agent = headers.get("user-agent").and_then(|v| v.to_str().ok());
                        let _ = sender.send((agent.unwrap_or_default().into(), query));
                        Json(found)
                    }
                }),
            )
            .route(
                "/",
                get(
                    async move |Query(query): Query<HashMap<String, String>>| -> Response {
                        let page = query.get("page").cloned().unwrap_or_default();
                        let _ = sender.send((String::new(), query));
                        match page.as_str() {
                            "Ailleurs" => Redirect::temporary("/w/api.php").into_response(),
                            "Absent" => StatusCode::NOT_FOUND.into_response(),
                            _ => book.into_response(),
                        }
                    },
                ),
            );
        let url = serve(router).await?;
        let site = Wikisource::new(Some("https://exemple.test"), max_bytes)?.ok_or("site")?;
        Ok((
            Wikisource {
                site: url.clone(),
                export: url,
                ..site
            },
            requests,
        ))
    }
}

#[cfg(test)]
mod tests {
    use super::{fake::wikisource, *};

    type TestResult = Result<(), Box<dyn Error>>;

    fn book(title: &str) -> Book {
        Book {
            title: title.into(),
            ..Book::default()
        }
    }

    #[test]
    fn web_json_decide_si_wikisource_est_ouvert() -> TestResult {
        assert!(Wikisource::new(None, 9)?.is_some());
        for closed in [SITE, EXPORT] {
            let mut sites = sites()?;
            for site in sites.iter_mut().filter(|site| site.domaine == closed) {
                (site.visiter, site.telecharger) = (false, false);
            }
            assert!(
                Wikisource::with_sites(&sites, None, 9)?.is_none(),
                "{closed}"
            );
        }
        Ok(())
    }

    #[tokio::test]
    async fn la_recherche_rend_des_livres_entiers() -> TestResult {
        let (site, mut requests) = wikisource(vec![], 9).await?;
        let books = site.search("Candide Voltaire").await?;
        let found: Vec<_> = books
            .iter()
            .map(|b| (b.drive_id.as_str(), b.title.as_str()))
            .collect();
        // Sans la liste des éditions, ni les chapitres et les poèmes seuls.
        assert_eq!(
            found,
            [
                ("wikisource-2", "Candide, ou l’Optimisme/Garnier 1877"),
                ("wikisource-5", "Zadig"),
                ("wikisource-6", "Micromégas/Texte entier"),
            ]
        );
        assert_eq!(books[0].source.as_deref(), Some("Wikisource en français"));
        assert_eq!(books[0].mime, "application/epub+zip");
        let (agent, query) = requests.try_recv()?;
        assert_eq!(agent, "book-assistant/0.1 (https://exemple.test)");
        assert_eq!(query["gsrsearch"], "Candide Voltaire");
        Ok(())
    }

    #[tokio::test]
    async fn un_livre_se_telecharge_dans_la_limite() -> TestResult {
        let (site, mut requests) = wikisource(b"PK123".to_vec(), 5).await?;
        let content = site.download(&book("Les Fleurs du mal (1868)")).await?;
        assert_eq!(content.as_deref(), Some(b"PK123".as_slice()));
        let (_, query) = requests.try_recv()?;
        assert_eq!(query["page"], "Les Fleurs du mal (1868)");
        assert_eq!(query["format"], "epub");

        assert!(site.download(&book("Absent")).await.is_err());
        // Une redirection pourrait mener à un site interdit.
        assert!(site.download(&book("Ailleurs")).await?.is_none());
        requests.try_recv()?;
        requests.try_recv()?;
        assert!(requests.try_recv().is_err());

        let (site, _requests) = wikisource(b"PK1234".to_vec(), 5).await?;
        assert!(site.download(&book("Trop gros")).await?.is_none());
        let (site, _requests) = wikisource(b"<html>".to_vec(), 50).await?;
        assert!(site.download(&book("Pas un livre")).await?.is_none());
        Ok(())
    }
}
