# Parcours

## Message entrant
```mermaid
flowchart TD
A[Message] --> B{Signature valide, autorisé, nouveau ?}
B -- non --> X[Ignorer]
B -- oui --> C{Détresse ?}
C -- oui --> S[Message de sécurité, lien du proche, numéros d'aide]
C -- non --> P{/aide ou /effacer ?}
P -- oui --> G
P -- non --> D{Consentement donné ?}
D -- non --> E[Accueil, attendre OUI]
D -- oui --> F{Commande ?}
F -- oui --> G[Exécuter]
F -- non --> H[Gemini avec personnalité, historique, outils]
H --> I[Indicateur d'écriture, réponse]
```

## Regroupement et détresse
La détection de détresse se fait à la réception, avant toute attente. Sinon, Merly attend 6 s de silence et répond une fois à tous les messages. Une détresse coupée en deux messages est reconnue à ce moment-là.

La réponse change à chaque fois. Si la personne a ajouté un proche, elle reçoit son lien WhatsApp et choisit de lui écrire. Merly n'écrit jamais au proche.

## Proche de confiance
« /proche Marie +509 … » → lien à toucher pour vérifier le numéro. « /proche » → la liste. « /proche retirer Marie » → retiré. 3 au plus.

## Mémoire
Chaque soir à 22 h → faits durables retenus, et façon de parler que la personne aime (« Vous préférez les réponses courtes. »). Merly s'y adapte dès le lendemain. « /memoire » → les deux listes numérotées. « /oublier 3 » → « C'est oublié : … ». Sans numéro connu, Merly montre la liste et ne retire rien.

## Rappel
Demande → Merly redit le jour, la date et l'heure → oui → enregistré → message à l'heure. S'il manque l'heure, elle la demande. « Quels sont mes rappels ? », « annule le deuxième ».

## Tâche
« Ajoute payer l'eau à mes tâches » → ajoutée. « J'ai payé l'eau » → cochée.

## Bonjour quotidien
« Dites-moi bonjour à 7 h » → chaque jour, avec les tâches à faire. « Arrêtez le bonjour » → arrêté. Désactivé par défaut.

## Livre
1. « As-tu un livre sur la confiance en soi ? » → search_books → liste numérotée.
2. « Envoyez le 2 » → send_book → fichier.
3. « Résumez-le » → summarize_book → cache, ou « Je lis « … ». Cela peut prendre quelques minutes. » puis le résumé.
4. Livre absent → search_web → « Il est sur Wikisource. Le voulez-vous ? » → oui → « Je télécharge « … » depuis Wikisource en français, un site légal et gratuit… » avec l'adresse → fichier.
Aucun résultat : le dire, proposer une autre recherche, ne pas inventer de titre.

## Cas d'erreur
| Cas | Réponse de Merly |
|---|---|
| Message bloqué par Google | « Je ne peux pas répondre à ce message… », avec les numéros d'aide |
| Quota atteint | « J'ai besoin d'une pause, réessayez un peu plus tard. » |
| Fichier trop gros | « Ce livre est trop lourd pour que je l'envoie ici. » |
| Livre illisible ou trop long | « Je n'ai pas réussi à lire ce livre : il est peut-être abîmé, protégé ou trop long. » |
| Drive indisponible | « Je n'arrive pas à ouvrir la bibliothèque pour le moment. » |
| Panne pendant une réponse | « J'ai un souci technique. Réessayez dans un moment. En cas de danger, appelez un service d'urgence. » |
| Rappel en retard | « Petit rappel, avec du retard de ma part : … C'était prévu … » |
| Audio ou image | « Pour l'instant, je ne lis que les messages écrits. » |
