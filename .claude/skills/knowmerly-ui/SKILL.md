---
name: knowmerly-ui
description: "Règles visuelles de Merly, à appliquer à CHAQUE travail d'interface dans web/ : couleurs, logo « Le creux », Fraunces et General Sans, espacements, squircle, icônes Solar duotone, états, mouvement, mobile, accessibilité et vérification. Se déclenche sur : UI, design, écran, page, composant, bouton, champ, carte, icône, mobile, animation, polish, unslop, refonte, revue d'interface."
---

# Merly : règles d'interface

`docs/docs/design.md` est la source des valeurs (couleurs, tailles, espacements, logo). Ce skill dit comment les appliquer. Le code vit dans `web/`, les jetons dans `web/app/globals.css`.

**Direction : minimaliste, tendre, calme.** L'espace vide et la typographie portent la page. Si un élément n'aide ni à comprendre ni à agir, le retirer.

## 1. Matière et couleur

- Fond 60 %, surface 30 %, accent 10 %. Toujours les variables CSS, jamais un hexadécimal dans un composant.
- **Ni dégradé, ni ombre, ni effet de verre, ni grain.** La profondeur vient des aplats, de l'espace et du recouvrement.
- Un seul grand aplat Bleu Merly par page. #7CC4E8 est l'accent des fonds sombres : jamais en texte ni en repère sur fond clair (1,9:1).
- Thèmes clair et sombre : vérifier les deux.
- Pas de rouge vif pour alerter. Une erreur se dit avec des mots et un repère, jamais par la couleur seule.

## 2. Le symbole

- Fichiers de `branding/logos/creux/`. Sous 32 px : `symbole-petit`.
- La courbe et le point peuvent inspirer la composition (une courbe qui porte, un point qui se pose), une fois par page au plus.
- Ne pas en faire un visage, un chargeur en boucle ou un motif répété.

## 3. Formes et espacements

- Rayon 8 px, 12 px pour les cartes, suivi de `corner-shape: squircle`. Restent ronds : avatars, compteurs, barres de progression.
- Même forme pour tout ce qui est sur une même ligne (champ et bouton).
- 8 px dans un groupe, 24 px entre deux groupes, 48 à 80 px entre sections. Même marge gauche partout, même padding dans une famille de cartes.
- Jamais une carte dans une carte. Pas de grille de trois cartes identiques par défaut.

## 4. Texte

- Fraunces 600 pour les titres, General Sans pour le reste. Titres en `clamp()`, `text-wrap: balance`.
- Paragraphes de 65 caractères au plus, alignés à gauche. Corps 16 px, jamais sous 14 px.
- Casse de phrase. Pas de majuscules espacées, pas de petit libellé au-dessus des titres, pas de mot coloré ou en italique dans un titre.
- Libellés d'icône et de bouton sur une ligne ; les raccourcir avant de couper avec « … ».
- `tabular-nums` pour les chiffres, `text-underline-offset: .2em` pour les liens.

## 5. Images et icônes

- Icônes Solar : `bold-duotone` pour actif, `line-duotone` pour inactif ou décoratif. Pas d'autre jeu.
- Une icône seule dans une tuile est souvent du remplissage : préférer un vrai exemple (message, livre, rappel) ou rien.
- Une photo se choisit en la regardant. Pas de visage triste, de tête dans les mains ni de robot.
- Icône décorative : `aria-hidden`. Bouton-icône : nom accessible.

## 6. Composants et états

- Cibles de 44 px au moins, boutons de 48 px sur les pages publiques. Un seul bouton principal par vue.
- Le bouton dit ce qu'il fait : « Effacer l'historique », pas « Confirmer ».
- Libellé au-dessus du champ, jamais le placeholder seul. Erreur sous le champ, avec la solution.
- Prévoir chaque état : normal, survol, focus, appui, désactivé, chargement, vide, erreur.
- Montrer le résultat sur place plutôt que dans un toast. Écran vide : une phrase et une action.
- Action irréversible : loin de l'action principale, avec confirmation.

## 7. Mouvement

- Il répond à un geste ou explique un changement. Rien ne tourne en boucle.
- Entrée 150 à 250 ms en ease-out, sortie un peu plus courte, appui `scale(.97)`. Seulement `transform` et `opacity`.
- Pas de rebond marqué : Merly est calme. Un seul moment fort par page.
- Survol dans `@media (hover:hover) and (pointer:fine)`. Sous `prefers-reduced-motion`, l'état final s'affiche directement.

## 8. Choisir un composant ensemble

Quand plusieurs motifs conviennent (hero, navigation, carte, transition), proposer 2 à 4 options avant de construire :

`[composant] · [comment il sera construit] · [adaptation à Merly : faible / moyenne / forte]`

Ne pas demander si une référence ou un template a été fourni. D'un template, on reprend la structure et le rythme, jamais le texte, le logo ou la palette.

## 9. Code

- Next.js : lire le guide utile dans `web/node_modules/next/dist/docs/` avant d'écrire (voir `web/AGENTS.md`).
- CSS Modules et variables. Pas de Tailwind ni de shadcn ; un composant externe est lu puis traduit.
- Demander avant d'ajouter une dépendance (`CLAUDE.md`).

## 10. Avant de dire « fini »

1. Captures à 360, 390 et 1280 px, en clair et en sombre, **regardées**.
2. Aucun défilement horizontal, navigation au clavier, contraste 4,5:1.
3. Dans `web/` : `npm run lint` et `npm run build`.
4. Cinq questions : qu'est-ce qui saute aux yeux ? que puis-je retirer ? faut-il se souvenir de quelque chose ? le bon choix est-il déjà fait ? la fin du parcours est-elle soignée ?
