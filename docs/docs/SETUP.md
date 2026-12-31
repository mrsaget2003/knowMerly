# Installation

## 0. Avant de commencer
Un **deuxième numéro WhatsApp** (SIM dédiée) pour Merly, Rust, un compte Google, Supabase et Railway. Docker est facultatif : il sert seulement à lancer WAHA sur son propre ordinateur (étape 4).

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

## 4. Démarrer le serveur sur son ordinateur
Utile pour créer les tables et vérifier la configuration. Sans WAHA, le serveur tourne, mais Merly ne reçoit aucun message.

1. Copier `.env.example` en `.env`, à la racine du dépôt, et remplir au moins : DATABASE_URL, WAHA_API_KEY, WAHA_WEBHOOK_HMAC_KEY, GEMINI_API_KEY. Les deux clés WAHA s'inventent :
   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
2. À la racine du dépôt :
   ```
   cargo run
   ```
   La première fois, compter quelques minutes. Le serveur lit `.env` tout seul ; une variable déjà réglée dans le terminal passe avant.
3. Il est prêt quand il écrit `migrations à jour`. Vérifier : http://localhost:8080/health doit répondre `{"status":"ok"}`.
4. L'arrêter : Ctrl + C.

| Message | Cause |
|---|---|
| `variable DATABASE_URL manquante` | elle est vide dans `.env` |
| `migrations non appliquées` | adresse ou mot de passe de la base faux, ou projet Supabase en pause |
| `DRIVE_FOLDER_ID ou le compte de service manque` | normal sans bibliothèque |
| Le port est déjà utilisé | un autre serveur tourne : le fermer, ou changer PORT |

**WAHA en local (facultatif)**, avec Docker :
```
docker run -it --rm -p 3000:3000 -e WAHA_API_KEY=VOTRE_CLE -e WAHA_DASHBOARD_USERNAME=admin -e WAHA_DASHBOARD_PASSWORD=UN_MOT_DE_PASSE -v "$PWD/.sessions:/app/.sessions" devlikeapro/waha:gows-2026.11.1
```
Ouvrir http://localhost:3000/dashboard, démarrer la session `default`, scanner le QR avec le numéro de Merly. Sans Docker, passer à l'étape 5 : Railway lance la même image.

## 5. Railway
Deux services dans un même projet. Leurs noms comptent : ils servent d'adresse. Pas de `railway.toml` : Railway cesse de le lire le 1er janvier 2027. Le [`Dockerfile`](../../Dockerfile) suffit, le reste se règle dans l'interface.

### Service `waha`
1. **+ New → Docker Image** : `devlikeapro/waha:gows-2026.11.1`. Le renommer `waha`.
2. Clic droit sur le service → **Attach Volume**, chemin `/app/.sessions`. Sans lui, il faut rescanner le QR à chaque redémarrage.
3. **Variables → RAW Editor** :
   ```
   WAHA_API_KEY=
   WAHA_DASHBOARD_USERNAME=admin
   WAHA_DASHBOARD_PASSWORD=
   WHATSAPP_SWAGGER_ENABLED=false
   WHATSAPP_DEFAULT_ENGINE=GOWS
   WHATSAPP_RESTART_ALL_SESSIONS=True
   WHATSAPP_HOOK_URL=http://merly-api.railway.internal:8080/webhooks/waha
   WHATSAPP_HOOK_EVENTS=message,session.status
   WHATSAPP_HOOK_HMAC_KEY=
   WAHA_EVENTS_DOWNLOAD_MEDIA=false
   WAHA_SESSION_CONFIG_IGNORE_GROUPS=true
   WAHA_SESSION_CONFIG_IGNORE_STATUS=true
   WAHA_SESSION_CONFIG_IGNORE_CHANNELS=true
   WAHA_SESSION_CONFIG_IGNORE_BROADCAST=true
   ```
   Remplir les trois valeurs vides avec trois clés inventées, différentes. Les quatre `IGNORE` et `DOWNLOAD_MEDIA` évitent de recevoir ce que Merly ne lit pas.

### Service `merly-api`
1. **+ New → GitHub Repo** → `knowMerly`. Le renommer `merly-api`. Railway trouve le `Dockerfile` seul.
2. **Variables → RAW Editor** : coller les lignes de `.env`, puis remplacer celles-ci :
   ```
   PORT=8080
   WAHA_BASE_URL=http://waha.railway.internal:3000
   WAHA_API_KEY=${{waha.WAHA_API_KEY}}
   WAHA_WEBHOOK_HMAC_KEY=${{waha.WHATSAPP_HOOK_HMAC_KEY}}
   RAILWAY_DEPLOYMENT_DRAINING_SECONDS=60
   ```
   La dernière laisse 60 s au serveur pour finir ses réponses avant une mise à jour.
3. **Settings** :
   - Healthcheck Path : `/health`
   - Watch Paths, une par ligne, pour ne pas redémarrer Merly quand seul le site change :
     ```
     /src/**
     /migrations/**
     /data/**
     /docs/docs/PERSONNALITY.md
     /Cargo.toml
     /Cargo.lock
     /build.rs
     /Dockerfile
     ```
   - Aucun domaine public : seul WAHA lui parle, par le réseau privé.
4. **Deploy**. Dans les logs, attendre `migrations à jour`.

### Connecter le téléphone
1. Service `waha` → Settings → Networking → **Generate Domain**, port 3000.
2. Ouvrir cette adresse suivie de `/dashboard`, avec le nom et le mot de passe choisis. Donner WAHA_API_KEY si la page le demande.
3. Démarrer la session `default` et scanner le QR : WhatsApp du numéro de Merly → Appareils connectés.
4. Faire l'étape 6, puis **supprimer le domaine**. Tant qu'il existe, tout Internet peut essayer d'ouvrir WAHA.

## 6. Premier test
Ouvrir **Event Monitor** dans le tableau de bord de WAHA, envoyer « Bonsoir » à Merly et copier la valeur de `from` (elle finit par `@lid` ou `@c.us`). La mettre dans ALLOWED_CHAT_IDS et ADMIN_CHAT_ID, redémarrer merly-api, puis écrire /sync à Merly : elle répond avec le nombre de livres. Merly ne journalise jamais cet identifiant.

## 7. Tableau de bord
Sur Vercel : importer le dépôt, Root Directory = web, ajouter les variables de [DASHBOARD.md](DASHBOARD.md). Pour DATABASE_URL, prendre l'adresse « Transaction pooler » de Supabase : l'adresse directe demande l'IPv6. Créer ensuite le compte avec `npm run admin`.

## Coût
Pour un an, prévoir le plan Hobby Railway (environ 5 $ par mois, plus si l'usage dépasse le crédit inclus) et la SIM. Fixer une limite sur railway.com/workspace/usage. Attention : à la « Hard limit », Railway arrête tout, donc Merly aussi. Mettre une alerte par e-mail plus basse.

## Entretien
Chaque mois : exporter la base, vérifier le quota et la session WhatsApp, mettre WAHA à jour après test.
