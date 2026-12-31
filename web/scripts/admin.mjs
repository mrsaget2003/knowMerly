// Crée le compte du tableau de bord, ou change son mot de passe : npm run admin
// L'adresse doit être dans ADMIN_EMAILS. Le mot de passe se tape ici et ne s'affiche pas.
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { adresses, creerAuth, definirMotDePasse } from "../app/admin/_lib/auth.ts";
import { ouvrir } from "../app/admin/_lib/pool.ts";

const { DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, ADMIN_EMAILS } = process.env;
const manque = Object.entries({ DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL, ADMIN_EMAILS }).filter(([, v]) => !v?.trim()).map(([nom]) => nom);
if (manque.length) {
  console.error(`À remplir dans web/.env.local : ${manque.join(", ")}`);
  process.exit(1);
}

let muet = false;
const sortie = new Writable({ write: (texte, _, suite) => { if (!muet) process.stdout.write(texte); suite(); } });
const clavier = createInterface({ input: process.stdin, output: sortie, terminal: true });
const lignes = clavier[Symbol.asyncIterator]();
const demander = async (question, cache = false) => {
  process.stdout.write(question);
  muet = cache;
  const { value, done } = await lignes.next();
  muet = false;
  if (cache) process.stdout.write("\n");
  if (done) throw new Error("Annulé, rien n'a changé.");
  return value;
};

const pool = ouvrir(DATABASE_URL, 1);
try {
  const admins = adresses(ADMIN_EMAILS);
  const adresse = admins.length === 1 ? admins[0] : (await demander("Adresse e-mail : ")).trim().toLowerCase();
  if (!admins.includes(adresse)) throw new Error("Cette adresse n'est pas dans ADMIN_EMAILS.");
  const passe = await demander(`Mot de passe pour ${adresse}, 12 caractères au moins : `, true);
  if ((await demander("Encore une fois : ", true)) !== passe) throw new Error("Les deux mots de passe sont différents.");
  await definirMotDePasse(creerAuth({ pool, secret: BETTER_AUTH_SECRET.trim(), url: BETTER_AUTH_URL.trim() }), adresse, passe);
  console.log("C'est fait. Connectez-vous sur /admin.");
} catch (erreur) {
  const absent = erreur.code === "42P01" || erreur.code === "3F000";
  console.error(absent ? "Les tables manquent : lancez d'abord le serveur Rust une fois, il les crée." : erreur.message);
  process.exitCode = 1;
} finally {
  clavier.close();
  await pool.end();
}
