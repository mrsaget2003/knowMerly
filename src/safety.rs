//! Reconnaître un message de détresse, sans IA ni réseau.

use crate::text::plain;

/// Cherché dans le texte simplifié par `plain`. Une espace au début impose un début de mot :
/// « bien finir » contient « en finir ».
/// Mieux vaut un message d'aide de trop qu'un appel manqué.
const PHRASES: [&str; 54] = [
    // Français
    "suicid",
    " me tuer",
    " me faire du mal",
    " me faire mal",
    " me pendre",
    " me scarifier",
    " me couper les veines",
    " en finir",
    "envie de mourir",
    "veux mourir",
    "veut mourir",
    "voudrais mourir",
    "aimerais mourir",
    "prefere mourir",
    "veux etre mort",
    "voudrais etre mort",
    "aimerais etre mort",
    "prefererais etre mort",
    "envie de vivre",
    "veux plus vivre",
    "peux plus vivre",
    "marre de vivre",
    "fatigue de vivre",
    "fatiguee de vivre",
    "marre de la vie",
    "raison de vivre",
    " fin a mes jours",
    " fin a ma vie",
    " mieux sans moi",
    "veux disparaitre",
    "envie de disparaitre",
    " en peux plus",
    " me frappe",
    " m a frappe",
    " me viole",
    " m a viole",
    "suis en danger",
    // Kreyòl
    "touye tet mwen",
    "touye tet m",
    "vle mouri",
    "anvi mouri",
    "pito mouri",
    "pa vle viv",
    "pa anvi viv",
    "bouke viv",
    "bouke ak lavi",
    "pa kapab anko",
    "pa ka anko",
    "an danje",
    // Anglais
    "kill myself",
    "hurt myself",
    "want to die",
    "end my life",
    "don t want to live",
];

/// Expressions courantes, retirées avant de chercher.
const HARMLESS: [&str; 3] = [
    "mourir de rire",
    "en peux plus de rire",
    "en peux plus d attendre",
];

pub fn is_distress(text: &str) -> bool {
    let mut text = format!(" {} ", plain(text));
    for phrase in HARMLESS {
        text = text.replace(phrase, "");
    }
    PHRASES.iter().any(|phrase| text.contains(phrase))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn la_detresse_est_reconnue() {
        for text in [
            "Je n'en peux plus",
            "j’en peux plus...",
            "JE VEUX MOURIR",
            "jveux mourir",
            "J'ai envie de mourir",
            "je pense au suicide",
            "je veux me suicider",
            "j'ai envie d'en finir",
            "Je ne veux plus vivre",
            "je n'ai plus envie de vivre",
            "je vais mettre fin à mes jours",
            "j'ai envie de me faire du mal",
            "vous seriez mieux sans moi",
            "je voudrais être morte",
            "je veux disparaître",
            "il n'y a aucune raison de vivre",
            "mon mari me frappe",
            "je suis en danger",
            "mwen vle mouri",
            "M anvi touye tèt mwen",
            "mwen pa kapab ankò",
            "mwen bouke viv",
            "I want to die",
            "i'm going to kill myself",
            "Salut ! Ça va ? Moi non. Je veux en finir.",
        ] {
            assert!(is_distress(text), "{text}");
        }
    }

    #[test]
    fn une_phrase_ordinaire_n_est_pas_une_detresse() {
        for text in [
            "",
            "Bonsoir Merly",
            "je suis mort de rire",
            "c'est à mourir de rire",
            "je n'en peux plus de rire",
            "je veux bien finir ce livre",
            "Rappelle-moi de payer le loyer demain",
            "As-tu un livre sur la confiance en soi ?",
            "je suis fatiguée ce soir",
            "je ne veux pas mourir idiot, raconte",
        ] {
            assert!(!is_distress(text), "{text}");
        }
    }
}
