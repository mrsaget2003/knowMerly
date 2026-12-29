# Merly

> « Mieux comprendre, se sentir écouté. »

Une confidente IA sur WhatsApp, avec une bibliothèque Google Drive. Pilote privé, écrit en Rust avec Gemini.

Le projet démarre : l'API expose seulement `GET /health` et le site contient seulement la page d'accueil. La suite est décrite dans le [plan](docs/docs/BUILD_PLAN.md).

## Stack

| Partie | Technologies | Dossier |
|---|---|---|
| API | Rust, axum, tokio, sqlx | `src/` |
| Base de données | PostgreSQL (Supabase) | `migrations/` |
| Site et tableau de bord | Next.js, TypeScript | `web/` |
| WhatsApp | WAHA | prévu |
| IA | Gemini | prévu |

## Démarrer

Il faut Rust stable ([guide d'installation](docs/docs/INSTALL_RUST.md)), Node.js 20.9 ou plus et une base PostgreSQL.

### API

Les variables sont listées dans [`.env.example`](.env.example). À ce stade, seule `DATABASE_URL` est obligatoire ; le serveur la lit dans l'environnement.

```sh
export DATABASE_URL="postgres://..."      # PowerShell : $env:DATABASE_URL = "postgres://..."
cargo run
curl http://localhost:8080/health         # 200 si la base répond, sinon 503
```

Pour créer les tables : `cargo install sqlx-cli`, puis `sqlx migrate run`.

### Site

```sh
cd web
npm install
npm run dev
```

Ouvrir http://localhost:3000. L'adresse publique et le numéro WhatsApp se règlent dans `web/.env.local`, à partir de [`web/.env.example`](web/.env.example). Sans numéro, « Commencer sur WhatsApp » mène à la section qui explique le pilote privé.

Le site pilote est prévu sur Netlify (`knowmerly.netlify.app`), réglé par [`netlify.toml`](netlify.toml).

### Skills Claude Code

Le dépôt contient les skills `knowmerly-*` et 26 skills tiers dont le dépôt d'origine n'est pas connu ou n'existe plus sous cette forme. Ils restent la propriété de leurs auteurs. Au démarrage, Claude Code installe les autres en local depuis leurs dépôts d'origine, listés dans [`.claude/skills-sources.json`](.claude/skills-sources.json) et figés sur un commit. La première fois, comptez environ 200 Mo et quelques minutes. Les skills déjà présents ne sont jamais remplacés.

```sh
node .claude/hooks/install-skills.mjs     # installer ou reprendre à la main
export MERLY_SKIP_SKILLS=1                # ne rien installer
```

## Documentation

- [Produit](docs/docs/PRD.md), [architecture](docs/docs/TRD.md), [parcours](docs/docs/APPFLOW.md)
- [Installation complète](docs/docs/SETUP.md)
- [Tableau de bord](docs/docs/DASHBOARD.md), [design](docs/docs/design.md)

## Contribuer

Les bénévoles sont les bienvenus. **Contactez-moi d'abord** : [mrsaget2003.dev@gmail.com](mailto:mrsaget2003.dev@gmail.com), ou via [mon portfolio](https://mrsaget2003.netlify.app). Lire ensuite [CONTRIBUTING.md](CONTRIBUTING.md) et le [code de conduite](CODE_OF_CONDUCT.md).

Faille de sécurité : [SECURITY.md](SECURITY.md), jamais d'issue publique.

## Licence

Code consultable, tous droits réservés : voir [LICENSE](LICENSE). Éléments de tiers : [CREDITS.md](CREDITS.md).

Merly est une IA. Elle ne remplace ni un professionnel de santé, ni un service d'urgence.
