// Remet une sauvegarde dans la base : npm run restaurer -- chemin/merly-2027-01-01.json
// N'ajoute que ce qui manque. DATABASE_URL se lit dans web/.env.local.
import { readFileSync } from "node:fs";
import { ouvrir } from "../app/admin/_lib/pool.ts";
import { restaurer } from "../app/admin/_lib/sauvegarde.ts";

const [fichier] = process.argv.slice(2);
if (!fichier || !process.env.DATABASE_URL?.trim()) {
  console.error(fichier ? "À remplir dans web/.env.local : DATABASE_URL" : "Donnez le fichier : npm run restaurer -- merly-2027-01-01.json");
  process.exit(1);
}
const pool = ouvrir(process.env.DATABASE_URL, 1);
try {
  const { livres, resumes, reglages } = await restaurer(pool, JSON.parse(readFileSync(fichier, "utf8")));
  console.log(`Ajoutés : ${livres} livres, ${resumes} résumés, ${reglages} réglages. Ce qui existait déjà n'a pas changé.`);
} catch (erreur) {
  const absent = erreur.code === "42P01" && "Les tables manquent : lancez d'abord le serveur Rust une fois, il les crée.";
  console.error(absent || (erreur instanceof SyntaxError ? "Ce fichier n'est pas une sauvegarde de Merly." : erreur.message));
  process.exitCode = 1;
} finally {
  await pool.end();
}
