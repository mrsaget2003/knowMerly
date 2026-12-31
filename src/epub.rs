//! Le texte d'un EPUB : une archive ZIP de pages XHTML, avec leur ordre de lecture.
//! https://www.w3.org/TR/epub-33/

use std::{
    collections::HashMap,
    io::{Cursor, Read},
};

use zip::ZipArchive;

/// Texte décompressé, au total : une archive piégée peut grossir mille fois.
const MAX_BYTES: usize = 20 << 20;
/// Leur fin est aussi une fin de ligne.
const BLOCKS: [&str; 13] = [
    "p",
    "div",
    "br",
    "li",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "tr",
    "blockquote",
    "section",
];

type Archive<'a> = ZipArchive<Cursor<&'a [u8]>>;

/// Rien si le fichier est abîmé, protégé ou démesuré.
pub fn text(content: &[u8]) -> Option<String> {
    let mut archive = ZipArchive::new(Cursor::new(content)).ok()?;
    let mut left = MAX_BYTES;
    let container = read(&mut archive, "META-INF/container.xml", &mut left)?;
    let package_path = tags(&container, "rootfile").find_map(|tag| attribute(tag, "full-path"))?;
    let package = read(&mut archive, &package_path, &mut left)?;
    let folder = package_path
        .rsplit_once('/')
        .map_or("", |(folder, _)| folder);

    let pages: HashMap<String, String> = tags(&package, "item")
        .filter_map(|tag| Some((attribute(tag, "id")?, attribute(tag, "href")?)))
        .collect();
    let mut text = String::new();
    for id in tags(&package, "itemref").filter_map(|tag| attribute(tag, "idref")) {
        // Une page absente ou illisible annule tout : un résumé partiel serait faux.
        let page = read(&mut archive, &path(folder, pages.get(&id)?), &mut left)?;
        text.push_str(&plain_text(&page));
        text.push('\n');
    }
    Some(text.trim().to_string())
}

fn read(archive: &mut Archive, name: &str, left: &mut usize) -> Option<String> {
    let mut content = String::new();
    let file = archive.by_name(name).ok()?;
    let size = file
        .take(*left as u64 + 1)
        .read_to_string(&mut content)
        .ok()?;
    *left = left.checked_sub(size)?;
    Some(content)
}

/// L'intérieur de chaque balise `name`, avec ou sans préfixe comme `opf:`.
fn tags<'a>(xml: &'a str, name: &'a str) -> impl Iterator<Item = &'a str> {
    xml.split('<')
        .skip(1)
        .filter_map(|part| part.split('>').next())
        .filter(move |tag| tag_name(tag) == name)
}

fn tag_name(tag: &str) -> &str {
    let name = tag
        .split(|c: char| c.is_whitespace() || c == '/')
        .next()
        .unwrap_or_default();
    name.rsplit(':').next().unwrap_or_default()
}

fn attribute(tag: &str, name: &str) -> Option<String> {
    tag.match_indices(name).find_map(|(start, _)| {
        if !tag[..start].ends_with(char::is_whitespace) {
            return None;
        }
        let value = tag[start + name.len()..].trim_start().strip_prefix('=')?;
        let value = value.trim_start();
        let quote = value.chars().next().filter(|c| "\"'".contains(*c))?;
        Some(decode(value[1..].split(quote).next()?))
    })
}

/// « texte », « ../page%201.xhtml#debut » donne « page 1.xhtml ».
fn path(folder: &str, href: &str) -> String {
    let href = href.split('#').next().unwrap_or_default();
    let mut parts: Vec<&str> = folder.split('/').filter(|part| !part.is_empty()).collect();
    let href = percent_decode(href);
    for part in href.split('/') {
        match part {
            ".." => drop(parts.pop()),
            "." | "" => {}
            part => parts.push(part),
        }
    }
    parts.join("/")
}

fn percent_decode(text: &str) -> String {
    let mut bytes = Vec::new();
    let mut rest = text.as_bytes();
    while let [first, end @ ..] = rest {
        let code = (*first == b'%')
            .then(|| std::str::from_utf8(end.get(..2)?).ok())
            .flatten()
            .and_then(|hex| u8::from_str_radix(hex, 16).ok());
        bytes.push(code.unwrap_or(*first));
        rest = if code.is_some() { &end[2..] } else { end };
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

/// Une ligne par paragraphe, sans balises.
fn plain_text(html: &str) -> String {
    let mut text = String::new();
    let mut rest = html;
    while let Some((before, after)) = rest.split_once('<') {
        push(&mut text, before);
        if let Some(comment) = after.strip_prefix("!--") {
            rest = comment.split_once("-->").map_or("", |(_, end)| end);
            continue;
        }
        let Some((tag, end)) = after.split_once('>') else {
            rest = "";
            break;
        };
        rest = end;
        let name = tag_name(tag.trim_start_matches('/'));
        let is_open = !tag.starts_with('/') && !tag.ends_with('/');
        if is_open && ["head", "script", "style"].contains(&name) {
            rest = end
                .split_once(&format!("</{name}"))
                .map_or("", |(_, end)| end)
                .split_once('>')
                .map_or("", |(_, end)| end);
        } else if BLOCKS.contains(&name) {
            text.push('\n');
        }
    }
    push(&mut text, rest);
    let lines: Vec<String> = text
        .lines()
        .map(|line| line.split_whitespace().collect::<Vec<_>>().join(" "))
        .filter(|line| !line.is_empty())
        .collect();
    lines.join("\n")
}

/// Un retour à la ligne dans le fichier n'en est pas un pour le lecteur.
fn push(text: &mut String, part: &str) {
    text.push_str(&decode(&part.replace(['\n', '\r'], " ")));
}

/// « L&#8217;été » donne « L’été ». Une entité inconnue reste telle quelle.
fn decode(text: &str) -> String {
    let mut result = String::new();
    let mut parts = text.split('&');
    result.push_str(parts.next().unwrap_or_default());
    for part in parts {
        let entity = part.split_once(';').and_then(|(name, end)| {
            let character = match name {
                "amp" => '&',
                "lt" => '<',
                "gt" => '>',
                "quot" => '"',
                "apos" => '\'',
                "nbsp" => ' ',
                _ => {
                    let code = name.strip_prefix('#')?;
                    let code = match code.strip_prefix(['x', 'X']) {
                        Some(hex) => u32::from_str_radix(hex, 16),
                        None => code.parse(),
                    };
                    char::from_u32(code.ok()?)?
                }
            };
            Some((character, end))
        });
        match entity {
            Some((character, end)) => {
                result.push(character);
                result.push_str(end);
            }
            None => {
                result.push('&');
                result.push_str(part);
            }
        }
    }
    result
}

#[cfg(test)]
pub mod fake {
    use std::io::{Cursor, Write};

    use zip::{ZipWriter, result::ZipError, write::SimpleFileOptions};

    const CONTAINER: &str = r#"<?xml version="1.0"?><container><rootfiles>
        <rootfile media-type="application/oebps-package+xml" full-path="OEBPS/content.opf"/></rootfiles></container>"#;

    /// `package` : le contenu de `content.opf`.
    pub fn epub(package: &str, pages: &[(&str, &str)]) -> Result<Vec<u8>, ZipError> {
        let mut zip = ZipWriter::new(Cursor::new(Vec::new()));
        let files = [
            ("META-INF/container.xml", CONTAINER),
            ("OEBPS/content.opf", package),
        ];
        for (name, content) in files.iter().chain(pages) {
            zip.start_file(*name, SimpleFileOptions::default())?;
            zip.write_all(content.as_bytes())?;
        }
        Ok(zip.finish()?.into_inner())
    }

    /// Un livre d'une seule page.
    pub fn simple(text: &str) -> Result<Vec<u8>, ZipError> {
        epub(
            r#"<manifest><item id="a" href="a.xhtml"/></manifest><spine><itemref idref="a"/></spine>"#,
            &[("OEBPS/a.xhtml", &format!("<body><p>{text}</p></body>"))],
        )
    }
}

#[cfg(test)]
mod tests {
    use super::{fake::epub, *};

    type TestResult = Result<(), Box<dyn std::error::Error>>;

    #[test]
    fn les_pages_sont_lues_dans_l_ordre_du_livre() -> TestResult {
        let package = r#"<opf:package><opf:manifest>
            <opf:item href="texte/deux.xhtml" id="b" media-type="application/xhtml+xml"/>
            <opf:item id='a' href='texte/premi%C3%A8re%20page.xhtml'/>
            <opf:item id="image" href="image.jpg"/>
            </opf:manifest><opf:spine toc="ncx"><opf:itemref idref="a"/><opf:itemref idref="b"/></opf:spine></opf:package>"#;
        let book = epub(
            package,
            &[
                (
                    "OEBPS/texte/deux.xhtml",
                    "<body><h1>Chapitre 2</h1><p>Fin.</p></body>",
                ),
                (
                    "OEBPS/texte/première page.xhtml",
                    "<html><head><title>Non</title><style>p { x }</style></head><body><!-- <p>Non</p> -->
                     <h1>Chapitre 1</h1><p>L&#8217;été, le <i>c&#x153;ur</i>\nlourd &amp; l&eacute;ger.<br/>Suite&nbsp;!</p></body></html>",
                ),
            ],
        )?;
        assert_eq!(
            text(&book).as_deref(),
            Some("Chapitre 1\nL’été, le cœur lourd & l&eacute;ger.\nSuite !\nChapitre 2\nFin.")
        );
        Ok(())
    }

    #[test]
    fn un_fichier_illisible_ne_donne_rien() -> TestResult {
        assert_eq!(text(b"%PDF-1.7"), None);
        // Une page annoncée mais absente : le texte serait incomplet.
        let package = r#"<item id="a" href="a.xhtml"/><itemref idref="a"/>"#;
        assert_eq!(text(&epub(package, &[])?), None);
        Ok(())
    }

    #[test]
    fn une_archive_demesuree_est_refusee() -> TestResult {
        let package = r#"<item id="a" href="a.xhtml"/><itemref idref="a"/>"#;
        let bomb = epub(package, &[("OEBPS/a.xhtml", &"a".repeat(MAX_BYTES + 1))])?;
        assert!(bomb.len() < 100_000);
        assert_eq!(text(&bomb), None);
        Ok(())
    }
}
