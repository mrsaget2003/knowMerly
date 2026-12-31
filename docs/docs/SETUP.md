# Installation

## 0. Avant de commencer
Un **deuxième numéro WhatsApp** (SIM dédiée) pour Merly, Rust, un compte Google, Supabase et Railway. Docker est facultatif : il sert seulement à lancer WAHA sur son propre ordinateur (étape 4).
Secrets aléatoires : `openssl rand -hex 32` dans Git Bash (un pour WAHA_API_KEY, un pour WAHA_WEBHOOK_HMAC_KEY).

Les variables et l'endroit où les trouver sont dans [`.env.example`](../../.env.example).

## 1. Supabase
1. New project, région proche des utilisateurs, noter le mot de passe.
2. Connect → **Session pooler** → copier l'URL dans DATABASE_URL.
3. Rien à faire pour les tables : le serveur applique `migrations/` à chaque démarrage.
Un projet gratuit inactif 7 jours peut être mis en pause : le rouvrir dans le tableau de bord.

## 2. Gemini
aistudio.google.com → Get API key → GEMINI_API_KEY. Garder les modèles de `.env.example`, ou en choisir d'autres marqués « Free of charge » sur https://aistudio.google.com/docs/pricing.

**Plusieurs modèles de secours** : les séparer par des virgules dans GEMINI_FALLBACK_MODEL. Ils sont essayés dans l'ordre. Chaque modèle a son propre quota. Au-delà de deux ou trois, la personne attend plus longtemps quand tout est en panne (45 s au plus par demande).

## 3. Google Drive
1. console.cloud.google.com → nouveau projet → activer **Google Drive API**.
2. IAM → Comptes de service → créer → Clés → JSON.
3. Partager **uniquement** le dossier des livres avec l'e-mail du compte de service, en **Lecteur**.
4. DRIVE_FOLDER_ID = l'adresse du dossier, ou sa fin après `/folders/`.
5. Convertir le fichier JSON en base64 → GOOGLE_SERVICE_ACCOUNT_JSON_B64. Dans PowerShell, cette commande met le résultat dans le presse-papiers :
   ```powershell
   [Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\chemin\vers\cle.json")) | Set-Clipboard
   ```
   macOS : `base64 -i cle.json`. Linux : `base64 -w0 cle.json`. Ranger le JSON hors du dépôt, ne jamais le commiter.

**Plusieurs dossiers.** Les sous-dossiers sont déjà lus : ajouter un dossier dans celui qui est partagé suffit. Pour des dossiers séparés, les partager chacun avec le compte de service et mettre leurs adresses dans DRIVE_FOLDER_ID, séparées par des virgules. Si un seul n'est pas partagé, la synchronisation s'arrête et dit lequel ; les livres déjà connus restent.

Nommer les fichiers `Auteur - Titre.pdf`. Seuls les PDF et EPUB sont lus.
Fonctionne avec un compte Google gratuit.

## 4. WAHA en local (facultatif)
WAHA est distribué sous forme d'image Docker. Sans Docker sur l'ordinateur, passer à l'étape 5 : Railway lance la même image.

```
docker run -it --rm -p 3000:3000 -e WAHA_API_KEY=VOTRE_CLE -e WAHA_DASHBOARD_USERNAME=admin -e WAHA_DASHBOARD_PASSWORD=UN_MOT_DE_PASSE -v "$PWD/.sessions:/app/.sessions" devlikeapro/waha
```
Ouvrir http://localhost:3000/dashboard, démarrer la session `default`, scanner le QR avec le numéro de Merly.

## 5. Railway
Service **waha** : image `devlikeapro/waha` avec une version fixe (vérifier le tag sur Docker Hub, moteur GOWS), volume monté sur `/app/.sessions`.
Variables :
```
WAHA_API_KEY=
WAHA_DASHBOARD_USERNAME=
WAHA_DASHBOARD_PASSWORD=
WHATSAPP_DEFAULT_ENGINE=GOWS
WHATSAPP_HOOK_URL=http://merly-api.railway.internal:8080/webhooks/waha
WHATSAPP_HOOK_EVENTS=message,session.status
WHATSAPP_HOOK_HMAC_KEY=
```
WHATSAPP_HOOK_HMAC_KEY a la même valeur que WAHA_WEBHOOK_HMAC_KEY.

Service **merly-api** : Deploy from GitHub, variables de .env.example, WAHA_BASE_URL=http://waha.railway.internal:3000. Le serveur doit écouter sur `[::]:8080`. Aucun domaine public nécessaire.

Domaine public sur waha seulement le temps de scanner le QR, puis le retirer.

## 6. Premier test
Ouvrir **Event Monitor** dans le tableau de bord de WAHA, envoyer « Bonsoir » à Merly et copier la valeur de `from` (elle finit par `@lid` ou `@c.us`). La mettre dans ALLOWED_CHAT_IDS et ADMIN_CHAT_ID, redémarrer merly-api, puis écrire /sync à Merly : elle répond avec le nombre de livres. Merly ne journalise jamais cet identifiant.

## 7. Tableau de bord
Sur Vercel : importer le dépôt, Root Directory = web, ajouter les variables de [DASHBOARD.md](DASHBOARD.md). Pour DATABASE_URL, prendre l'adresse « Transaction pooler » de Supabase : l'adresse directe demande l'IPv6. Créer ensuite le compte avec `npm run admin`.

## Coût
Pour un an, prévoir le plan Hobby Railway (environ 5 $ par mois, plus si l'usage dépasse le crédit inclus) et la SIM. Fixer une limite de dépense.

## Entretien
Chaque mois : exporter la base, vérifier le quota et la session WhatsApp, mettre WAHA à jour après test.
