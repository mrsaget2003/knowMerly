---
name: knowmerly-landing
description: "Concevoir, écrire et construire la page d'accueil publique de Merly dans web/ : structure, hero, navigation, appel à l'action, adaptation d'un template, mouvement, mobile et référencement. Se déclenche sur : landing, page d'accueil, hero, navigation, CTA, template, section, FAQ, pied de page. Ne pas utiliser pour le tableau de bord."
---

# Merly : page d'accueil

Charger d'abord `knowmerly-overview` (faits et mots) et `knowmerly-ui` (règles visuelles).

## But

En quelques secondes, faire comprendre ce qu'est Merly et faire ressentir de l'aide et de l'espoir, dans le calme. Une idée par section, une seule action principale répétée.

**Action principale : « Commencer sur WhatsApp ».** Le lien vient de `NEXT_PUBLIC_WHATSAPP_NUMBER`. Tant que le numéro est vide, le bouton ouvre la demande d'accès (`#acces`). Garder la mention « Pilote privé, sur invitation. » près du bouton, et dire dans la demande où vont les réponses.

Adresse : `NEXT_PUBLIC_SITE_URL`, par défaut `https://knowmerly.netlify.app`. Domaine prévu : `knowmerly.com` (jamais merly.com, qui n'appartient pas au projet).

## Partir d'un template

1. Noter ce qui plaît : composition, rythme, navigation, mouvement.
2. Vérifier sa licence avant de reprendre du code.
3. Garder la structure utile ; remplacer texte, images, couleurs, polices et logo.
4. Retirer ce que Merly ne peut pas remplir honnêtement : témoignages, logos clients, compteurs, prix.
5. Annoncer en quelques lignes ce qui est gardé, changé et retiré, puis construire.

## Page actuelle

Quatre sections, pas plus. Le rythme, l'en-tête et son menu viennent de savvia.studio, la montagne derrière le produit de bondapp.io, le téléphone dans le paysage de corridoradvisors.com (choix du créateur). Code, textes et images sont ceux de Merly : ne jamais reprendre les leurs. Composants dans `web/app/_landing/`.

| Section | Composant | Idée |
|---|---|---|
| Hero | `Hero` | Une lumière posée dans le creux d'une crête : c'est le logo. Au défilement, la caméra avance dans la vallée, le téléphone se lève derrière la colline et la conversation d'exemple s'écrit |
| Trois façons | `Ways` | Accordéon à gauche, liste à coches à droite, filets et croix |
| Questions | `Questions`, `Creux` | Une vraie conversation : Gemini répond, à partir des faits de `Code.gs` ; le logo en 3D. Pas de question ni de réponse préparée. Une phrase de détresse affiche les lignes d'aide sans passer par le réseau |
| Fin | `Footer` | Nuit dans les deux thèmes, « Écrivez-lui » se lève derrière les fleurs et ouvre un e-mail |

Sur toutes les pages, posés par `layout.tsx` :

| Élément | Composant | À savoir |
|---|---|---|
| En-tête et menu | `Header` | Barre sans fond, alignée sur les filets. Les points du bouton fusionnent en croix, la carte s'ouvre en cercle depuis le bouton, les liens arrivent en cascade |
| Demande d'accès | `Acces` | S'ouvre avec `href="#acces"`. Le bouton touché devient la fenêtre (View Transitions), puis elle y retourne. Sans backend, elle prépare un e-mail |
| Chargement | `Charge`, `boot.ts` | Accueil seulement, une fois par visite. Le téléphone est placé hors de l'écran en CSS, sinon il couvre le titre avant l'arrivée de GSAP |
| Curseur et sons | `Ambiance`, `sound.ts` | Souris seulement. `data-libelle` écrit un mot dans le curseur, `data-muet` coupe le son d'un bouton |

Pages de texte : `web/data/legal/` (un Markdown par page, titres et icônes dans `legal.json`), rendues par `web/app/_legal/`. Une nouvelle page s'ajoute aussi à `PAGES` dans `backend/appscript/Code.gs`, sinon elle n'est pas mesurée.

## Images

- Vraies photos libres (Unsplash, Pexels), jamais de paysage dessiné en code. Auteur et licence dans `CREDITS.md`.
- `web/scripts/plans.py` découpe les photos en plans détourés et les met aux bleus de Merly, version jour et version nuit. `web/scripts/creux.blender.py` et `telephone.blender.py` rendent le logo en 3D et le téléphone. Les commandes sont en tête de chaque fichier.
- Originaux dans `public/images/assets/`, fichiers du site dans `public/images/webapp/<section>/` (version `-s` sous 900 px). `web/scripts/assets.mjs` les copie dans `web/public/` et prépare les icônes : ajouter une icône, c'est ajouter son nom dans ce script.
- Ne jamais publier une image prise sur un site de référence.

## Hero

- Une promesse, une action, une image. Le texte s'affiche avant toute animation.
- La conversation d'exemple est du vrai texte HTML, pas une image, et reste lisible à 360 px.
- Ne pas copier l'interface ni le logo de WhatsApp ; ne pas laisser croire à un partenariat.

## Mouvement

- GSAP et ScrollTrigger, importés depuis `_landing/gsap.ts`, sont la seule bibliothèque de mouvement. L'arrivée du hero est en CSS, pour ne pas attendre le JavaScript.
- `data-motion="off"` (téléphone, tablette, réglage de l'appareil ou du menu) : page courte, sans scène épinglée, tout le contenu visible.
- Le défilement reste celui du navigateur. Une seule scène épinglée, en `position: sticky`.
- `transform` et `opacity` seulement, `clip-path` pour le menu. La musique ne démarre jamais seule.

## Mise en page

- Bureau : 12 colonnes, gouttières de 24 px, contenu jusqu'à 1200 px. Mobile : une colonne, marges de 20 px.
- De 360 à 1920 px sans défilement horizontal.
- Navigation courte : logo, 2 ou 3 liens, l'action. Au clavier : Échap ferme le menu et rend le focus au bouton.

## Référencement et qualité

- `lang="fr"`, un seul `<h1>`, titre et description uniques, image Open Graph avec le logo.
- Page statique, images avec dimensions, polices locales. Viser LCP < 2,5 s et CLS < 0,1.
- Pas de traceur sans accord.
