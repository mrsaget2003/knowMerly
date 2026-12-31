<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="_README/assets/logo-blanc.svg">
  <img src="_README/assets/logo-bleu.svg" alt="Merly" width="280">
</picture>

### Mieux comprendre, se sentir écouté.

Merly est une confidente IA sur WhatsApp, avec une bibliothèque de livres.<br>
Vous écrivez, elle vous écoute.

<br>

[![Contribuer](https://img.shields.io/badge/Contribuer-écrivez--moi-2B5970?style=for-the-badge)](mailto:mrsaget2003.dev@gmail.com?subject=Merly)
[![Portfolio](https://img.shields.io/badge/Portfolio-mrsaget2003-7CC4E8?style=for-the-badge)](https://mrsaget2003.netlify.app)
[![Documentation](https://img.shields.io/badge/Lire-la_documentation-10232E?style=for-the-badge)](web/data/legal/md/documentation.md)

</div>

<br>

<p align="center">
  <img src="_README/assets/couverture.jpg" alt="Le site de Merly sur un téléphone" width="900">
</p>

> **Où en est le projet ?** Le site est construit. Le serveur sait recevoir un message WhatsApp, demander l'accord, donner de l'aide en cas de détresse, répondre avec Gemini, envoyer ou résumer un livre et en télécharger un sur Wikisource, mais il n'est pas encore en ligne. La v1 est un pilote privé pour deux adultes. Le [plan](docs/docs/BUILD_PLAN.md) décrit la suite.

---

## Ce qu'elle fera dans la v1

<table>
  <tr>
    <td width="33%" valign="top">
      <b>Écouter</b><br>
      Vous écrivez comme cela vient. Elle reformule, pose une question à la fois et ne vous retient jamais.
    </td>
    <td width="33%" valign="top">
      <b>Retrouver</b><br>
      Un livre de la bibliothèque privée : le chercher, le recevoir, en lire un résumé.
    </td>
    <td width="33%" valign="top">
      <b>Rappeler</b><br>
      Ce que vous lui confiez : tâches et rappels, à l'heure d'Haïti.
    </td>
  </tr>
</table>

Merly est une IA. Elle ne remplace ni vos proches, ni un professionnel de santé, ni un service d'urgence. En cas de détresse, elle devient sérieuse et donne le numéro gratuit de l'[Association haïtienne de psychologie](https://ahpsy.org.ht/) : +509 29 19 9000.

---

## Les écrans

<p align="center">
  <img src="_README/assets/mobile.jpg" alt="Accueil, conversation d'exemple, menu et demande d'accès sur téléphone" width="900">
</p>

<p align="center"><sub>Accueil · Conversation d'exemple · Menu · Demande d'accès</sub></p>

<p align="center">
  <img src="_README/assets/ordinateur-conversation.jpg" alt="Le téléphone posé devant une fenêtre ronde, avec la conversation d'exemple" width="900">
</p>

<p align="center"><sub>En défilant, on sort de l'écran du téléphone et on découvre la pièce</sub></p>

<table>
  <tr>
    <td width="50%"><img src="_README/assets/ordinateur-menu.jpg" alt="Le menu, en thème sombre"></td>
    <td width="50%"><img src="_README/assets/ordinateur-nuit.jpg" alt="Le bas de page, avec « Écrivez-nous »"></td>
  </tr>
</table>

---

## Le tableau de bord du site

Les demandes d'accès et l'usage du site, pour le créateur seulement. Les visiteurs ne sont pas identifiés : ce sont des compteurs.

<p align="center">
  <img src="_README/assets/tableau-de-bord.jpg" alt="Le tableau de bord, avec des données inventées" width="820">
</p>

<p align="center"><sub>Données inventées pour l'image</sub></p>

---

## La marque

« Le creux » : une petite lumière, tenue au creux d'une main. Règles et fichiers : [design](docs/docs/design.md), [branding/](branding/).

<p align="center">
  <img src="_README/assets/marque.jpg" alt="Logo, symbole, couleurs, typographie et photo WhatsApp de Merly" width="860">
</p>

---

## Feuille de route

- ✅ Identité, site, demande d'accès et tableau de bord du site
- ✅ Base du serveur en Rust
- ✅ Tableau de bord de l'application, sur `/admin`
- 🔜 v1 sur WhatsApp : conversation et bibliothèque, puis mémoire et rappels
- 🔜 Domaine `knowmerly.com`
- 🔜 Application mobile avec Expo, après la v1

---

## Contribuer

Les bénévoles sont les bienvenus. **Contactez-moi d'abord** : [mrsaget2003.dev@gmail.com](mailto:mrsaget2003.dev@gmail.com?subject=Merly), ou via [mon portfolio](https://mrsaget2003.netlify.app). Lisez ensuite [CONTRIBUTING.md](CONTRIBUTING.md) et le [code de conduite](CODE_OF_CONDUCT.md).

Faille de sécurité : [SECURITY.md](SECURITY.md), jamais d'issue publique.

---

<details>
<summary><b>Pour les développeurs</b></summary>

<br>

| Partie | Technologies | Dossier |
| --- | --- | --- |
| API | Rust, axum, tokio, sqlx | `src/` |
| Base de données | PostgreSQL (Supabase) | `migrations/` |
| Site | Next.js 16, React 19, TypeScript, GSAP | [`web/`](web/README.md) |
| Demandes d'accès et mesures du site | Google Apps Script | [`backend/appscript/`](backend/appscript/) |
| WhatsApp | WAHA | prévu |
| IA | Gemini | sur le site et dans `src/llm.rs` |

### Site

Il faut Node.js 20.9 ou plus.

```sh
git clone https://github.com/mrsaget2003/knowMerly.git
cd knowMerly/web
npm install
npm run dev                               # http://localhost:3000
```

Le site pilote est prévu sur Netlify (`knowmerly.netlify.app`), réglé par [`netlify.toml`](netlify.toml).

### API

Il faut Rust stable ([guide d'installation](docs/docs/INSTALL_RUST.md)) et une base PostgreSQL. Les variables sont dans [`.env.example`](.env.example) ; à ce stade, `DATABASE_URL`, `WAHA_BASE_URL`, `WAHA_API_KEY`, `WAHA_WEBHOOK_HMAC_KEY`, `GEMINI_API_KEY` et `GEMINI_MODEL` sont obligatoires.

```sh
export DATABASE_URL="postgres://..."      # PowerShell : $env:DATABASE_URL = "postgres://..."
export WAHA_BASE_URL="http://localhost:3000" WAHA_API_KEY="..." WAHA_WEBHOOK_HMAC_KEY="..."
export GEMINI_API_KEY="..." GEMINI_MODEL="gemini-helium"
cargo run
curl http://localhost:8080/health         # 200 si la base répond, sinon 503
```

Les tables se créent toutes seules au démarrage du serveur.

### Documents

[Produit](docs/docs/PRD.md) · [architecture](docs/docs/TRD.md) · [parcours](docs/docs/APPFLOW.md) · [installation complète](docs/docs/SETUP.md) · [tableau de bord de l'application](docs/docs/DASHBOARD.md) · [design](docs/docs/design.md)

### Skills Claude Code

Le dépôt contient les skills `knowmerly-*` et 26 skills tiers dont le dépôt d'origine n'est pas connu ou n'existe plus sous cette forme. Ils restent la propriété de leurs auteurs. Au démarrage, Claude Code installe les autres en local depuis leurs dépôts d'origine, listés dans [`.claude/skills-sources.json`](.claude/skills-sources.json) et figés sur un commit. La première fois, comptez environ 200 Mo et quelques minutes. Les skills déjà présents ne sont jamais remplacés.

```sh
node .claude/hooks/install-skills.mjs     # installer ou reprendre à la main
export MERLY_SKIP_SKILLS=1                # ne rien installer
```

</details>

---

Code consultable, tous droits réservés : [LICENSE](LICENSE). Éléments de tiers : [CREDITS.md](CREDITS.md).
