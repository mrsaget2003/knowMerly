<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../_README/assets/logo-blanc.svg">
  <img src="../_README/assets/logo-bleu.svg" alt="Merly" width="220">
</picture>

### Le site

Next.js 16 · React 19 · TypeScript · CSS Modules · GSAP

</div>

<p align="center">
  <img src="../_README/assets/ordinateur-conversation.jpg" alt="La page d'accueil sur ordinateur" width="860">
</p>

La présentation du projet est dans le [README principal](../README.md).

## Démarrer

```sh
npm install
npm run dev        # http://localhost:3000
```

| Commande | Rôle |
| --- | --- |
| `npm run dev` | Développement |
| `npm run build`, puis `npm start` | Version de production |
| `npm run lint` | Vérifier le code |
| `npm test` | Vérifier les réponses aux questions, avec un faux Gemini, et les calculs du tableau de bord. Avec `TEST_DATABASE_URL` (un PostgreSQL de test, où une base jetable est créée puis supprimée), vérifie aussi ses requêtes et sa connexion |
| `npm run admin` | Créer le compte du tableau de bord, ou changer son mot de passe |
| `npm run assets` | Copier images et musique, préparer les icônes. Lancé tout seul avant `dev` et `build` |

## Réglages

Copier [`.env.example`](.env.example) vers `.env.local`. Tout est facultatif.

| Variable | Si elle est vide |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `https://knowmerly.netlify.app` |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | « Commencer sur WhatsApp » ouvre la demande d'accès |
| `GEMINI_API_KEY` | Une question posée sur le site prépare un e-mail. Avec une [clé](https://aistudio.google.com/apikey), une IA répond. La clé reste sur le serveur |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `NEXT_PUBLIC_APPSCRIPT_URL` | La demande d'accès prépare un e-mail, et rien n'est mesuré. Installation : en tête de `Code.gs`, dans [backend/appscript](../backend/appscript/) |

Le tableau de bord, sur `/admin`, demande ces quatre variables ensemble. Sans elles, le reste du site marche.

| Variable | Valeur |
| --- | --- |
| `DATABASE_URL` | La base du serveur Rust. Chez un hébergeur, l'adresse « Transaction pooler » de Supabase |
| `BETTER_AUTH_SECRET` | 32 caractères au hasard, au moins |
| `BETTER_AUTH_URL` | L'adresse du site, sans barre finale |
| `ADMIN_EMAILS` | Les adresses qui ont accès, séparées par des virgules |

Créer le compte et comprendre la pause : [DASHBOARD.md](../docs/docs/DASHBOARD.md).

## Mettre en ligne

Netlify suit la branche `main` et lit [`netlify.toml`](../netlify.toml) : dossier `web`, commande, version de Node et adaptateur Next.js. Rien à régler à la main pour la construction.

1. Installer [Apps Script](../backend/appscript/) et copier l'adresse « Site », qui finit par `/exec`.
2. Dans Netlify, **Project configuration, Environment variables** : ajouter `GEMINI_API_KEY` (cocher « Contains secret values ») et `NEXT_PUBLIC_APPSCRIPT_URL` (sans la cocher : elle est publique).
3. Laisser `NEXT_PUBLIC_WHATSAPP_NUMBER` vide tant que Merly ne répond pas sur WhatsApp.
4. **Deploys, Trigger deploy**. Les variables sont lues pendant la construction : après un changement, il faut toujours reconstruire.
5. Vérifier l'accueil, une question à Merly et une demande d'accès.

## Où trouver quoi

| Dossier | Contenu |
| --- | --- |
| `app/(site)/` | Les pages publiques |
| `app/admin/` | Le tableau de bord : écrans, accès, requêtes |
| `app/_landing/` | L'accueil, l'en-tête, le pied de page, la demande d'accès, le curseur et les sons |
| `app/api/questions/` | La conversation du site avec Gemini |
| `data/ai-web/instruction.json` | Ce que Merly sait et sa façon de parler dans cette conversation |
| `data/aide/help.json` | Les numéros d'aide, en Haïti. Un numéro s'affiche seulement s'il a une date de vérification |
| `app/_legal/` | La mise en page des textes |
| `data/legal/` | Documentation, nouveautés, politiques et crédits : un Markdown par page, titres et icônes dans `legal.json` |
| `scripts/` | Préparation des images, et rendus Blender |
| `../public/` | Les originaux : images par section, musique, icônes |

`web/public/` est rempli par le script : ne rien y ajouter à la main.

## Adapté à chaque écran

<p align="center">
  <img src="../_README/assets/mobile.jpg" alt="Accueil, conversation, menu et demande d'accès sur téléphone" width="860">
</p>

- **Tous les écrans** : la scène au défilement et les animations. Le menu permet de les arrêter.
- **Téléphone et tablette** : une version plus légère, sans écran de chargement ni curseur, avec des images plus petites.
- **Mouvement réduit** demandé par l'appareil, ou téléphone couché : aucune animation, le même contenu.
- Thème clair ou sombre, selon l'appareil ou le choix de la personne.

Couleurs, polices et règles : [design.md](../docs/docs/design.md).
