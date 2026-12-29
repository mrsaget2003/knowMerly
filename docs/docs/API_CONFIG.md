# Configuration des API

## WAHA
Authentification : en-tête `X-Api-Key`.
- POST /api/sendText `{"session":"default","chatId":"...","text":"..."}`
- POST /api/sendFile `{"session":"default","chatId":"...","file":{"mimetype":"application/pdf","filename":"x.pdf","data":"<base64>"},"caption":"..."}`
- POST /api/startTyping et /api/stopTyping
Webhook : événements `message` et `session.status` ; en-tête `X-Webhook-Hmac` (SHA-512, hex).
L'expéditeur peut arriver sous la forme `...@c.us` ou `...@lid` : mettre dans ALLOWED_CHAT_IDS l'identifiant réellement reçu.
Vérifier les champs dans le Swagger de votre instance.

## Gemini
En-tête `x-goog-api-key`. Modèle dans GEMINI_MODEL (ne jamais l'écrire en dur). Function calling pour les outils. Files API pour les PDF (fichiers conservés 48 h).

## Google Drive
Compte de service, portée `https://www.googleapis.com/auth/drive.readonly`. files.list (parent = dossier, paginer), files.get?alt=media.

## Routes de merly-api
| Route | Rôle |
|---|---|
| POST /webhooks/waha | messages entrants |
| GET /health | 200 si la base répond |
