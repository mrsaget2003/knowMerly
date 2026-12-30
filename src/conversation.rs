//! Ce que Merly répond : consentement, commandes, puis conversation.

use sqlx::PgPool;

use crate::{aide::Aide, db, text::plain};

const MAX_CONTACTS: usize = 3;
const MAX_NAME: usize = 40;

const WELCOME: &str = "Bonjour, je suis Merly, une IA. Avant de commencer, voici ce que vous devez savoir :

• Je ne remplace ni un psychologue, ni un médecin, ni un service d'urgence.
• J'utilise Gemini, de Google, en version gratuite : des personnes chez Google peuvent lire nos échanges.
• Mon créateur a techniquement accès à la base de données.
• /effacer supprime votre historique quand vous le voulez.

Répondez OUI si vous êtes d'accord. Les numéros d'aide restent disponibles avec /aide.";
const AGREED: &str = "Merci. Je vous écoute.

Vous pouvez aussi me confier un proche de confiance, avec /proche. Tout le reste est dans /aide.";
const DECLINED: &str =
    "D'accord, je respecte votre choix. Si vous changez d'avis, répondez simplement OUI.";
const TEXT_ONLY: &str = "Pour l'instant, je ne lis que les messages écrits.";
const ERASED: &str = "C'est effacé : notre historique, vos souvenirs, vos tâches et vos rappels.

Votre accord et vos proches de confiance restent. Pour retirer un proche : /proche retirer, puis son nom.";
const UNKNOWN: &str = "Je ne connais pas cette commande. Écrivez /aide pour voir la liste.";
const CONTACT_HELP: &str = "Pour ajouter un proche de confiance, écrivez par exemple :
/proche Marie +509 XXXX XXXX

Pour le retirer :
/proche retirer Marie

Si vous traversez un moment difficile, je vous donnerai son lien WhatsApp. Je ne lui écrirai jamais moi-même.";

pub struct Reply {
    pub text: String,
    /// Ce message informe la personne : son « oui » ne compte qu'après l'avoir reçu.
    pub informs: bool,
}

/// `text` est absent pour un audio ou une image.
pub async fn reply(
    pool: &PgPool,
    aide: &Aide,
    chat_id: &str,
    text: Option<&str>,
) -> Result<Reply, sqlx::Error> {
    let command = text.and_then(command);
    // Ces deux commandes répondent même sans accord.
    match &command {
        Some((name, _)) if name == "aide" => return Ok(say(help(aide))),
        Some((name, _)) if name == "effacer" => {
            db::erase_history(pool, chat_id).await?;
            return Ok(say(ERASED));
        }
        _ => {}
    }

    let consent = db::has_consented(pool, chat_id).await?;
    if consent != Some(true) {
        let answer = text.map(plain).unwrap_or_default();
        return match (consent, answer.as_str()) {
            (Some(_), "oui" | "wi" | "oui merci" | "oui d accord") => {
                db::give_consent(pool, chat_id).await?;
                Ok(say(AGREED))
            }
            (Some(_), "non" | "non merci") => Ok(say(DECLINED)),
            _ => Ok(Reply {
                text: WELCOME.into(),
                informs: true,
            }),
        };
    }

    match (command, text) {
        (Some((name, rest)), _) if name == "proche" || name == "proches" => {
            contact_command(pool, chat_id, rest).await.map(say)
        }
        (Some(_), _) => Ok(say(UNKNOWN)),
        // Un simple écho, en attendant la personnalité de Merly.
        (None, Some(text)) => Ok(say(text)),
        (None, None) => Ok(say(TEXT_ONLY)),
    }
}

fn say(text: impl Into<String>) -> Reply {
    Reply {
        text: text.into(),
        informs: false,
    }
}

/// « /Proche Marie » donne `("proche", "Marie")`.
fn command(text: &str) -> Option<(String, &str)> {
    let text = text.trim().strip_prefix('/')?;
    let (name, rest) = text.split_once(char::is_whitespace).unwrap_or((text, ""));
    Some((plain(name), rest.trim()))
}

fn help(aide: &Aide) -> String {
    format!(
        "Voici ce que vous pouvez m'écrire :

/proche : vos proches de confiance
/effacer : supprimer votre historique
/aide : revoir ce message

Besoin de parler à quelqu'un ?
{}",
        aide.numbers()
    )
}

async fn contact_command(pool: &PgPool, chat_id: &str, rest: &str) -> Result<String, sqlx::Error> {
    let contacts = db::contacts(pool, chat_id).await?;
    if rest.is_empty() {
        if contacts.is_empty() {
            return Ok(CONTACT_HELP.into());
        }
        let lines: Vec<String> = contacts.iter().map(ToString::to_string).collect();
        return Ok(format!(
            "Vos proches de confiance :\n{}\n\n{CONTACT_HELP}",
            lines.join("\n")
        ));
    }

    if let Some(("retirer", name)) = rest.split_once(char::is_whitespace) {
        let name = name.trim();
        return match contacts.iter().find(|c| plain(&c.name) == plain(name)) {
            Some(contact) => {
                db::remove_contact(pool, contact.id).await?;
                Ok(format!(
                    "C'est fait, {} n'est plus dans vos proches.",
                    contact.name
                ))
            }
            None => Ok(format!(
                "Je n'ai pas de proche nommé {name}. Écrivez /proche pour voir la liste."
            )),
        };
    }

    let Some((name, phone)) = parse_contact(rest) else {
        return Ok(CONTACT_HELP.replacen(
            "Pour ajouter",
            "Je n'ai pas compris le nom ou le numéro. Pour ajouter",
            1,
        ));
    };
    if contacts.len() >= MAX_CONTACTS && contacts.iter().all(|c| c.phone != phone) {
        return Ok(format!(
            "Vous avez déjà {MAX_CONTACTS} proches. Retirez-en un d'abord : /proche retirer, puis son nom."
        ));
    }
    db::save_contact(pool, chat_id, &name, &phone).await?;
    Ok(format!(
        "C'est noté : {name}.
Touchez ce lien pour vérifier qu'il ouvre la bonne conversation : https://wa.me/{phone}

Si vous traversez un moment difficile, je vous le redonnerai. Je n'écrirai jamais moi-même à {name}. Pensez à lui demander son accord."
    ))
}

/// « Marie +509 3456 7890 » : le nom, puis le numéro.
fn parse_contact(text: &str) -> Option<(String, String)> {
    let start = text.find(|c: char| c == '+' || c.is_ascii_digit())?;
    let (name, phone) = text.split_at(start);
    let name = name.trim_matches(|c: char| c.is_whitespace() || ":,-".contains(c));
    if name.is_empty() || name.chars().count() > MAX_NAME || name.contains('\n') {
        return None;
    }
    Some((name.into(), parse_phone(phone)?))
}

/// Les chiffres avec l'indicatif. Même règle que `web/app/_landing/numero.ts`.
fn parse_phone(text: &str) -> Option<String> {
    let known = |c: char| c.is_ascii_digit() || c.is_whitespace() || "+().-".contains(c);
    if !text.chars().all(known) {
        return None;
    }
    let raw: String = text
        .chars()
        .filter(|c| *c == '+' || c.is_ascii_digit())
        .collect();
    let digits = match (raw.strip_prefix('+').or(raw.strip_prefix("00")), raw.len()) {
        (Some(digits), _) => digits.to_string(),
        // En Haïti, un numéro s'écrit souvent avec ses 8 chiffres seulement.
        (None, 8) => format!("509{raw}"),
        (None, 11) if raw.starts_with("509") => raw,
        _ => return None,
    };
    let valid = (8..=15).contains(&digits.len())
        && !digits.starts_with('0')
        && digits.chars().all(|c| c.is_ascii_digit());
    valid.then_some(digits)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::Contact;

    const CHAT: &str = "111@lid";
    const OTHER: &str = "222@lid";

    type TestResult = Result<(), Box<dyn std::error::Error>>;

    /// Une conversation, avec ce que fait le serveur après chaque envoi.
    struct Chat(PgPool, Aide, &'static str);

    impl Chat {
        async fn say(&self, text: &str) -> Result<String, Box<dyn std::error::Error>> {
            let reply = reply(&self.0, &self.1, self.2, Some(text)).await?;
            if reply.informs {
                db::mark_informed(&self.0, self.2).await?;
            }
            Ok(reply.text)
        }

        async fn agreed(
            pool: &PgPool,
            id: &'static str,
        ) -> Result<Self, Box<dyn std::error::Error>> {
            let chat = Self(pool.clone(), Aide::load()?, id);
            chat.say("Bonsoir").await?;
            chat.say("oui").await?;
            Ok(chat)
        }
    }

    #[test]
    fn un_proche_est_un_nom_puis_un_numero() {
        let expected = Some(("Marie".to_string(), "50934567890".to_string()));
        for text in [
            "Marie 34567890",
            "Marie : +509 3456-7890",
            "Marie 00509 3456 7890",
            "  Marie   509 34 56 78 90 ",
        ] {
            assert_eq!(parse_contact(text), expected, "{text}");
        }
        assert_eq!(
            parse_contact("Tante Rose +33 (6) 12.34.56.78"),
            Some(("Tante Rose".into(), "33612345678".into()))
        );
    }

    #[test]
    fn un_proche_illisible_est_refuse() {
        let long_name = format!("{} 34567890", "a".repeat(41));
        for text in [
            "",
            "Marie",
            "34567890",
            "Marie 0612345678",
            "Marie 514 555 0199",
            "Marie +12",
            "Marie +509+34567890",
            "Marie 34567890 ou 34567891",
            "Marie 34567890 merci",
            &long_name,
        ] {
            assert_eq!(parse_contact(text), None, "{text}");
        }
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn rien_avant_un_oui_eclaire(pool: PgPool) -> TestResult {
        let chat = Chat(pool.clone(), Aide::load()?, CHAT);
        // Un « oui » envoyé avant d'avoir été informé ne compte pas.
        let welcome = chat.say("oui").await?;
        for notice in ["une IA", "Google", "base de données", "/effacer", "OUI"] {
            assert!(welcome.contains(notice), "{notice}");
        }
        assert_eq!(chat.say("raconte une blague").await?, welcome);
        assert_eq!(chat.say("oui mais pourquoi ?").await?, welcome);
        assert_eq!(chat.say("/proche Marie 34567890").await?, welcome);
        assert_ne!(chat.say("non").await?, welcome);
        assert_eq!(db::has_consented(&pool, CHAT).await?, Some(false));

        assert_ne!(chat.say(" Oui ! ").await?, welcome);
        assert_eq!(db::has_consented(&pool, CHAT).await?, Some(true));
        assert_eq!(chat.say("bonsoir").await?, "bonsoir");
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn l_aide_repond_meme_sans_accord(pool: PgPool) -> TestResult {
        let chat = Chat(pool, Aide::load()?, CHAT);
        for text in ["/aide", " /AIDE ", "/aide svp"] {
            let help = chat.say(text).await?;
            for part in ["+509 29 19 9000", "/proche", "/effacer"] {
                assert!(help.contains(part), "{text} : {part}");
            }
        }
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn une_commande_inconnue_renvoie_a_l_aide(pool: PgPool) -> TestResult {
        let chat = Chat::agreed(&pool, CHAT).await?;
        assert!(chat.say("/danser").await?.contains("/aide"));
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn effacer_ne_touche_que_l_historique_de_la_personne(pool: PgPool) -> TestResult {
        let chat = Chat::agreed(&pool, CHAT).await?;
        Chat::agreed(&pool, OTHER).await?;
        chat.say("/proche Marie 34567890").await?;
        for id in [CHAT, OTHER] {
            for insert in [
                "insert into messages (chat_id, role, content) values ($1, 'user', 'x')",
                "insert into memories (chat_id, fact) values ($1, 'x')",
                "insert into tasks (chat_id, title) values ($1, 'x')",
                "insert into reminders (chat_id, body, due_at) values ($1, 'x', now())",
            ] {
                sqlx::query(insert).bind(id).execute(&pool).await?;
            }
        }

        assert!(chat.say("/effacer").await?.contains("effacé"));

        let left: Vec<String> = sqlx::query_scalar(
            "select chat_id from messages union all select chat_id from memories
             union all select chat_id from tasks union all select chat_id from reminders",
        )
        .fetch_all(&pool)
        .await?;
        assert_eq!(left, [OTHER; 4]);
        // L'accord et les proches restent : le message le dit.
        assert_eq!(db::has_consented(&pool, CHAT).await?, Some(true));
        assert_eq!(db::contacts(&pool, CHAT).await?.len(), 1);
        Ok(())
    }

    #[sqlx::test]
    #[ignore = "demande une base PostgreSQL"]
    async fn les_proches_s_ajoutent_se_lisent_et_se_retirent(pool: PgPool) -> TestResult {
        let chat = Chat::agreed(&pool, CHAT).await?;
        let other = Chat::agreed(&pool, OTHER).await?;
        let link = "https://wa.me/50934567890";

        assert!(
            chat.say("/proche Marie")
                .await?
                .contains("/proche Marie +509")
        );
        assert!(chat.say("/proche Marie 34567890").await?.contains(link));
        // Le même numéro change seulement de nom.
        chat.say("/proche Tante Élise 34567890").await?;
        let list = chat.say("/proche").await?;
        assert!(
            list.contains("Tante Élise") && list.contains(link),
            "{list}"
        );
        assert!(!list.contains("Marie :"), "{list}");
        assert!(!other.say("/proche").await?.contains(link));

        for phone in ["34567891", "34567892", "34567893"] {
            chat.say(&format!("/proche Ami {phone}")).await?;
        }
        assert_eq!(db::contacts(&pool, CHAT).await?.len(), MAX_CONTACTS);

        chat.say("/proche retirer tante elise").await?;
        let names: Vec<String> = db::contacts(&pool, CHAT)
            .await?
            .into_iter()
            .map(|contact: Contact| contact.name)
            .collect();
        assert_eq!(names, ["Ami", "Ami"]);
        assert!(chat.say("/proche retirer Paul").await?.contains("Paul"));
        Ok(())
    }
}
