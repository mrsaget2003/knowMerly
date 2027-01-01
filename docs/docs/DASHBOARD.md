# Tableau de bord admin

Réservé à l'administrateur technique, pour piloter l'application. Les demandes d'accès et les mesures du site public ont leur propre tableau de bord, dans [`backend/appscript/`](../../backend/appscript/).

## Stack
Next.js sur Vercel (dossier web/), Better Auth, Postgres de Supabase. Pas de Supabase Auth.
- Seulement les adresses de ADMIN_EMAILS (séparées par des virgules) ; inscriptions fermées.
- Tables Better Auth dans le schéma `web_auth`, non exposé par l'API.
- Base accédée côté serveur uniquement. Les secrets ne sont jamais affichés.

## Écrans
| Section | Contenu et actions |
|---|---|
| État | session WhatsApp, dernière activité, base, Drive, Gemini |
| Usage | requêtes et tokens (jour, mois), budget restant, erreurs, quotas atteints |
| Bibliothèque | nombre de livres, consultations (totaux), dernière synchro, bouton « Synchroniser » |
| Réglages | personnes autorisées (prénom et numéro ; seuls les 4 derniers chiffres sont montrés), modèle, modèle de secours, regroupement, limite de fichier, budget, pause de Merly |
| Journal | événements techniques, sans contenu de message ; ni détresse, ni accord, ni heure des messages |

Aucune conversation, mémoire, tâche ni rappel personnel n'est affiché.

## Fonctionnement
Adresse : `/admin`, dans le même site que l'accueil. Réglages et commandes passent par la table `settings` (clé, valeur jsonb, updated_at, RLS activé), que le serveur Rust relit toutes les 30 s. Les clés secrètes restent dans les variables d'environnement.

- **Priorité** : une valeur réglée ici remplace la variable du serveur. « Revenir aux valeurs du serveur » l'efface. Une valeur hors limites est ignorée.
- **Pause** : Merly dit seulement qu'elle revient bientôt. La réponse de détresse, /aide et /effacer marchent toujours. Les rappels et le bonjour attendent la reprise ; un rappel part alors en disant son retard.
- **Serveur arrêté** : après 100 s sans signe de vie, l'écran État le dit et n'affiche plus les anciens états comme vrais.
- **Accès** : la session et ADMIN_EMAILS sont vérifiés à chaque lecture et à chaque action. Retirer une adresse ferme son accès tout de suite. 5 essais de connexion par minute.
- **API** : seules la connexion et la déconnexion répondent, sur `/api/auth`.

## « Tokens restants »
Budget fixé par l'admin moins la consommation du jour. Ce n'est pas le quota officiel de Google. C'est un repère : Merly continue de répondre quand il est dépassé.

## Variables (Vercel)
DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, ADMIN_EMAILS : voir [`web/.env.example`](../../web/.env.example). S'il en manque une, le site public marche et `/admin/connexion` dit laquelle.

## Créer un compte
1. Démarrer une fois le serveur Rust sur la même base : il crée les tables.
2. Remplir les quatre variables dans `web/.env.local`, avec la même base.
3. Dans `web/` : `npm run admin`, puis choisir un mot de passe de 12 caractères au moins.

Relancer la commande change le mot de passe et ferme les sessions ouvertes. Il n'y a pas d'e-mail « mot de passe oublié ».

## Apps Script
Sauvegarde mensuelle vers un Drive privé : livres, résumés et réglages. Ni personne, ni message, ni souvenir, ni tâche : une copie hors de la base ne s'effacerait pas avec /effacer. Jamais le webhook WhatsApp.

Le 1er du mois, `sauvegarder` lit `/api/sauvegarde` sur le site, avec la clé SAUVEGARDE_CLE, et crée une feuille Google dans le dossier Drive « Merly | Sauvegarde », rangée par année : `2027/janvier2027`. Le tableau de bord d'Apps Script a un lien « Sauvegardes » vers ce dossier. En cas d'échec, il écrit à l'administrateur. Installation et restauration : [SETUP.md](SETUP.md#8-sauvegarde).
