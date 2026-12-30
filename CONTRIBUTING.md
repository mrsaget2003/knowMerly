# Contribuer à Merly

Merly est un projet personnel. Toute personne qui veut l'aider à grandir est la bienvenue, **à titre bénévole** : code, design, relecture, tests, documentation ou idées.

## Avant tout : me contacter

Écrivez-moi avant de commencer, même pour une petite contribution :

- E-mail : [mrsaget2003.dev@gmail.com](mailto:mrsaget2003.dev@gmail.com)
- Portfolio : [mrsaget2003.netlify.app](https://mrsaget2003.netlify.app)

Dites-moi en quelques lignes qui vous êtes, ce que vous aimeriez faire et le temps dont vous disposez. Une pull request ouverte sans échange préalable peut être fermée.

## Ensuite

1. Nous choisissons ensemble une tâche.
2. Créez un fork, puis une branche : `feat/rappels`, `fix/webhook-hmac`, `docs/installation`.
3. Installez le projet en suivant le [README](README.md).
4. Lisez les [règles du projet](CLAUDE.md) et l'[architecture](docs/docs/TRD.md).
5. Ouvrez une pull request courte, sur un seul sujet, qui explique le pourquoi.

## Vérifications avant une pull request

API, à la racine :

```sh
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo test
# Avec un PostgreSQL de test (jamais la vraie base) :
DATABASE_URL=postgres://… cargo test -- --ignored
```

Site, dans `web/` :

```sh
npm run lint
npm run build
```

## Règles importantes

- Aucun secret dans Git : ni clé, ni `.env`, ni compte de service.
- Aucune vraie conversation ni aucun vrai numéro, y compris dans les tests, les captures et les issues.
- La réponse aux messages de détresse passe avant tout. Toute modification qui la touche doit être testée.
- Demandez avant d'ajouter une dépendance ou un service.
- Messages de commit : `feat: …`, `fix: …`, `docs: …`, `chore: …`.

## Bénévolat et droits

Les contributions ne sont pas rémunérées et ne créent ni contrat de travail ni part dans le projet.

Vous restez l'auteur de votre contribution. En la soumettant, vous confirmez avoir le droit de le faire et vous accordez à mrsaget2003 une autorisation gratuite, mondiale, non exclusive et définitive de l'utiliser, la modifier, la distribuer et l'intégrer à Merly, y compris dans une future version commerciale ou sous une autre licence.

Le projet est soumis à la [licence](LICENSE) et au [code de conduite](CODE_OF_CONDUCT.md). Pour une faille de sécurité, suivez [SECURITY.md](SECURITY.md).
