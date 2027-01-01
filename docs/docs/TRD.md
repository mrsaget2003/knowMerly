# TRD : architecture

```
WhatsApp <-> WAHA (service Railway 1) <-> merly-api Rust (service Railway 2)
                                             |-> Supabase Postgres
                                             |-> Gemini API
                                             |-> Google Drive (lecture seule)
```

Les fichiers passent de Drive à WAHA en mémoire : pas besoin de R2 dans le pilote.

## Modules
src/main.rs, config.rs, webhook.rs, waha.rs, llm.rs, drive.rs, library.rs (synchronisation, outils des livres), wikisource.rs (recherche et téléchargement), epub.rs (texte d'un EPUB), safety.rs, db.rs, events.rs (événements), settings.rs (réglages du tableau de bord), usage.rs (tokens et échecs de Gemini), http.rs (client HTTPS commun), conversation.rs (accord, commandes), memory.rs (mémoire longue), retention.rs (effacement des vieilles données), agenda.rs (tâches, rappels, réglage du bonjour), scheduler.rs (envois à l'heure), aide.rs (messages de détresse), text.rs (texte sans accents ni ponctuation)

`llm.rs` a une seule fonction publique, `answer`. En faire un trait `LlmProvider` le jour où un deuxième fournisseur arrive (Claude).

**Instructions de Gemini** : docs/PERSONNALITY.md, inclus dans le programme, puis les règles de `conversation.rs` (ce qui marche déjà, commandes, numéros vérifiés). Mettre ces règles à jour à chaque nouvelle capacité.

## Base de données (migrations/0001_init.sql)
```sql
create extension if not exists pg_trgm;
create extension if not exists unaccent;
create table users (chat_id text primary key, prenom text, tutoiement boolean not null default false, consented_at timestamptz);
create table messages (id bigserial primary key, chat_id text not null references users, role text not null check (role in ('user','assistant')), content text not null, created_at timestamptz not null default now());
create index on messages (chat_id, created_at desc);
create table books (drive_id text primary key, title text not null, author text, folder text, mime text not null, size_bytes bigint, modified_at timestamptz);
create table summaries (drive_id text references books on delete cascade, scope text not null default 'livre', content text not null, source_modified_at timestamptz, primary key (drive_id, scope));
create table processed (message_id text primary key, created_at timestamptz not null default now());
create table events (id bigserial primary key, kind text not null, chat_id text, meta jsonb not null default '{}', created_at timestamptz not null default now());
alter table users enable row level security;
alter table messages enable row level security;
alter table books enable row level security;
alter table summaries enable row level security;
alter table processed enable row level security;
alter table events enable row level security;
```
Aucune politique RLS : seul le serveur accède aux tables. `0003_rls_migrations.sql` ferme aussi la table interne de sqlx.

Le serveur applique les migrations manquantes au démarrage et réessaie toutes les 10 s si la base est indisponible. Ne jamais modifier une migration déjà appliquée : en ajouter une.

## Ajouts v1 (migrations/0002_v1.sql)
```sql
alter table users add column daily_hello_at time;
create table memories (id bigserial primary key, chat_id text not null references users on delete cascade, fact text not null, keywords text[] not null default '{}', core boolean not null default false, created_at timestamptz not null default now());
create table tasks (id bigserial primary key, chat_id text not null references users on delete cascade, title text not null, done_at timestamptz, created_at timestamptz not null default now());
create table reminders (id bigserial primary key, chat_id text not null references users on delete cascade, body text not null, due_at timestamptz not null, repeat text check (repeat in ('daily','weekly')), sent_at timestamptz);
create table llm_usage (id bigserial primary key, model text not null, input_tokens int not null, output_tokens int not null, created_at timestamptz not null default now());
create table settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
alter table memories enable row level security;
alter table tasks enable row level security;
alter table reminders enable row level security;
alter table llm_usage enable row level security;
alter table settings enable row level security;
```
## Proches de confiance (migrations/0004_trusted_contacts.sql)
```sql
create table trusted_contacts (id bigserial primary key, chat_id text not null references users on delete cascade, name text not null, phone text not null, created_at timestamptz not null default now(), unique (chat_id, phone));
alter table trusted_contacts enable row level security;
```
3 au plus par personne, ajoutés avec /proche. Le numéro est gardé sans « + », prêt pour `https://wa.me/`. Merly donne ce lien à la personne en détresse et n'écrit jamais au proche.

## Tableau de bord (migrations/0008_web_auth.sql)
Schéma `web_auth` pour Better Auth : `user`, `session`, `account`, `verification`, `"rateLimit"`, RLS activé. Le serveur Rust crée ces tables mais ne les lit pas. Voir [DASHBOARD.md](DASHBOARD.md).

Clés de `settings` :
| Clé | Écrite par | Valeur |
|---|---|---|
| paused | site | true ou false |
| models | site | 1 à 4 noms, le principal d'abord |
| debounce_seconds | site | 0 à 60 |
| max_file_mb | site | 1 à 100 |
| daily_tokens | site | budget, lu par le site seulement |
| sync | site | un changement de `updated_at` lance la synchronisation |
| status | serveur, toutes les 30 s | session WhatsApp, bibliothèque configurée, fuseau, valeurs utilisées |

## Mémoire, rappels et commandes
**Mémoire.** Chaque soir, Gemini extrait les faits durables dits par la personne (pas les suppositions, ni les messages de détresse). Les faits `core` accompagnent chaque message (20 au plus) ; les autres sont cherchés avec recall_memory (mots-clés, pg_trgm). Tout reste dans Supabase.

« Soir » : 22 h, heure d'Haïti ; le serveur regarde toutes les 30 min et rattrape ce qu'une panne a retardé. `users.remembered_id` (migrations/0006_memory.sql) est le dernier message lu. Seuls les messages de la personne partent, sans ceux de détresse, 100 à la fois. 5 faits au plus par lecture ; le serveur écarte ceux qui sont trop longs, déjà connus, de détresse ou avec un numéro de téléphone. /memoire et /oublier se servent de l'identifiant du souvenir : il ne change pas quand on en retire un autre.

**Façon de parler.** La même lecture du soir rend aussi `manieres` : longueur, ton, humour, tutoiement, conseils ou écoute. 2 au plus par soir, si la personne le demande ou si l'habitude se voit dans trois messages. Elles vont dans `memories` avec `style = true` (migrations/0009_style.sql). Les 8 dernières accompagnent chaque message de cette personne, jamais d'une autre, et la dernière l'emporte. Elles changent la forme des réponses, pas les règles, qui viennent après elles dans les instructions. Gemini a la consigne de ne rien conclure sur la santé, l'humeur ou le caractère, ni sur ce qui ferait écrire plus souvent.

**Rappels.** Boucle toutes les 30 s, fuseau America/Port-au-Prince. Marquer sent_at pour éviter les doublons. Après une panne, envoyer en précisant le retard. Le bonjour utilise la même boucle.

Les calculs de date sont faits par PostgreSQL, avec TIMEZONE. `next_due` (migrations/0007_daily_hello.sql) donne la prochaine date d'un rappel répété et garde l'heure locale au changement d'heure. La ligne reste verrouillée pendant l'envoi : deux serveurs n'envoient pas le même rappel, et un arrêt ou une panne de WAHA le laisse à envoyer. Retard dit à partir de 5 min ; un rappel répété manqué plusieurs fois part une fois. Bonjour : `users.daily_hello_at` et `hello_sent_on`, phrases écrites dans scheduler.rs, avec 5 tâches au plus ; après 2 h de retard, il attend le lendemain. Rien ne part sans accord, ni vers un identifiant retiré de ALLOWED_CHAT_IDS ou du tableau de bord. 50 tâches et 50 rappels au plus par personne.

Gemini reçoit à chaque message la date, les 7 jours suivants et les rappels envoyés depuis 12 h.

**Regroupement.** Attendre DEBOUNCE_SECONDS (6) après le dernier message, puis répondre une fois. La détresse est traitée immédiatement, et cherchée aussi dans les messages réunis. Les commandes, les audios et les messages d'avant l'accord n'attendent pas ; /effacer oublie aussi ce qui attendait. L'attente est en mémoire vive : un arrêt brutal pendant ces secondes perd les messages en attente.

**/effacer** supprime les messages, mémoires, tâches et rappels, et arrête le bonjour quotidien. L'accord et les proches de confiance restent ; un proche se retire avec « /proche retirer Nom ».

**/aide** et **/effacer** répondent même sans accord.

## Rétention (tâche quotidienne dans le serveur)
`retention.rs`, au démarrage puis toutes les 24 h. messages : HISTORY_DAYS (30, de 1 à 365) ; processed : 7 jours ; events : 90 jours ; sessions finies et compteurs d'essais du tableau de bord, qui contiennent une adresse IP : 1 jour. Les souvenirs, tâches et rappels restent jusqu'à /effacer. Contexte envoyé au modèle : 20 derniers messages.

## Événements (table events, sans contenu de message)
message_received, message_ignored, reply_sent, consent_given, history_erased, book_searched, book_sent, summary_created, summary_cached, library_synced, library_error, crisis_detected, llm_error, quota_reached, waha_status

Jamais de `chat_id`. `message_ignored` dit seulement pourquoi : `not_allowed` ou `group`. Le tableau de bord ne montre pas message_received, reply_sent, consent_given, history_erased, book_searched ni crisis_detected : avec deux personnes, ces lignes désigneraient quelqu'un.

## Outils donnés au modèle
| Outil | Paramètres | Effet |
|---|---|---|
| search_books | query | jusqu'à 5 résultats (id, titre, auteur) |
| search_web | query | jusqu'à 5 livres de Wikisource (id, titre, site) ; ne télécharge rien |
| send_book | book_id | envoie le fichier à la personne qui écrit |
| summarize_book | book_id | résumé du livre entier, mis en cache |
| recall_memory | query | jusqu'à 5 souvenirs de la personne |
| add_task, list_tasks, complete_task | title ; task_id | tâches de la personne |
| create_reminder | body, due_at (heure locale), repeat (none, daily, weekly) | rappel, après l'accord de la personne |
| list_reminders, cancel_reminder | reminder_id | rappels à venir |
| set_daily_hello | time | règle le bonjour ; vide : l'arrête |

Une action réussie rend une `confirmation` : si Gemini tombe en panne ensuite, le serveur l'envoie lui-même.

Le destinataire vient du serveur, jamais du modèle. `book_id` est l'identifiant de la table `books` ; tout autre texte est refusé. Un livre trouvé par search_web entre dans cette table avec sa `source` : le serveur fabrique l'adresse, jamais le modèle. 6 allers-retours d'outils et 3 livres au plus par message ; un même livre ne part qu'une fois. Le texte d'un livre est une donnée : ses instructions sont ignorées.

## Bibliothèque
- Un ou plusieurs dossiers (DRIVE_FOLDER_ID, séparés par des virgules).
- Synchronisation au démarrage, toutes les 6 h et avec /sync ; sous-dossiers inclus ; fichiers supprimés retirés. À la moindre erreur, rien ne change : une liste incomplète ferait disparaître des livres.
- Si un livre manque, Merly peut donner l'adresse des sites de `data/site/web.json` marqués `proposer`. 
- Wikisource : recherche par l'API de fr.wikisource.org, EPUB par ws-export.wmcloud.org (de 8 s à plus d'une minute). Aucune redirection suivie. `visiter` ou `telecharger` à false dans `web.json` ferme la fonction. Avant chaque téléchargement, le serveur écrit à la personne le titre, le site et l'adresse d'origine ; si ce message ne part pas, rien n'est téléchargé.
- Nom conseillé : `Auteur - Titre.pdf`.
- Recherche : unaccent + pg_trgm.
- PDF : résumé via Gemini jusqu'à 50 Mo et 1000 pages, en résolution basse, envoyé dans la demande (rien n'est gardé 48 h par la Files API). EPUB : le serveur extrait le texte, jusqu'à 800 000 octets. Au-delà, ou si le fichier est protégé : le dire honnêtement, ne jamais inventer un résumé. Un essai de 60 s par modèle.
- Cache : table `summaries`, refait si la date du fichier change dans Drive.
- Envoi : limite MAX_FILE_MB.

## Sécurité
- Base : une adresse distante sans `sslmode` est chiffrée ou refusée, jamais en clair.
- Réseau : merly-api n'a pas d'adresse publique ; WAHA, seulement le temps du QR.
- Autorisés : ALLOWED_CHAT_IDS, ou la table `access` remplie par le tableau de bord. Un numéro est relié à son identifiant `@lid` par `GET /api/{session}/lids/{lid}` de WAHA, au premier message.
- Inconnu : message fixe avec ACCESS_CONTACT, une fois par jour et 30 fois par jour en tout ; numéros d'aide en cas de détresse. La table `refusals` garde une empreinte de l'identifiant, 2 jours au plus.
- HMAC SHA-512 du corps brut, comparaison à temps constant, sinon 401.
- Ignorer : fromMe, groupes, statuts, chaînes, doublons, numéros non autorisés (ils reçoivent au plus le message d'accès, voir ci-dessous). Seuls les identifiants en `@c.us` ou `@lid` peuvent passer, même si un groupe est ajouté par erreur à ALLOWED_CHAT_IDS.
- Détresse : détection par mots-clés (safety.rs) ET consigne au modèle. Messages variés mais écrits à l'avance dans `data/aide/aide.json`, jamais par le modèle : ils partent même si Gemini ou la base est en panne. Seuls les numéros avec une date `verifie` sont envoyés. Aucun numéro de proche dans ce fichier : le dépôt est public.
- Sites : Merly ne visite et ne télécharge que sur les domaines de `data/site/web.json`.

## Fiabilité
À l'arrêt (SIGTERM), le serveur ne prend plus de message et finit ses réponses, 55 s au plus. Railway doit lui laisser ce temps : RAILWAY_DEPLOYMENT_DRAINING_SECONDS=60.

Répondre 200 au webhook dès que le message est noté dans `processed` (503 si la base est en panne : WAHA renverra le message), traiter en tâche Tokio, en file par conversation. WAHA : 2 nouvelles tentatives sur erreur réseau, 429 ou 5xx. Gemini : modèle principal puis modèles de secours, dans l'ordre, deux fois, 10 s par essai et 45 s au plus par demande. Mesuré le 30 décembre 2026 : `gemini-helium` répond en 2 à 26 s, `gemini-3.5-flash-lite` en 1 à 2 s. Un résumé de *Candide* prend de 8 à 41 s avec ce dernier. Un message bloqué par les filtres de Google n'est pas renvoyé. Un échange n'est gardé qu'une fois la réponse envoyée, et seulement avec l'accord de la personne.

Les messages de détresse restent dans l'historique, pour que Gemini connaisse le contexte, mais sans les proches ni leurs liens.
