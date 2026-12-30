# Tableau de bord admin

Réservé à l'administrateur technique, pour piloter l'application. Les demandes d'accès et les mesures du site public ont leur propre tableau de bord, dans [`backend/appscript/`](../../backend/appscript/README.md).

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
| Réglages | modèle, modèle de secours, regroupement, limite de fichier, budget, pause de Merly |
| Journal | événements techniques, sans contenu de message |

Aucune conversation, mémoire, tâche ni rappel personnel n'est affiché.

## Fonctionnement
Réglages et commandes passent par la table `settings` (clé, valeur jsonb, updated_at, RLS activé), que le serveur Rust relit toutes les 30 s. Les clés secrètes restent dans les variables d'environnement. La pause n'arrête jamais la réponse de détresse.

## « Tokens restants »
Budget fixé par l'admin moins la consommation du jour. Ce n'est pas le quota officiel de Google.

## Variables (Vercel)
DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, ADMIN_EMAILS

## Apps Script
Sauvegarde mensuelle vers un Drive privé (livres et réglages ; pas les messages). Jamais le webhook WhatsApp.
