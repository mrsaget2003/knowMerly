---
name: knowmerly-subskills
description: "Point d'entrée pour un travail d'interface ou de texte sur Merly : choisit les bons skills, dans le bon ordre, puis vérifie. À lancer au début d'une page, d'une refonte, d'une passe de polish, d'une animation ou d'une revue. Se déclenche sur : /knowmerly-subskills, « utilise les skills », « fais une passe complète », nouvelle page, refonte, revue."
---

# Merly : quels skills, dans quel ordre

Les skills externes ne sont pas dans le dépôt : si l'un manque, continuer sans lui. Charger 2 à 4 skills, pas toute la liste.

## Toujours

1. `CLAUDE.md`, puis `knowmerly-ui`. Ajouter `knowmerly-overview` dès qu'un texte est visible.
2. Demande large : 3 questions au plus, puis avancer.

## Selon la demande

| Demande | Charger | Attendu |
|---|---|---|
| Page d'accueil | `knowmerly-landing` → `design-taste-frontend` | structure validée, puis page |
| Tableau de bord | `knowmerly-dashboard` | l'action d'abord, aucune donnée personnelle |
| Texte | `knowmerly-overview` → `design:ux-copy` | faits vérifiés, voix juste |
| Écran générique | `charles-unslop` | retirer avant d'ajouter |
| Écran presque fini | `charles-polish` → `emil-design-eng` | états et détails |
| Une animation | `animate` → `animation-performance` | utile, courte, interruptible |
| Mobile | `mobile-native` | 360 px et vrai téléphone |
| Données extrêmes | `break-ui` | textes longs, zéro, grands nombres |
| Accessibilité | `web-design-guidelines` | clavier, contraste, libellés |
| React ou Next.js | `vercel-react-best-practices` | rendu serveur d'abord |
| Référencement | `seo-page` | titre, description, données structurées |
| Bug | `superpowers:systematic-debugging` | cause avant correctif |

## Priorités

`CLAUDE.md` et `docs/docs/design.md` gagnent sur tout skill externe. Un skill qui propose un dégradé, une ombre, une autre police, Tailwind, un faux chiffre ou un témoignage : ignorer ce point.

Ne pas utiliser les skills `prelakay-*` ici : autre produit, autre charte.

## Finir

La liste « Avant de dire fini » de `knowmerly-ui`, puis un résumé de ce qui est vérifié et de ce qui ne l'est pas. Une correction répétée devient une règle dans `knowmerly-ui`.
