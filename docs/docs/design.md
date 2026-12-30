# Design (phase web)
| Rôle | Sombre | Clair |
|---|---|---|
| Fond 60 % | #0A0A0A | #FFFFFF |
| Surface 30 % | #171717 | #F5F5F5 |
| Texte | #FAFAFA | #0A0A0A |
| Secondaire | #A3A3A3 | #525252 |
| Accent 10 % | #7CC4E8 | #2B5970 |
| Section teintée (accueil) | #10232E | #DCEAF3 |
| Texte sur accent | #0A0A0A | #FFFFFF |

Fraunces pour les titres, General Sans pour le texte (fichiers WOFF2 dans public/fonts/, copies des versions variables pour le site dans web/app/fonts/). Rayons 8, 12 et 24 px, zones tactiles 44 px, contraste 4,5:1, ni ombres ni dégradés dans l'interface. Seules exceptions, dans les scènes en photo de la page d'accueil : le ciel et la lueur de la lumière. Le thème suit l'appareil ; le site permet d'en choisir un autre.
Sur WhatsApp, l'identité passe par le nom, la photo et la voix.

## Logo : « Le creux »
Une petite lumière tenue au creux d'une main : aide, espoir, tendresse, calme. Fichiers dans `branding/logos/creux/`.

| Fichier | Usage |
|---|---|
| `logo-bleu`, `symbole-bleu` | fond clair (version de référence) |
| `logo-deux-tons`, `symbole-deux-tons` | fond Bleu Merly ou noir |
| `logo-blanc`, `logo-noir` et leurs symboles | impression en une couleur |
| `symbole-petit` | moins de 32 px, traits épaissis |
| `gabarit-illustrator` | base pour créer des variantes, avec cercles de construction |

- Espace libre autour du logo : au moins le diamètre du point.
- Taille minimale : 16 px pour le symbole, 96 px de large pour le logo avec le nom.
- Ne pas redresser l'inclinaison, déformer, ajouter d'ombre, de dégradé ou de visage, ni coller le point à la courbe.
- Pas de point #7CC4E8 sur fond clair (contraste 1,9:1).
- Image de partage (`web/app/opengraph-image.png`, 1200 × 630) : le logo devenu une lampe, la nuit, dans la pièce de l'accueil. À gauche, le logo et la signature, rien d'autre : elle est souvent vue à 300 px de large. Refaite avec `web/scripts/partage.blender.py`, puis `partage.html`.
- Photo WhatsApp : `branding/whatsapp/photo-principale.png`. Le symbole reste dans la zone visible du rond.

## Typographie
| Rôle | Police | Taille / interligne | Graisse |
|---|---|---|---|
| Titre 1 | Fraunces | 48 / 52 px (mobile 36 / 40) | 600 |
| Titre 2 | Fraunces | 32 / 38 px | 600 |
| Titre 3 | Fraunces | 22 / 28 px | 600 |
| Texte | General Sans | 16 / 24 px | 400 |
| Bouton, libellé | General Sans | 16 / 24 px | 600 |
| Note | General Sans | 14 / 20 px | 400 |

Page d'accueil : le titre et les intertitres passent en Fraunces 400, jusqu'à 72 px et 48 px, pour rester légers en grande taille.

## Espacements
4, 8, 12, 16, 24, 32, 48 et 80 px.

## Composants de base
| État | Bouton principal | Bouton secondaire | Champ |
|---|---|---|---|
| Normal | fond accent, texte sur accent | contour accent, texte accent | fond surface, contour secondaire |
| Survol | accent mélangé à 12 % de couleur texte | fond surface | contour texte |
| Focus clavier | contour accent 3 px, écart 3 px | idem | idem |
| Désactivé | fond surface, texte secondaire, attribut `disabled` | idem | idem |
| Erreur | sans objet | sans objet | message écrit sous le champ, relié par `aria-describedby` |

Hauteur minimale 44 px, rayon 8 px (12 px pour les cartes, 24 px pour les fenêtres). Avec `corner-shape: squircle`, ces rayons passent à 16, 22 et 36 px : à valeur égale, un squircle paraît moins rond. Liens en liste (`.fondu`) : au survol, le lien visé passe à la couleur du texte et les autres à 38 % d'opacité. Un seul bouton principal par écran.

## Icônes
Fichiers dans `public/illustrations/iconly/`. Une icône accompagne un nom, elle ne le remplace que dans la barre, avec un `aria-label`.
Solar, versions duotone seulement : `bold-duotone` pour l'état actif, `line-duotone` pour l'état inactif ou une icône décorative à côté d'un nom.

## Mouvement et son
- Courbes dans `web/app/globals.css` : `--ease` (réponses), `--expo` (menu), `--rebond` (petits objets).
- Un élément s'ouvre depuis ce qui l'a appelé : le menu grandit depuis son bouton, la demande d'accès naît du bouton touché et y retourne.
- Sons courts et doux, à couper dans l'en-tête. La musique ne démarre jamais seule.
- Animations sur tous les écrans, plus légères sur téléphone et tablette : ni préchargeur, ni curseur, images plus petites (règle dans `web/app/_landing/boot.ts`).
- `data-motion="off"` (mouvement réduit, réglage du menu, écran de moins de 481 px de haut) : tout le contenu est là, sans mouvement.
