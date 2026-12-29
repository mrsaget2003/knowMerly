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

Quatre sections, pas plus. Le rythme et trois compositions viennent de savvia.studio, la montagne derrière le produit et la barre en pastille de bondapp.io, le téléphone dans le paysage de corridoradvisors.com (choix du créateur). Code, textes et images sont ceux de Merly : ne jamais reprendre les leurs. Composants dans `web/app/_landing/`.

| Section | Composant | Idée |
|---|---|---|
| Hero | `Hero` | Une lumière posée dans le creux d'une crête : c'est le logo. Au défilement, la caméra avance dans la vallée, le téléphone se lève derrière la colline et la conversation d'exemple s'écrit |
| Trois façons | `Ways` | Accordéon à gauche, liste à coches à droite, filets et croix |
| Questions et limites | `Faq`, `Creux` | Réponses écrites à l'avance en conversation ; le logo en 3D (ce qui pèse tombe, la courbe le retient, il s'allège) ; limites et lignes d'aide |
| Fin | `Footer` | Nuit dans les deux thèmes, « Écrivez-lui » se lève derrière les fleurs |

## Images

- Vraies photos libres (Unsplash, Pexels), jamais de paysage dessiné en code. Auteur et licence dans `CREDITS.md`.
- `scripts/plans.py` découpe les photos en plans détourés et les met aux bleus de Merly, version jour et version nuit. `scripts/creux.blender.py` rend la séquence 3D. Les commandes sont en tête de chaque fichier.
- Originaux dans `public/images/assets/`, fichiers servis dans `web/public/images/` (version `-s` sous 900 px).

## Hero

- Une promesse, une action, une image. Le texte s'affiche avant toute animation.
- La conversation d'exemple est du vrai texte HTML, pas une image, et reste lisible à 360 px.
- Ne pas copier l'interface ni le logo de WhatsApp ; ne pas laisser croire à un partenariat.

## Mouvement

- GSAP et ScrollTrigger, importés depuis `_landing/gsap.ts`, sont la seule bibliothèque de mouvement. L'arrivée du hero est en CSS, pour ne pas attendre le JavaScript.
- `data-motion="off"` (réglage de l'appareil ou bouton de la barre) : page courte, sans scène épinglée, tout le contenu visible.
- Le défilement reste celui du navigateur. Une seule scène épinglée, en `position: sticky`.
- `transform` et `opacity` seulement. Pas de curseur personnalisé, pas de son.

## Mise en page

- Bureau : 12 colonnes, gouttières de 24 px, contenu jusqu'à 1200 px. Mobile : une colonne, marges de 20 px.
- De 360 à 1920 px sans défilement horizontal.
- Navigation courte : logo, 2 ou 3 liens, l'action. Au clavier : Échap ferme le menu et rend le focus au bouton.

## Référencement et qualité

- `lang="fr"`, un seul `<h1>`, titre et description uniques, image Open Graph avec le logo.
- Page statique, images avec dimensions, polices locales. Viser LCP < 2,5 s et CLS < 0,1.
- Pas de traceur sans accord.
