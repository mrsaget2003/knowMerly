// Remet une sauvegarde dans la base : npm run restaurer -- "janvier2027 - Livres.csv" "janvier2027 - Résumés.csv" "janvier2027 - Réglages.csv"
// Chaque onglet se télécharge dans Google Sheets : Fichier, Télécharger, CSV. N'ajoute que ce qui manque.
import { readFileSync } from "node:fs";
import { ouvrir } from "../app/admin/_lib/pool.ts";
import { lireOnglets, restaurer } from "../app/admin/_lib/sauvegarde.ts";

const fichiers = process.argv.slice(2);
if (!fichiers.length || !process.env.DATABASE_URL?.trim()) {
  console.error(fichiers.length ? "À remplir dans web/.env.local : DATABASE_URL" : 'Donnez les onglets téléchargés : npm run restaurer -- "janvier2027 - Livres.csv" "janvier2027 - Résumés.csv" "janvier2027 - Réglages.csv"');
  process.exit(1);
}
const pool = ouvrir(process.env.DATABASE_URL, 1);
try {
  const { livres, resumes, reglages } = await restaurer(pool, lireOnglets(fichiers.map((f) => readFileSync(f, "utf8"))));
  console.log(`Ajoutés : ${livres} livres, ${resumes} résumés, ${reglages} réglages. Ce qui existait déjà n'a pas changé.`);
} catch (erreur) {
  console.error(
    erreur.code === "42P01" ? "Les tables manquent : lancez d'abord le serveur Rust une fois, il les crée."
    : erreur.code === "23503" ? "Un résumé n'a pas son livre : donnez aussi l'onglet Livres du même mois. Rien n'a changé."
    : erreur.message,
  );
  process.exitCode = 1;
} finally {
  await pool.end();
}
