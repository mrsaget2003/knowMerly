//! Les fichiers de `data/` sont modifiés à la main : ces tests attrapent les erreurs.

use std::collections::BTreeSet;

use serde_json::Value;

type TestResult = Result<(), Box<dyn std::error::Error>>;

#[test]
fn les_sites_autorises_sont_des_domaines_uniques() -> TestResult {
    let data: Value = serde_json::from_str(include_str!("../data/site/web.json"))?;
    let sites = data["sites"].as_array().ok_or("sites manquant")?;
    let mut domains = BTreeSet::new();
    for site in sites {
        let domain = site["domaine"].as_str().ok_or("domaine manquant")?;
        let is_domain = domain.contains('.')
            && domain
                .chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || ".-".contains(c));
        assert!(
            is_domain,
            "{domain} : écrire le domaine seul, sans https:// ni /"
        );
        assert!(domains.insert(domain), "{domain} est en double");
        for field in ["proposer", "visiter", "telecharger"] {
            assert!(site[field].is_boolean(), "{domain} : {field} manquant");
        }
        for field in ["nom", "conditions", "source"] {
            assert!(site[field].is_string(), "{domain} : {field} manquant");
        }
    }
    assert!(!domains.is_empty());
    Ok(())
}

#[test]
fn le_site_et_whatsapp_donnent_les_memes_numeros_verifies() -> TestResult {
    let verified = |json: &str| -> Result<BTreeSet<String>, serde_json::Error> {
        let data: Value = serde_json::from_str(json)?;
        let numbers = data["numeros"].as_array().into_iter().flatten();
        Ok(numbers
            .filter(|n| n["verifie"].is_string())
            .map(|n| n["tel"].to_string())
            .collect())
    };
    let whatsapp = verified(include_str!("../data/aide/aide.json"))?;
    assert!(!whatsapp.is_empty());
    assert_eq!(
        whatsapp,
        verified(include_str!("../web/data/aide/help.json"))?
    );
    Ok(())
}
