# Backend du site : Google Apps Script

Il reçoit les demandes d'accès, compte l'usage du site et affiche un tableau de bord. Les questions posées sur le site n'y passent pas : le site répond lui-même (`web/app/api/questions/`). Tout est rangé dans un tableur Google privé. Il est séparé de l'API Rust, qui s'occupera de WhatsApp.

| Fichier | Rôle |
|---|---|
| `Code.gs` | Réception, tableur, nettoyage |
| `Dashboard.html` | Tableau de bord, visible par le propriétaire et les comptes de `ADMINS` |
| `appsscript.json` | Réglages et autorisations |
| `code.test.mjs` | Tests, sans service Google |

## Installer (environ 15 minutes)

0. Se connecter à Google avec **knowmerly@gmail.com**, pas un compte personnel. Les e-mails partent du compte qui installe le script. Avec un autre compte, les visiteurs ne reçoivent pas de confirmation, pour ne pas montrer une adresse privée.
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

## Les e-mails

Deux e-mails partent à chaque nouvelle demande, aux couleurs de Merly, avec une version en texte simple :

- **à la personne** : « Votre demande est bien arrivée », seulement si le script est installé avec `knowmerly@gmail.com`. D'un autre compte, elle verrait votre adresse privée : rien ne part.
- **au compte du script** : la demande, avec un bouton pour répondre.

Pour les voir sans faire de demande : choisir `essayerCourriels` dans l'éditeur, puis **Exécuter**. Les deux arrivent dans votre boîte, et rien n'est enregistré.

Le logo est une petite image PNG jointe à l'e-mail, écrite dans `Code.gs` (`LOGO`). Un SVG ne marcherait pas : Gmail, Outlook et Yahoo [le retirent](https://www.caniemail.com/features/html-svg/). Si la messagerie bloque les images, le nom « Merly » reste en texte.

## Ouvrir le tableau de bord à d'autres comptes

Pour l'ouvrir avec un compte Google qui n'est pas celui du script :

1. Mettre à jour `Code.gs`, puis relancer `installer` avec le compte du script. Sans cela, plus personne n'entre.
2. **Paramètres du projet, Propriétés du script** : ajouter `ADMINS`, avec les adresses séparées par des virgules. Ne pas les écrire dans le code : ce dépôt est public.
3. Ouvrir le tableur, **Partager**, et ajouter ces adresses en **Éditeur**, avec l'accès général sur « Limité ».
4. **Déployer, Nouveau déploiement, Application Web** : exécuter en tant que « **Utilisateur accédant à l'application Web** », accès « **Tous les utilisateurs disposant d'un compte Google** ». Cette adresse est à garder dans les favoris de ces comptes.
5. À la première ouverture, Google dit que l'application n'est pas validée : c'est normal pour un script personnel. Choisir **Paramètres avancés**, puis continuer.

Un compte absent de `ADMINS` voit seulement « Merly ». Pour retirer un accès : l'enlever de `ADMINS` **et** du partage du tableur. Ne jamais changer le déploiement « Site » : il doit rester « Moi ».

## Vérifier

- Ouvrir l'adresse « Site » dans une fenêtre privée : elle affiche seulement « Merly ».
- Envoyer une demande depuis le site : elle apparaît dans le tableur, et deux e-mails partent : un pour vous, un pour la personne.
- Ouvrir l'adresse « Tableau de bord » : la demande y est.

## Lire le tableau de bord

- **En haut, ce qui attend.** Un point posé dans le creux du logo est une demande à lire. À côté, l'état des réponses de Merly sur le site, ces 7 derniers jours.
- **Demandes d'accès.** Filtres par statut, recherche et ordre dès six demandes. Toucher une ligne ouvre la fiche.
- **Usage du site.** Toucher un chiffre change le graphique. Le trait montre la période d'avant ; il n'apparaît que si elle est complète. Sur un an il n'y a rien à comparer : les mesures sont gardées 12 mois.

`Dashboard.html` contient la police Fraunces, réduite aux lettres du français : la longue ligne en haut du fichier est normale, il faut la copier aussi.

## Répondre aux demandes

Dans le tableau de bord, « Accepter », « Mettre en attente » et « Refuser » changent le statut et ouvrent un e-mail déjà écrit. Rien ne part tout seul : relisez, puis envoyez depuis knowmerly@gmail.com. Sans numéro WhatsApp, l'e-mail d'acceptation le demande.

La même adresse envoyée deux fois met à jour la première demande et garde son statut et ses notes. Une demande acceptée ne change plus : quelqu'un d'autre pourrait écrire cette adresse.

## Mettre à jour

Après un changement de code, relancer `installer` si les colonnes ont changé, puis : **Déployer, Gérer les déploiements**, modifier chacun des deux et choisir « Nouvelle version ». L'adresse ne change pas. Un nouveau déploiement, lui, donnerait une nouvelle adresse.

```sh
node --test backend/appscript/code.test.mjs
```

## Ce qui est gardé

- **Demandes** : prénom, nom, occupation, envies, e-mail, numéro WhatsApp s'il est donné, statut et notes. Le script refuse une demande sans confirmation des 18 ans. Celles qui ne sont pas acceptées sont effacées après 12 mois. Le bouton « Effacer » le fait tout de suite.
- **Mesures** : page, type d'écran, action et nombre. Ni identifiant, ni cookie, ni adresse IP. Effacées après 12 mois.

## Limites

- Compte Google gratuit : 100 e-mails par jour. Les 20 derniers sont gardés pour vous prévenir.
- Au plus 20 demandes par heure, tous visiteurs réunis : Apps Script ne donne pas l'adresse IP.
- L'adresse du déploiement « Site » est publique, comme celle de tout site. Quelqu'un peut donc envoyer de fausses demandes ou fausser les mesures.
