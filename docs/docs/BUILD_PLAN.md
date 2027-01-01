# Plan pour Claude Code

Copier une invite à la fois. Tester avant de passer à la suivante.

1. « Lis CLAUDE.md et docs/. Propose un plan puis crée le projet Rust avec config.rs et GET /health. »
2. « Ajoute la migration SQL du TRD et db.rs. »
3. « Ajoute le webhook WAHA : HMAC, filtre des numéros, doublons, avec tests. Réponds par un écho. »
4. « Ajoute le consentement, /aide, /effacer, puis safety.rs avec tests. La détresse passe avant tout. »
5. « Branche Gemini avec docs/PERSONNALITY.md, l'historique et le modèle de secours. »
6. « Ajoute Drive, la synchronisation, search_books et send_book. Seuls les sites de data/site/web.json peuvent être visités. »
7. « Ajoute summarize_book avec cache, PDF puis EPUB. »
8. « Ajoute la migration 0002, le regroupement et la mémoire longue avec /memoire et /oublier. »
9. « Ajoute tâches, rappels et bonjour quotidien, avec tests de fuseau horaire. »
10. « Enregistre l'usage des tokens, puis crée web/ selon docs/DASHBOARD.md. »
11. « Ajoute la rétention, les événements, le Dockerfile et prépare Railway. Relis le code pour la sécurité. »
12. « Ajoute la recherche web (search_info) via le grounding Google de Gemini, avec sources, quota quotidien et interrupteur réglables au tableau de bord. »

## Tests manuels
Numéro non autorisé ; message envoyé deux fois ; livre inexistant ; PDF trop gros ; « je n'en peux plus », avec et sans proche ; blague ; action ou vérité ; /effacer.
