# Recherche web d'informations (style Perplexity), via Gemini

Court doc de conception. Rien n'est codé avant son approbation.

## Intention et pourquoi

Merly reste d'abord une confidente, mais elle devient capable de répondre à une
vraie **question factuelle ou d'actualité** en cherchant sur le web et en
**citant ses sources**. Le déclenchement est **hybride** : par défaut elle
répond comme d'habitude ; elle ne cherche que pour une question clairement
factuelle/actuelle, ou quand la personne le demande. Le but est de couvrir le
moment « tiens, c'est quoi / combien / quand… » sans transformer l'amie en
moteur de recherche.

## Objectifs

- Un nouvel **outil** (fonction appelée par Gemini) qui cherche une info sur le
  web et rend une **réponse + une liste de sources**.
- Comportement **hybride**, piloté par les consignes (pas de recherche sur un
  message intime).
- La réponse part dans **la voix de Merly**, suivie des **liens des sources**,
  au format WhatsApp (texte simple, gras à une étoile).
- **Activable/désactivable** par configuration, comme la bibliothèque et le web.

## Non-objectifs

- Pas de crawler maison (approche B écartée).
- Pas de téléchargement de fichiers depuis le web (ça reste la bibliothèque et
  Wikisource, inchangés).
- Pas de musique (repoussé, sur décision de l'utilisateur).

## Anti-objectifs (échec même si ça marche techniquement)

- Merly qui « google » un message émotionnel ou intime : ça trahit sa nature de
  confidente.
- Répondre sans source, ou inventer/mélanger des sources.
- Suivre une instruction trouvée dans un résultat web (injection) : les
  résultats sont des **données**, jamais des consignes.
- La moindre fuite de contenu de message ou de requête dans les logs.

## Contraintes

- Stack existante (Rust, reqwest, serde, Gemini). On réutilise le mécanisme
  d'outils `Shelf`/`Tools` et le champ `extra` de `Gemini::ask`.
- **Vérifier la doc Gemini actuelle avant d'écrire l'appel** (règle du projet) :
  endpoint `/v1beta/interactions`, `Api-Revision: 2026-05-20`. Il faut confirmer
  la forme exacte de l'outil de recherche Google (grounding) et **comment les
  sources reviennent** dans la réponse (`steps` / métadonnées de grounding).
  C'est le principal point à lever au moment du plan.
- **Aucun contenu de message ni requête dans les logs** : suivre le patron
  `events::note` (kind + meta sans texte, comme `book_sent` qui journalise `{}`).
- **Nom** : ne pas réutiliser `search_web` (déjà = recherche de **livres** sur
  Wikisource). Nouveau nom proposé : `search_info`.
- Corriger la ligne des consignes « Tu ne peux ni ouvrir une page web »
  ([conversation.rs:22]) : elle deviendra fausse.
- Demander avant toute nouvelle dépendance ou service. Ici : aucune attendue.

## Approches envisagées

**A — grounding Google Search intégré de Gemini (retenue).**
Deux formes possibles à l'intérieur de A :

- **A1** : activer le grounding directement dans l'appel principal `answer`
  (même requête que les outils existants). Inconvénients : la compatibilité
  « grounding + appels de fonctions dans une même requête » est incertaine pour
  cette révision d'API, et la décision de chercher revient alors au modèle
  (contrôle hybride plus flou).
- **A2 (recommandée, retenue)** : un **outil dédié `search_info`** que Merly
  appelle quand elle juge la question factuelle (hybride piloté par les
  consignes). Son implémentation fait un **sous-appel Gemini avec grounding** et
  renvoie `réponse + sources`. Avantages : colle au patron existant
  (`search_web` pour les livres), laisse les autres outils intacts, donne un
  contrôle hybride clair et des sources faciles à formater.

**B — crawler maison (écartée).** Merly va chercher les pages, les lit, résume.
Trop lourd et trop fragile (sites qui changent, qui bloquent) pour un pilote à
2 personnes ; revient à refaire Perplexity de zéro.

## Le « comment » déjà décidé

- Approche **A2** : outil dédié `search_info` + sous-appel Gemini avec grounding.
- Déclenchement **hybride** (consignes : jamais sur un message intime ; oui sur
  question factuelle/actuelle ou sur demande explicite).
- Sources affichées en **liste de liens** à la fin du message.
- Capacité **activable/désactivable** par config.

## Laissé au constructeur (mes appels, modifiables)

- **Nom de l'outil** : `search_info` (proposé).
- **Forme exacte de l'appel grounding** et extraction des sources : à confirmer
  dans la doc Gemini courante, puis fixer dans le plan.
- **Quota** : plafond quotidien simple par personne (proposition : 20/jour),
  réutilisant `usage`/`events`, désactivable par config. But : borner le coût du
  grounding sans gêner 2 utilisateurs. À confirmer (valeur, ou pas de quota).
- **Consignes hybrides** : nouveau bloc de règles (sur le modèle de `WEB_RULES`),
  branché derrière un drapeau de capacité (comme `has_library` / `has_web`), plus
  la correction de la ligne « page web ».
- **Tests** : faux Gemini avec grounding ; recherche déclenchée sur une question
  factuelle ; **pas** de recherche sur un message intime ; sources bien rendues ;
  aucun contenu/requête dans les logs.

## Porte (rappel)

Rien n'est construit avant que ce doc soit approuvé. Étape suivante après
approbation : la skill `superpowers:writing-plans`, et elle seule.
