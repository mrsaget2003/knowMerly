// Demande une base PostgreSQL : TEST_DATABASE_URL=postgres://… npm test. Une base jetable est créée, puis supprimée.
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { getMigrations } from "better-auth/db/migration";
import pg from "pg";
import { creerAuth, definirMotDePasse } from "./auth.ts";
import * as requetes from "./requetes.ts";
import { compter, empreinteVisiteur } from "../../api/questions/quota.ts";
import { lireOnglets, repondre, restaurer, sauvegarder } from "./sauvegarde.ts";

const url = process.env.TEST_DATABASE_URL;
const nom = `merly_web_${process.pid}`;
const options = { skip: url ? false : "TEST_DATABASE_URL absente" };
const zone = "America/Port-au-Prince";
const admin = "admin@exemple.test";
const passe = "un mot de passe pour les tests";
let serveur, pool, auth;

before(async () => {
  if (!url) return;
  serveur = new pg.Client(url);
  await serveur.connect();
  await serveur.query(`create database ${nom}`);
  const base = new URL(url);
  base.pathname = `/${nom}`;
  pool = new pg.Pool({ connectionString: base.href });
  // « drop database … with (force) » peut couper une connexion encore en train de se fermer : sans écouteur, le test échoue au hasard.
  pool.on("connect", (client) => client.on("error", () => {}));
  const dossier = new URL("../../../../migrations/", import.meta.url);
  await pool.query("create table _sqlx_migrations (version bigint)");
  for (const fichier of readdirSync(dossier).sort()) await pool.query(readFileSync(new URL(fichier, dossier), "utf8"));
  auth = creerAuth({ pool, secret: "secret-de-test-assez-long-pour-better-auth-0123", url: "http://localhost:3000" });
});

after(async () => {
  if (!url) return;
  await pool.end();
  await serveur.query(`drop database ${nom} with (force)`);
  await serveur.end();
});

const appel = (chemin, corps, entetes = {}) =>
  auth.handler(new Request(`http://localhost:3000/api/auth${chemin}`, { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000", ...entetes }, body: JSON.stringify(corps) }));

test("la migration 0008 suffit à la version installée de Better Auth", options, async () => {
  const { toBeCreated, toBeAdded } = await getMigrations(auth.options);
  assert.deepEqual([toBeCreated, toBeAdded], [[], []]);
});

test("les inscriptions sont fermées", options, async () => {
  const r = await appel("/sign-up/email", { email: "x@exemple.test", password: passe, name: "X" });
  assert.ok(r.status >= 400, String(r.status));
  assert.equal((await pool.query('select count(*)::int n from web_auth."user"')).rows[0].n, 0);
});

test("le mot de passe se crée puis se change, et un changement ferme les sessions", options, async () => {
  await assert.rejects(definirMotDePasse(auth, admin, "court"), /12/);
  await definirMotDePasse(auth, admin, "un ancien mot de passe");
  const cookie = (await appel("/sign-in/email", { email: admin, password: "un ancien mot de passe" })).headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/i);
  const session = () => auth.api.getSession({ headers: new Headers({ cookie: cookie.split(";")[0] }) });
  assert.equal((await session()).user.email, admin);

  await definirMotDePasse(auth, admin, passe);
  assert.equal(await session(), null);
  assert.equal((await appel("/sign-in/email", { email: admin, password: "un ancien mot de passe" })).status, 401);
  assert.equal((await appel("/sign-in/email", { email: admin, password: passe })).status, 200);
  assert.equal((await pool.query('select count(*)::int n from web_auth."user"')).rows[0].n, 1);
});

test("les essais de mot de passe en rafale sont arrêtés", options, async () => {
  const codes = [];
  for (let i = 0; i < 8; i++) codes.push((await appel("/sign-in/email", { email: admin, password: "faux mot de passe" })).status);
  assert.equal(codes.at(-1), 429, codes.join(" "));
});

test("une base neuve ne fait échouer aucune page", options, async () => {
  assert.equal((await requetes.etat(pool)).statut, null);
  const usage = await requetes.usage(pool, zone);
  assert.equal(usage.jour.tokens, 0);
  assert.equal(usage.jours.length, 30);
  assert.equal((await requetes.bibliotheque(pool)).livres, 0);
  assert.deepEqual((await requetes.journal(pool, "", 1)).lignes, []);
  assert.deepEqual((await requetes.reglages(pool)).valeurs, {});
});

test("l'usage du jour suit le fuseau de la personne", options, async () => {
  const veille = `(date_trunc('day', now() at time zone '${zone}') - interval '1 minute') at time zone '${zone}'`;
  await pool.query(`insert into llm_usage (model, input_tokens, output_tokens, created_at) values ('m', 100, 20, now()), ('m', 1, 2, now()), ('m', 1000, 0, ${veille})`);
  await pool.query("insert into events (kind, chat_id, meta) values ('llm_error', '509@c.us', '{}'), ('quota_reached', null, '{\"model\":\"m\"}')");
  await requetes.enregistrer(pool, { daily_tokens: 500 });
  const u = await requetes.usage(pool, zone);
  assert.deepEqual(u.jour, { requetes: 2, tokens: 123, erreurs: 1, quotas: 1 });
  assert.equal(u.budget, 500);
  assert.equal(u.jours.at(-1).tokens, 123);
  assert.equal(u.jours.at(-2).tokens, 1000);
});

test("le journal ne rend jamais de numéro et se filtre par type", options, async () => {
  const tout = await requetes.journal(pool, "", 1);
  assert.equal(tout.total, 2);
  assert.ok(!JSON.stringify(tout).includes("509"));
  assert.deepEqual((await requetes.journal(pool, "quota_reached", 1)).lignes.map((l) => l.kind), ["quota_reached"]);
  assert.equal((await requetes.journal(pool, "' or 1=1", 1)).total, 0);
  // Avec deux personnes, ces lignes diraient qui a parlé, et de quoi.
  await pool.query("insert into events (kind) values ('crisis_detected'), ('consent_given'), ('message_received'), ('history_erased')");
  assert.equal((await requetes.journal(pool, "", 1)).total, tout.total);
  assert.equal((await requetes.journal(pool, "crisis_detected", 1)).total, 0);
});

test("une synchronisation demandée reste en cours jusqu'à la réponse du serveur", options, async () => {
  await pool.query("insert into books (drive_id, title, mime, source) values ('a', 'A', 'application/pdf', null), ('w', 'W', 'application/epub+zip', 'Wikisource')");
  await requetes.enregistrer(pool, { sync: true });
  let b = await requetes.bibliotheque(pool);
  assert.equal(b.livres, 1);
  assert.equal(b.enCours, true);
  await pool.query("insert into events (kind, meta, created_at) values ('library_synced', '{\"books\":1}', clock_timestamp())");
  b = await requetes.bibliotheque(pool);
  assert.equal(b.enCours, false);
  assert.equal(b.derniere.kind, "library_synced");
});

test("une valeur nulle retire le réglage, le serveur reprend la sienne", options, async () => {
  await requetes.enregistrer(pool, { paused: true, daily_tokens: null });
  assert.deepEqual((await requetes.reglages(pool)).valeurs, { paused: true });
});

test("la sauvegarde ne contient que les livres, les résumés et les réglages", options, async () => {
  await pool.query("insert into users (chat_id) values ('50912345678@c.us') on conflict do nothing");
  await pool.query("insert into messages (chat_id, role, content) values ('50912345678@c.us', 'user', 'un secret')");
  await pool.query("insert into summaries (drive_id, content) values ('w', 'Un résumé « à » garder')");
  await pool.query("insert into settings (key, value) values ('status', '{\"waha\":\"WORKING\"}'), ('sync', 'true') on conflict (key) do nothing");
  const copie = await sauvegarder(pool);
  assert.deepEqual(Object.keys(copie), ["version", "le", "livres", "resumes", "reglages"]);
  assert.deepEqual(copie.livres.map((l) => l.drive_id), ["a", "w"]);
  assert.equal(copie.resumes[0].content, "Un résumé « à » garder");
  assert.deepEqual(copie.reglages.map((r) => r.key), ["paused"]);
  assert.doesNotMatch(JSON.stringify(copie), /509|secret|WORKING/);
});

test("une sauvegarde relue remet ce qui manque, sans rien écraser", options, async () => {
  const copie = JSON.parse(JSON.stringify(await sauvegarder(pool)));
  await pool.query("delete from books where drive_id = 'w'");
  await pool.query("update books set title = 'Plus récent' where drive_id = 'a'");
  await pool.query("delete from settings where key = 'paused'");
  assert.deepEqual(await restaurer(pool, copie), { livres: 1, resumes: 1, reglages: 1 });
  const apres = await sauvegarder(pool);
  assert.deepEqual(apres.livres.map((l) => l.title), ["Plus récent", "W"]);
  assert.deepEqual([apres.livres[1], apres.resumes], [copie.livres[1], copie.resumes]);
  assert.deepEqual(await restaurer(pool, copie), { livres: 0, resumes: 0, reglages: 0 });
});

/** Comme Google Sheets : tout est du texte, et une case vide ne dit pas si elle valait null. */
const csv = (lignes) => {
  const colonnes = Object.keys(lignes[0]);
  const cases = lignes.map((l) => colonnes.map((c) => (c === "value" ? JSON.stringify(l[c]) : l[c] ?? "")));
  return [colonnes, ...cases].map((l) => l.map((v) => (/[",\n]/.test(v) ? `"${String(v).replaceAll('"', '""')}"` : v)).join(",")).join("\r\n");
};

test("les onglets téléchargés de Google Sheets se relisent à l'identique", options, async () => {
  await pool.query("update books set author = 'Dupont, \"Jo\"', size_bytes = 12345678901, modified_at = '2026-12-01' where drive_id = 'w'");
  await pool.query("update summaries set content = E'Ligne 1\nLigne « 2 », \"fin\"' where drive_id = 'w'");
  const copie = JSON.parse(JSON.stringify(await sauvegarder(pool)));
  // Dans le désordre : ce sont les colonnes qui disent quel onglet c'est.
  const relue = lireOnglets([csv(copie.reglages), "\ufeff" + csv(copie.resumes), csv(copie.livres)]);
  await pool.query("delete from books; delete from settings");
  assert.deepEqual(await restaurer(pool, relue), { livres: 2, resumes: 1, reglages: 1 });
  const apres = JSON.parse(JSON.stringify(await sauvegarder(pool)));
  assert.deepEqual({ ...apres, le: "" }, { ...copie, le: "" });
  assert.throws(() => lireOnglets(["a,b\r\n1,2"]), /sauvegarde de Merly/);
  assert.throws(() => lireOnglets([]), /sauvegarde de Merly/);
});

test("un fichier abîmé ne change rien", options, async () => {
  const avant = await sauvegarder(pool);
  await assert.rejects(restaurer(pool, { version: 2 }), /sauvegarde de Merly/);
  await assert.rejects(restaurer(pool, null), /sauvegarde de Merly/);
  await assert.rejects(restaurer(pool, { ...avant, livres: [{ drive_id: "n", title: "N", mime: "m" }], resumes: [{ drive_id: "absent", scope: "livre", content: "x" }] }));
  assert.deepEqual((await sauvegarder(pool)).livres, avant.livres);
});

test("la sauvegarde demande la bonne clé", options, async () => {
  const cle = "k".repeat(40);
  const demander = (entete, attendue = cle, base = pool) => repondre(new Request("http://site.test/api/sauvegarde", { headers: entete ? { authorization: entete } : {} }), attendue, base);
  for (const entete of [undefined, "", cle, "Bearer ", "Bearer x", `Bearer ${cle}x`]) assert.equal((await demander(entete)).status, 401, String(entete));
  // Une clé absente ou trop courte ferme la porte, même à qui la devine.
  assert.equal((await demander("Bearer ", "")).status, 503);
  assert.equal((await demander("Bearer court", "court")).status, 503);
  assert.equal((await demander(`Bearer ${cle}`, cle, null)).status, 503);
  const r = await demander(`Bearer ${cle}`, ` ${cle} `);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("cache-control"), /no-store/);
  assert.equal((await r.json()).livres.length, 2);
});

test("les personnes autorisées s'ajoutent et se retirent, sans montrer leur numéro", options, async () => {
  await requetes.autoriser(pool, { prenom: "Marie", numero: "50934567890" });
  await requetes.autoriser(pool, { prenom: "Marie L.", numero: "50934567890" });
  await pool.query("update access set chat_id = '333@lid'");
  const liste = await requetes.personnes(pool);
  assert.deepEqual(liste.map(({ prenom, fin, venue }) => ({ prenom, fin, venue })), [{ prenom: "Marie L.", fin: "7890", venue: true }]);
  assert.ok(!JSON.stringify(liste).includes("50934567890"));
  await requetes.retirer(pool, liste[0].id);
  assert.deepEqual(await requetes.personnes(pool), []);

  // Le site est publié avant que le serveur ait créé la table : la page Réglages doit tenir.
  await pool.query("alter table access rename to access_absente");
  assert.equal(await requetes.personnes(pool), null);
  await pool.query("alter table access_absente rename to access");
});

test("le quota du site se compte en base, par visiteur et en tout, sans garder d'adresse", options, async () => {
  const prendre = (cle, max, total) => compter(pool, cle, "2027-01-01", max, total);
  assert.deepEqual([await prendre("a", 2, 3), await prendre("a", 2, 3), await prendre("a", 2, 3)], [1, 0, null]);
  assert.deepEqual([await prendre("b", 2, 3), await prendre("c", 2, 3)], [1, null]);
  assert.equal(empreinteVisiteur("sel", "2027-01-01", "203.0.113.7").includes("203"), false);
  assert.notEqual(empreinteVisiteur("sel", "2027-01-01", "203.0.113.7"), empreinteVisiteur("sel", "2027-01-02", "203.0.113.7"));
});
