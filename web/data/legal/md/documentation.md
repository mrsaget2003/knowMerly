## Où en est Merly

### Déjà là

- Ce site.
- La base du serveur, sans les conversations.

### Ensuite

1. La version 1, sur WhatsApp, pour un pilote privé de deux personnes.
2. Une application mobile, construite avec Expo.

Aucune date n’est promise. Les avancées sont notées dans les [nouveautés](/changelog).

## Rejoindre le pilote

1. [Demandez un accès](#acces) : quatre questions, une minute. Il faut avoir 18 ans ou plus. Votre numéro WhatsApp est facultatif.
2. Le créateur lit votre demande et vous répond par e-mail.
3. Si une place s’ouvre, votre numéro est ajouté à la liste des personnes invitées.
4. Au premier message, Merly explique ce qu’elle est et ce que deviennent vos messages. Elle attend votre « OUI » avant de commencer.

Elle ne répond ni aux autres numéros, ni dans les groupes.

## Ce que vous pourrez demander

### Parler

Écrivez comme cela vient. Vous pouvez envoyer plusieurs messages de suite : elle attend quelques secondes, puis répond une fois. Elle répond en 2 à 4 phrases et vous vouvoie, sauf si vous préférez le tu.

Chaque soir, elle retient ce qui compte dans ce que vous lui avez dit, comme un prénom, un projet ou un goût. Elle retient aussi comment vous aimez qu’on vous parle, par exemple en peu de mots, et s’y adapte avec vous.

### Trouver un livre

« Avez-vous un livre sur la confiance en soi ? » Elle montre une liste numérotée. « Envoyez le 2 », puis « Résumez-le ».

Si le livre n’y est pas, elle le cherche sur Wikisource, un site légal et gratuit. Elle vous dit d’où il vient avant de le télécharger.

### Ne pas oublier

« Rappelez-moi d’appeler ma mère demain à 18 h. » Elle confirme le jour et l’heure avant de créer le rappel. L’heure est celle d’Haïti.

« Ajoutez payer l’eau à mes tâches », puis « J’ai payé l’eau » quand c’est fait.

« Dites-moi bonjour chaque matin à 7 h » : elle vous écrit à cette heure, avec vos tâches. Ce bonjour est arrêté tant que vous ne le demandez pas, et s’arrête dès que vous le dites.

### Sourire

Une blague, une devinette, une action ou vérité en douceur.

Dans cette version, elle lit seulement les messages écrits, en français. Pas les vocaux ni les images.

## Les commandes

- `/aide` : voir ce qu’elle sait faire.
- `/memoire` : relire ce qu’elle a retenu de vous.
- `/oublier 3` : retirer le souvenir numéro 3.
- `/effacer` : supprimer votre historique.

## Régler ce site

Dans l’en-tête, les barres ouvrent la musique et le réglage des sons. L’icône suivante passe du clair au sombre. Le menu permet d’arrêter les animations.

Si votre appareil demande moins de mouvement, le site le respecte dès l’arrivée.

## Aider le projet

Les bénévoles sont les bienvenus. Écrivez d’abord à [mrsaget2003.dev@gmail.com](mailto:mrsaget2003.dev@gmail.com?subject=Aider%20Merly), puis lisez le guide de contribution dans le [dépôt](https://github.com/mrsaget2003/knowMerly).

Le serveur est écrit en Rust, le site en Next.js. Pour lancer le site chez vous :

```sh
git clone https://github.com/mrsaget2003/knowMerly.git
cd knowMerly/web
npm install
npm run dev
```
