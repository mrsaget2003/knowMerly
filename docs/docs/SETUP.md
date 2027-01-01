# Installation

## 0. Avant de commencer
Un **deuxième numéro WhatsApp** (SIM dédiée) pour Merly, Rust, un compte Google, Supabase et Railway. Docker est facultatif : il sert seulement à lancer WAHA sur son propre ordinateur (étape 4).

Les variables et l'endroit où les trouver sont dans [`.env.example`](../../.env.example).

## 1. Supabase
1. New project, région proche des utilisateurs, noter le mot de passe.
2. Connect → **Session pooler** → copier l'URL dans DATABASE_URL.
3. Rien à faire pour les tables : le serveur applique `migrations/` à chaque démarrage.

**Les migrations.** Ne pas les coller dans l'éditeur SQL de Supabase et ne pas lancer `supabase db push`. Le serveur les contient, applique celles qui manquent et note chacune dans la table `_sqlx_migrations`. Appliquées à la main, elles n'y seraient pas notées : le serveur les relancerait et resterait bloqué sur « already exists ».
- Voir où en est la base, dans SQL Editor : `select version, description, success from _sqlx_migrations order by version;`
- Changer une table : ajouter un fichier `0009_nom.sql`. Ne jamais modifier un fichier déjà appliqué, même un commentaire : le serveur le refuserait.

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
Compter une heure la première fois. Il faut l'ordinateur et le téléphone qui a le WhatsApp **de Merly**. Le code doit être sur GitHub : Railway le prend là.

Merly occupe deux services dans un même projet : `waha`, son téléphone, et `merly-api`, son cerveau. Pas de `railway.toml` : Railway cesse de le lire le 1er janvier 2027. Le [`Dockerfile`](../../Dockerfile) suffit.

> Railway garde les changements en attente. Rien ne s'applique avant un clic sur **Deploy**, dans le bandeau en haut.

### A. Créer le projet
1. https://railway.com → **Login** → GitHub.
2. L'essai donne 5 $ pour 30 jours. Si le compte est en « Limited Trial », Internet y est limité : faire la vérification sur https://railway.com/verify, ou prendre le plan Hobby.
3. **New Project → Empty project**.

### B. Le téléphone : `waha`
1. **New → Docker Image** : `devlikeapro/waha:gows-2026.11.1`.
2. Cliquer sur la carte → **Settings** → la renommer `waha`. Ce nom sert d'adresse : `waha.railway.internal`.
3. **Variables → RAW Editor**, coller puis remplir les trois valeurs vides :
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
   - WAHA_API_KEY : la même que dans `.env`.
   - WHATSAPP_HOOK_HMAC_KEY : la valeur de WAHA_WEBHOOK_HMAC_KEY dans `.env`.
   - WAHA_DASHBOARD_PASSWORD : un mot de passe inventé, différent des deux clés.
4. Clic droit sur la carte → **Attach Volume**, chemin `/app/.sessions`. Sans lui, il faut rescanner le QR à chaque redémarrage.
5. **Deploy**, et attendre que la carte soit verte.

### C. Le cerveau : `merly-api`
1. **New → GitHub Repo** → `knowMerly`. La première fois, autoriser Railway sur ce dépôt seulement.
2. **Settings** → la renommer `merly-api`.
3. **Variables → RAW Editor** : coller les lignes de `.env`, puis changer ou ajouter celles-ci :
   ```
   PORT=8080
   WAHA_BASE_URL=http://waha.railway.internal:8080
   RAILWAY_DEPLOYMENT_DRAINING_SECONDS=60
   ```
   Le port de WAHA_BASE_URL est celui affiché sous le domaine de `waha` (Settings → Networking) : sur Railway, 8080.
   La dernière laisse 60 s au serveur pour finir ses réponses avant une mise à jour. Refuser les variables que Railway propose d'après `.env.example` : elles sont presque toutes vides.
4. **Settings → Healthcheck Path** : `/health`.
5. **Settings → Watch Paths**, une par ligne, pour ne pas redémarrer Merly quand seul le site change :
   ```
   /src/**
   /migrations/**
   /data/**
   /docs/docs/PERSONNALITY.md
   /Cargo.toml
   /Cargo.lock
   /build.rs
   /Dockerfile
   /.dockerignore
   ```
6. **Deploy**. La construction prend plusieurs minutes. Dans les logs, attendre `migrations à jour`.

Ne pas donner de domaine public à `merly-api` : seul WAHA lui parle, par le réseau privé.

### D. Brancher WhatsApp
1. Carte `waha` → **Settings → Networking → Generate Domain**, port 3000.
2. Ouvrir cette adresse suivie de `/dashboard`. Nom `admin`, mot de passe WAHA_DASHBOARD_PASSWORD. Donner WAHA_API_KEY si la page la demande.
3. Démarrer la session `default`. À `SCAN_QR`, cliquer sur l'appareil photo.
4. Sur le téléphone de Merly : WhatsApp → **Appareils connectés → Connecter un appareil**, puis scanner. La session passe à `WORKING`.

## 6. Premier test
Merly répond aux identifiants d'ALLOWED_CHAT_IDS et aux numéros ajoutés sur `/admin`, page **Réglages → Personnes autorisées** (avec l'indicatif du pays). Les autres reçoivent, une fois par jour, un message qui leur dit d'écrire à l'adresse d'ACCESS_CONTACT. Sans ACCESS_CONTACT, ils n'ont aucune réponse.

1. Dans le tableau de bord de WAHA, ouvrir **Event Monitor**.
2. Depuis son propre WhatsApp, envoyer « Bonsoir » à Merly et copier la valeur de `from` (elle finit par `@lid` ou `@c.us`). Merly ne journalise jamais cet identifiant.
3. Carte `merly-api` → **Variables → New Variable** : ALLOWED_CHAT_IDS (plusieurs personnes : séparer par des virgules) et ADMIN_CHAT_ID (la sienne seulement), puis ACCESS_CONTACT. **Deploy**.
4. Réécrire « Bonsoir » : Merly répond. Puis `/sync` : elle donne le nombre de livres.
5. **Supprimer le domaine de `waha`** dans Settings → Networking. Tant qu'il existe, tout Internet peut essayer d'ouvrir WAHA. Merly continue sans lui.

| Ce qui se passe | Quoi faire |
|---|---|
| `variable … manquante` | la remplir dans Variables, puis **Deploy** |
| `migrations non appliquées` | Supabase en pause, mot de passe faux, ou compte Railway en « Limited Trial » |
| WhatsApp est branché, Merly se tait | vérifier les noms `waha` et `merly-api`, les deux clés, puis ALLOWED_CHAT_IDS |
| Le QR est refusé | il a expiré : le rouvrir |

## 7. Tableau de bord
Le site est sur Netlify : ajouter dans ses variables celles de [DASHBOARD.md](DASHBOARD.md), puis relancer un déploiement. Pour DATABASE_URL, prendre l'adresse « Transaction pooler » de Supabase : l'adresse directe demande l'IPv6. Créer ensuite le compte avec `npm run admin`. Sur Vercel, c'est pareil, avec Root Directory = web.

## 8. Sauvegarde
Les sauvegardes sont dans le dossier Drive privé **« Merly | Sauvegarde »** : un sous-dossier par année, une feuille Google par mois.
```
Merly | Sauvegarde
└── 2027
    ├── janvier2027      onglets Livres, Résumés, Réglages
    └── février2027
```
Le lien du dossier est dans le tableau de bord d'Apps Script, bouton « Sauvegardes ». Il n'est pas écrit ici, car ce dépôt est public. Il faut d'abord le tableau de bord de l'application (étape 7).

1. Inventer une clé : `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
2. Netlify → variables du site : SAUVEGARDE_CLE = cette clé. Relancer un déploiement.
3. Le compte Google d'Apps Script doit être propriétaire du dossier, ou y être **Éditeur**. Personne d'autre n'en a besoin.
4. Apps Script → **Paramètres du projet**. Dans **Propriétés du script**, ajouter SAUVEGARDE_CLE = la même clé et DOSSIER_SAUVEGARDE = le lien du dossier. Cocher aussi « Afficher le fichier manifeste appsscript.json ».
5. Dans l'éditeur, remplacer `Code.gs`, `Dashboard.html` et `appsscript.json` par ceux de [`backend/appscript/`](../../backend/appscript/), puis enregistrer.
6. Lancer `installer` et accepter les nouvelles permissions : contacter le site, et gérer les fichiers Drive. Google ne permet pas de limiter l'accès à un seul dossier déjà créé ; le script, lui, n'ouvre que celui-ci.
7. Lancer `sauvegarder`. Le sous-dossier de l'année apparaît, avec la feuille du mois.
8. Publier une **nouvelle version** du déploiement, seulement après l'étape 6.

La sauvegarde se fait ensuite toute seule le 1er du mois, entre 4 h et 5 h. Relancée le même mois, elle remplace la feuille du mois ; l'ancienne va à la corbeille. Les autres mois ne sont jamais touchés. Si elle échoue, un e-mail dit pourquoi. Pour arrêter : supprimer le déclencheur `sauvegarder`.

**Restaurer.** Dans la feuille du mois voulu, ouvrir chaque onglet et faire Fichier → Télécharger → CSV. Mettre DATABASE_URL dans `web/.env.local`, puis dans `web/` :
```
npm run restaurer -- "janvier2027 - Livres.csv" "janvier2027 - Résumés.csv" "janvier2027 - Réglages.csv"
```
La commande ajoute ce qui manque et n'écrase rien. Sur une base neuve, démarrer d'abord le serveur une fois : il crée les tables. Ne pas modifier la feuille à la main : une case changée serait restaurée telle quelle.

Les conversations, souvenirs, tâches et rappels ne sont **pas** dans la copie : ils sont privés, et `/effacer` doit vraiment tout effacer.

## Anti-robot du formulaire d'accès
Cloudflare Turnstile. La clé publique est dans `netlify.toml`. La clé secrète va dans Apps Script → **Paramètres du projet → Propriétés du script** : TURNSTILE_SECRET. Remplacer ensuite `Code.gs` et publier une **nouvelle version**, après le déploiement du site. Sans cette propriété, aucun contrôle.

## Coût
Pour un an, prévoir le plan Hobby Railway (environ 5 $ par mois, plus si l'usage dépasse le crédit inclus) et la SIM. Fixer une limite sur railway.com/workspace/usage. Attention : à la « Hard limit », Railway arrête tout, donc Merly aussi. Mettre une alerte par e-mail plus basse.

## Entretien
Chaque mois : vérifier que la sauvegarde est arrivée dans Drive, le quota et la session WhatsApp, mettre WAHA à jour après test.
