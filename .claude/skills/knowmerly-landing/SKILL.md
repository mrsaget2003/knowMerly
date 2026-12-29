---
name: knowmerly-landing
description: "Concevoir, écrire et construire la page d'accueil publique de Merly dans web/ : structure, hero, navigation, appel à l'action, adaptation d'un template, mouvement, mobile et référencement. Se déclenche sur : landing, page d'accueil, hero, navigation, CTA, template, section, FAQ, pied de page. Ne pas utiliser pour le tableau de bord."
---

# Merly : page d'accueil

Charger d'abord `knowmerly-overview` (faits et mots) et `knowmerly-ui` (règles visuelles).

## But

En quelques secondes, faire comprendre ce qu'est Merly et faire ressentir de l'aide et de l'espoir, dans le calme. Une idée par section, une seule action principale répétée.

**L'action principale dépend de l'ouverture du projet.** Le pilote est privé : pas de « Commencer sur WhatsApp » tant que les inscriptions ne sont pas ouvertes. Demander la destination avant de construire le bouton ; ne pas créer de liste d'attente sans dire où vont les adresses.

## Partir d'un template

1. Noter ce qui plaît : composition, rythme, navigation, mouvement.
2. Vérifier sa licence avant de reprendre du code.
3. Garder la structure utile ; remplacer texte, images, couleurs, polices et logo.
4. Retirer ce que Merly ne peut pas remplir honnêtement : témoignages, logos clients, compteurs, prix.
5. Annoncer en quelques lignes ce qui est gardé, changé et retiré, puis construire.

## Structure de départ

À adapter au template, pas à remplir de force.

| Section | Idée | Contenu |
|---|---|---|
| Hero | Quelqu'un vous écoute | La signature en titre, une phrase, une action, le symbole ou une conversation d'exemple |
| Conversation | Voilà à quoi cela ressemble | Un court échange, présenté comme un exemple |
| Au quotidien | Elle aide concrètement | Un livre retrouvé, un rappel, un souvenir : montrés, pas listés en icônes |
| Vos limites, les siennes | Dire la vérité rassure | C'est une IA, ce qu'elle ne fait pas, qui peut lire, comment effacer |
| Questions | Lever les doutes | 4 à 6 questions, réponses courtes |
| Fin | Un dernier geste calme | L'action répétée, contact, ressources d'aide |

## Hero

- Une promesse, une action, une image. Le texte s'affiche avant toute animation.
- La conversation d'exemple est du vrai texte HTML, pas une image, et reste lisible à 360 px.
- Ne pas copier l'interface ni le logo de WhatsApp ; ne pas laisser croire à un partenariat.

## Mouvement

- Un seul moment fort, par exemple le point qui vient se poser dans la courbe à l'ouverture, une fois, en moins d'une seconde.
- Pas de parallaxe, de particules, de curseur personnalisé ni de défilement détourné. Sur mobile, encore moins.

## Mise en page

- Bureau : 12 colonnes, gouttières de 24 px, contenu jusqu'à 1200 px. Mobile : une colonne, marges de 20 px.
- De 360 à 1920 px sans défilement horizontal.
- Navigation courte : logo, 2 ou 3 liens, l'action. Au clavier : Échap ferme le menu et rend le focus au bouton.

## Référencement et qualité

- `lang="fr"`, un seul `<h1>`, titre et description uniques, image Open Graph avec le logo.
- Page statique, images avec dimensions, polices locales. Viser LCP < 2,5 s et CLS < 0,1.
- Pas de traceur sans accord.
