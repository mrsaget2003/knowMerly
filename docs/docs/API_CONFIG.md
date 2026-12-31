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
POST https://generativelanguage.googleapis.com/v1beta/interactions, en-têtes `x-goog-api-key` et `Api-Revision: 2026-05-20`, avec `store: false` : Google ne garde pas la conversation pour la suite. L'historique part à chaque message.

Modèles gratuits au 30 décembre 2026 : `gemini-helium` (principal) et `gemini-3.5-flash-lite` (secours). `gemini-4-carbon` et `gemini-4-neon` sont payants. Vérifier sur https://aistudio.google.com/docs/pricing.

Modèle dans GEMINI_MODEL (ne jamais l'écrire en dur). Function calling pour les outils. PDF dans la demande, en base64 : `{"type":"document","mime_type":"application/pdf","data":"…","resolution":"low"}`, 50 Mo et 1000 pages au plus. EPUB non accepté : envoyer son texte.

## Google Drive
Compte de service, portée `https://www.googleapis.com/auth/drive.readonly`. files.list (parent = dossier, paginer), files.get?alt=media.

## Wikisource
GET https://fr.wikisource.org/w/api.php (`generator=search`, `prop=pageprops`) ; une page `disambiguation` liste des éditions, sans texte. GET https://ws-export.wmcloud.org/?format=epub&lang=fr&page=Titre. Wikimedia demande un contact dans `User-Agent` : WIKISOURCE_CONTACT.

## Routes de merly-api
| Route | Rôle |
|---|---|
| POST /webhooks/waha | messages entrants |
| GET /health | 200 si la base répond |
