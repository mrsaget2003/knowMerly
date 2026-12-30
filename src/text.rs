//! Comparer des textes écrits vite, avec ou sans accents.

/// Minuscules, sans accents ni ponctuation, un seul espace entre les mots.
pub fn plain(text: &str) -> String {
    let mut letters = String::with_capacity(text.len());
    for c in text.chars().flat_map(char::to_lowercase) {
        match c {
            'à' | 'á' | 'â' | 'ä' | 'ã' => letters.push('a'),
            'ç' => letters.push('c'),
            'è' | 'é' | 'ê' | 'ë' => letters.push('e'),
            'ì' | 'í' | 'î' | 'ï' => letters.push('i'),
            'ñ' => letters.push('n'),
            'ò' | 'ó' | 'ô' | 'ö' | 'õ' => letters.push('o'),
            'ù' | 'ú' | 'û' | 'ü' => letters.push('u'),
            'œ' => letters.push_str("oe"),
            'æ' => letters.push_str("ae"),
            // Accent écrit à part, comme sur certains téléphones.
            '\u{300}'..='\u{36f}' => {}
            c if c.is_alphanumeric() => letters.push(c),
            _ => letters.push(' '),
        }
    }
    letters.split_whitespace().collect::<Vec<_>>().join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retire_accents_ponctuation_et_espaces() {
        assert_eq!(
            plain("  J’en AI   assez… vraiment ! "),
            "j en ai assez vraiment"
        );
        assert_eq!(
            plain("Çà, où êtes-vous ? Ankò, cœur"),
            "ca ou etes vous anko coeur"
        );
        // « é » écrit en deux caractères, comme sur certains téléphones.
        assert_eq!(plain("e\u{301}te\u{301}"), "ete");
        assert_eq!(plain("?!"), "");
    }
}
