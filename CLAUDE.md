# Merly : instructions pour Claude Code

Merly est une confidente et amie IA sur WhatsApp, avec une bibliothèque Google Drive. Pilote privé pour 2 personnes, jusqu'à 1 an.

Lire avant de coder : docs/PRD.md, docs/TRD.md, docs/APPFLOW.md, docs/API_CONFIG.md. La voix est dans docs/personality.md.

## Règles
- Rust stable, axum, tokio, sqlx, reqwest, serde, tracing.
- Une étape de docs/BUILD_PLAN.md à la fois ; `cargo fmt`, `cargo clippy -- -D warnings`, `cargo test` avant chaque commit.
- Vérifier la documentation actuelle de WAHA, Gemini et Drive avant d'écrire un appel : les noms de champs et de modèles changent.
- Aucun secret dans Git. Aucun contenu de message ni numéro complet dans les logs.
- Seuls les identifiants de ALLOWED_CHAT_IDS et les numéros ajoutés au tableau de bord parlent avec Merly. Un inconnu reçoit seulement le message d'accès (ACCESS_CONTACT), une fois par jour, plus les numéros d'aide en cas de détresse ; son message n'est ni lu par Gemini ni gardé. Jamais de groupes.
- Aucun envoi à l'initiative de Merly, sauf les rappels créés par la personne et le bonjour quotidien qu'elle a activé.
- Lire aussi docs/DASHBOARD.md pour le site (dossier web/, Next.js).
- Le modèle ne choisit jamais un chemin ou une URL : seulement un identifiant présent dans la table books.
- Livres : le dossier Drive configuré, en lecture seule, et les sites légaux de data/site/web.json, dans la limite de `visiter` et `telecharger`. Aucun autre site. Aucun téléchargement depuis des sites pirates.
- Demander avant d'ajouter une dépendance ou un service.
