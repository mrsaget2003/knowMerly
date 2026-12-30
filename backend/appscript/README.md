# Backend du site : Google Apps Script

Il reçoit les demandes d'accès, compte l'usage du site et affiche un tableau de bord. Les questions posées sur le site n'y passent pas : le site répond lui-même (`web/app/api/questions/`). Tout est rangé dans un tableur Google privé. Il est séparé de l'API Rust, qui s'occupera de WhatsApp.

| Fichier | Rôle |
|---|---|
| `Code.gs` | Réception, tableur, nettoyage |
| `Dashboard.html` | Tableau de bord, visible par le propriétaire seulement |
| `appsscript.json` | Réglages et autorisations |
| `code.test.mjs` | Tests, sans service Google |

## Installer (environ 15 minutes)

1. Sur [script.google.com](https://script.google.com), créer un projet nommé « Merly ».
2. **Paramètres du projet** : cocher « Afficher le fichier manifeste appsscript.json dans l'éditeur ».
3. Dans l'éditeur, remplacer le contenu de `Code.gs` et de `appsscript.json` par ceux de ce dossier. Ajouter un fichier HTML nommé `Dashboard` et y coller `Dashboard.html`.
4. Choisir la fonction `installer`, cliquer sur **Exécuter** et accepter les autorisations. Le tableur est créé ; son adresse s'affiche dans le journal.
5. **Déployer, Nouveau déploiement, Application Web**, deux fois :

| Déploiement | Exécuter en tant que | Qui a accès | À quoi il sert |
|---|---|---|---|
| Site | Moi | Tout le monde | Son adresse va dans `NEXT_PUBLIC_APPSCRIPT_URL` |
| Tableau de bord | Moi | Moi uniquement | À garder dans vos favoris |

6. Mettre l'adresse du premier (elle finit par `/exec`) dans `web/.env.local` et dans les variables Netlify, puis reconstruire le site.

Sans cette adresse, le site marche quand même : la demande d'accès prépare un e-mail, et rien n'est mesuré.

## Vérifier

- Ouvrir l'adresse « Site » dans une fenêtre privée : elle affiche seulement « Merly ».
- Envoyer une demande depuis le site : elle apparaît dans le tableur, et un e-mail arrive.
- Ouvrir l'adresse « Tableau de bord » : la demande y est.

## Mettre à jour

Après un changement de code : **Déployer, Gérer les déploiements**, modifier chacun des deux et choisir « Nouvelle version ». L'adresse ne change pas. Un nouveau déploiement, lui, donnerait une nouvelle adresse.

```sh
node --test backend/appscript/code.test.mjs
```

## Ce qui est gardé

- **Demandes** : prénom, nom, occupation, envies, e-mail, statut et notes. Celles qui ne sont pas acceptées sont effacées après 12 mois. Le bouton « Effacer » le fait tout de suite.
- **Mesures** : page, type d'écran, action et nombre. Ni identifiant, ni cookie, ni adresse IP. Effacées après 12 mois.

## Limites

- Compte Google gratuit : 100 e-mails par jour.
- Au plus 20 demandes par heure, tous visiteurs réunis : Apps Script ne donne pas l'adresse IP.
- L'adresse du déploiement « Site » est publique, comme celle de tout site. Quelqu'un peut donc envoyer de fausses demandes ou fausser les mesures.
