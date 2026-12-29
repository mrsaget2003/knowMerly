# Sécurité

Merly traite des conversations personnelles. Merci de signaler toute faille en privé.

## Signaler une faille

**N'ouvrez pas d'issue publique.** Écrivez à [mrsaget2003.dev@gmail.com](mailto:mrsaget2003.dev@gmail.com) avec l'objet `[SECURITE] Merly` et :

- la partie touchée (API, site, webhook, base de données…) ;
- les étapes pour reproduire le problème ;
- ce qu'une personne malveillante pourrait en faire ;
- une correction possible, si vous en avez une.

N'envoyez ni vraie conversation, ni numéro, ni clé active.

Merly est maintenu par une seule personne, sur son temps libre : il n'y a pas de délai garanti ni de prime. Merci d'attendre la correction, ou un accord sur une date, avant de publier les détails.

## Version suivie

Seule la branche `main` reçoit des corrections.

## Ce qui nous intéresse en priorité

- Contournement de la signature du webhook ou de la liste des numéros autorisés.
- Accès aux messages, souvenirs, rappels ou identifiants d'une autre personne.
- Secret exposé dans le code, l'historique Git ou les logs.
- Instructions cachées dans un message ou un livre qui font agir Merly hors de ses limites.
- Tout ce qui empêcherait l'envoi du message d'aide en cas de détresse.

## Tests autorisés

Testez uniquement sur votre propre installation, avec vos propres comptes. Ne visez pas le service en ligne, ses utilisateurs, ni les services tiers (WhatsApp, Google, Supabase, Railway, Vercel).
