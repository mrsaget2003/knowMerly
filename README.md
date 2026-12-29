# Merly

> « Mieux comprendre, se sentir écouté. »

Une confidente IA sur WhatsApp, avec une bibliothèque Google Drive. Pilote privé, écrit en Rust avec Gemini.

Le projet démarre : l'API expose seulement `GET /health` et le site est une page d'accueil provisoire. La suite est décrite dans le [plan](docs/docs/BUILD_PLAN.md).

## Stack

| Partie | Technologies | Dossier |
|---|---|---|
| API | Rust, axum, tokio, sqlx | `src/` |
| Base de données | PostgreSQL (Supabase) | `migrations/` |
| Site et tableau de bord | Next.js, TypeScript | `web/` |
| WhatsApp | WAHA | prévu |
| IA | Gemini | prévu |

## Démarrer

Il faut [Rust stable](https://rustup.rs), Node.js 20.9 ou plus et une base PostgreSQL. Sous Windows, Rust demande aussi les « Build Tools for Visual Studio » (C++).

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

Ouvrir http://localhost:3000.

## Documentation

- [Produit](docs/docs/PRD.md), [architecture](docs/docs/TRD.md), [parcours](docs/docs/APPFLOW.md)
- [Installation complète](docs/docs/SETUP.md)
- [Tableau de bord](docs/docs/DASHBOARD.md), [design](docs/docs/design.md)

## Contribuer

Les bénévoles sont les bienvenus. **Contactez-moi d'abord** : [mrsaget2003.dev@gmail.com](mailto:mrsaget2003.dev@gmail.com), ou via [mon portfolio](https://mrsaget2003.netlify.app). Lire ensuite [CONTRIBUTING.md](CONTRIBUTING.md) et le [code de conduite](CODE_OF_CONDUCT.md).

Faille de sécurité : [SECURITY.md](SECURITY.md), jamais d'issue publique.

## Licence

Code consultable, tous droits réservés : voir [LICENSE](LICENSE). Éléments de tiers : [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Merly est une IA. Elle ne remplace ni un professionnel de santé, ni un service d'urgence.
