---
name: knowmerly-landing
description: "Concevoir, écrire et construire la page d'accueil publique de Merly dans web/ : structure, hero, navigation, appel à l'action, adaptation d'un template, mouvement, mobile et référencement. Se déclenche sur : landing, page d'accueil, hero, navigation, CTA, template, section, FAQ, pied de page. Ne pas utiliser pour le tableau de bord."
---

# Merly : page d'accueil

Charger d'abord `knowmerly-overview` (faits et mots) et `knowmerly-ui` (règles visuelles).

## But

En quelques secondes, faire comprendre ce qu'est Merly et faire ressentir de l'aide et de l'espoir, dans le calme. Une idée par section, une seule action principale répétée.

**Action principale : « Commencer sur WhatsApp ».** Le lien vient de `NEXT_PUBLIC_WHATSAPP_NUMBER`. Tant que le numéro est vide, le bouton mène à `#commencer`, qui explique le pilote privé. Garder la mention « Pilote privé, sur invitation. » près du bouton. Ne pas créer de liste d'attente sans dire où vont les adresses.

Adresse : `NEXT_PUBLIC_SITE_URL`, par défaut `https://knowmerly.netlify.app`.

## Partir d'un template

1. Noter ce qui plaît : composition, rythme, navigation, mouvement.
2. Vérifier sa licence avant de reprendre du code.
3. Garder la structure utile ; remplacer texte, images, couleurs, polices et logo.
4. Retirer ce que Merly ne peut pas remplir honnêtement : témoignages, logos clients, compteurs, prix.
5. Annoncer en quelques lignes ce qui est gardé, changé et retiré, puis construire.

## Page actuelle

Composition et rythme inspirés de savvia.studio (choix du créateur). Code, textes et dessins sont ceux de Merly : ne jamais reprendre les siens. Composants dans `web/app/_landing/`.

| Section | Composant | Idée |
|---|---|---|
| Entrée | `Intro` | « Tracez un cercle. », une fois par visite, toujours possible à passer |
| Hero | `HeroTree` | L'arbre dont les branches tiennent la lumière du logo ; racines au défilement |
| Scène | `Scene` | On recule de l'écran du téléphone à la fenêtre sur les mornes ; conversation d'exemple |
| Phrases et schéma | `Statements`, `Diagram` | Quatre phrases, puis six exemples à choisir |
| Au quotidien | `Gallery` | Six cartes décalées et trois faits |
| Trois façons | `Ways` | Écouter, Retrouver, Rappeler |
| Limites | `page.tsx` | Le logo annoté, ce que Merly ne remplace pas, lignes d'aide |
| Questions | `Faq` | Réponses écrites à l'avance, recherche dans le navigateur |
| Fin | `Footer`, `Hills` | Contact, liens, mornes tramés |

L'arbre se redessine avec `node scripts/generate-tree.mjs` dans `web/`.

## Hero

- Une promesse, une action, une image. Le texte s'affiche avant toute animation.
- La conversation d'exemple est du vrai texte HTML, pas une image, et reste lisible à 360 px.
- Ne pas copier l'interface ni le logo de WhatsApp ; ne pas laisser croire à un partenariat.

## Mouvement

- `data-motion="off"` (réglage de l'appareil ou bouton de la barre) coupe tout : pas d'entrée, scène fixe, arbre complet.
- Le défilement reste celui du navigateur. Une seule scène épinglée.
- Les cartes ne bougent qu'au survol. Pas de curseur personnalisé, pas de son.

## Mise en page

- Bureau : 12 colonnes, gouttières de 24 px, contenu jusqu'à 1200 px. Mobile : une colonne, marges de 20 px.
- De 360 à 1920 px sans défilement horizontal.
- Navigation courte : logo, 2 ou 3 liens, l'action. Au clavier : Échap ferme le menu et rend le focus au bouton.

## Référencement et qualité

- `lang="fr"`, un seul `<h1>`, titre et description uniques, image Open Graph avec le logo.
- Page statique, images avec dimensions, polices locales. Viser LCP < 2,5 s et CLS < 0,1.
- Pas de traceur sans accord.
