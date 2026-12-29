# Parcours

## Message entrant
```mermaid
flowchart TD
A[Message] --> B{Signature valide, autorisé, nouveau ?}
B -- non --> X[Ignorer]
B -- oui --> C{Détresse ?}
C -- oui --> S[Message de sécurité et ressources]
C -- non --> D{Consentement donné ?}
D -- non --> E[Accueil, attendre OUI]
D -- oui --> F{Commande ?}
F -- oui --> G[Exécuter]
F -- non --> H[Gemini avec personnalité, historique, outils]
H --> I[Indicateur d'écriture, réponse]
```

## Regroupement et détresse
La détection de détresse se fait à la réception, avant toute attente. Sinon, les messages rapprochés sont regroupés.

## Rappel
Demande → date confirmée → enregistré → message à l'heure.

## Livre
1. « As-tu un livre sur la confiance en soi ? » → search_books → liste numérotée.
2. « Envoyez le 2 » → send_book → fichier.
3. « Résumez-le » → summarize_book → cache ou génération.
Aucun résultat : le dire, proposer une autre recherche, ne pas inventer de titre.

## Cas d'erreur
| Cas | Réponse de Merly |
|---|---|
| Quota atteint | « J'ai besoin d'une pause, réessayez un peu plus tard. » |
| Fichier trop gros | « Ce livre est trop lourd pour que je l'envoie ici. » |
| Drive indisponible | « Je n'arrive pas à ouvrir la bibliothèque pour le moment. » |
| Audio ou image | « Pour l'instant, je ne lis que les messages écrits. » |
