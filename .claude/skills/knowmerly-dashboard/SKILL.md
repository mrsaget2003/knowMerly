---
name: knowmerly-dashboard
description: "Construire le tableau de bord admin de Merly dans web/ : État, Usage, Bibliothèque, Réglages, Journal. Couvre l'ordre d'une page, les chiffres, les listes, les réglages, la confidentialité et le responsive. Se déclenche sur : dashboard, tableau de bord, admin, usage, tokens, réglages, journal, bibliothèque, statistiques, liste, filtre."
---

# Merly : tableau de bord admin

Source : `docs/docs/DASHBOARD.md`. Charger aussi `knowmerly-ui`. Un seul utilisateur : l'administrateur technique.

**À retenir : montrer d'abord si Merly va bien, puis ce qui demande une action.**

## Règle absolue

Aucun message, souvenir, tâche ou rappel personnel, ni numéro complet, à l'écran, dans un export ou dans un log. Aucun secret affiché, même masqué. Une page qui en aurait besoin ne se construit pas.

## Les cinq pages

| Page | Question | En tête |
|---|---|---|
| État | Merly fonctionne-t-elle ? | Une phrase (« Tout fonctionne » ou ce qui est en panne), puis WhatsApp, base, Drive, Gemini |
| Usage | Vais-je dépasser le budget ? | Budget du jour restant, puis tokens et erreurs |
| Bibliothèque | Les livres sont-ils à jour ? | Dernière synchro et bouton « Synchroniser » |
| Réglages | Que puis-je changer ? | Pause de Merly, puis modèles, regroupement, limites |
| Journal | Que s'est-il passé ? | Événements récents, filtrables par type |

## Construire une page

1. Écrire en une ligne ce que l'administrateur vient faire.
2. Mettre en haut ce qui demande une action, en plus large. Pas trois tuiles égales.
3. Un seul titre. Pas de phrase qui le répète.
4. Rien d'inventé : une donnée absente s'affiche « Pas encore de données ».

## Chiffres

- Comparés ou situés (« 12 400 tokens, 31 % du budget du jour »), en `tabular-nums`, format français.
- « Budget restant » est le budget fixé par l'admin : ne jamais l'appeler quota Google.
- Un graphique seulement s'il montre une évolution utile, avec ses valeurs lisibles en texte.
- Heures en fuseau America/Port-au-Prince.

## Listes

- Recherche pendant la saisie, nombre de résultats, tri et sens dans un seul contrôle, filtres visibles.
- Statut = repère + mot. Groupement par jour. Pagination au-delà de 20 lignes environ.
- Sur mobile, une ligne devient un bloc libellé / valeur, pas un tableau à faire défiler.

## Réglages et actions

- Un changement prend jusqu'à 30 secondes (relecture par le serveur) : l'écrire à côté du résultat.
- La pause précise toujours que les réponses de détresse restent actives.
- Synchroniser : état « en cours » dans le bouton, puis résultat et heure sur place.

## Finir

États vide, chargement, erreur et base injoignable ; captures à 390 et 1440 px ; accès refusé sans session, vérifié côté serveur.
