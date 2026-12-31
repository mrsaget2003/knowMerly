// node --test backend/appscript/code.test.mjs : le script tourne avec de faux services Google.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("./Code.gs", import.meta.url), "utf8");
const plat = (v) => JSON.parse(JSON.stringify(v));

const lire = (nom) => readFileSync(new URL(`./${nom}`, import.meta.url), "utf8");

/** Comme HtmlService : le modèle devient du code, et ses propriétés deviennent des variables. */
function modele(nom, ctx) {
  const t = {};
  const morceaux = lire(`${nom}.html`).split(/<\?([\s\S]*?)\?>/);
  const code = morceaux.map((m, i) => (i % 2 === 0 ? `sortie += ${JSON.stringify(m)};` : m.startsWith("!=") ? `sortie += (${m.slice(2)});` : m.startsWith("=") ? `sortie += html_(${m.slice(1)});` : `${m};`));
  t.evaluate = () => {
    const { evaluate, ...variables } = t;
    const contenu = vm.runInContext(`(({ ${Object.keys(variables)} }) => { let sortie = ""; ${code.join("\n")} return sortie; })`, ctx)(variables);
    return { getContent: () => contenu };
  };
  return t;
}

function monde({ visiteur = "", compte = "moi@exemple.test" } = {}) {
  const m = { props: {}, drive: [], demandes: [], feuilles: {}, mails: [], logs: [], triggers: [], cache: {}, visiteur, verrou: false };
  const feuille = (nom) => {
    const rows = (m.feuilles[nom] = []);
    return {
      getLastRow: () => rows.length,
      setFrozenRows() {},
      deleteRow: (n) => rows.splice(n - 1, 1),
      deleteRows: (n, k) => rows.splice(n - 1, k),
      getRange: (r, c, h, w) => ({
        // Comme Sheets : l'apostrophe de tête disparaît, un = de tête devient une formule.
        setValues: (v) => v.forEach((l, i) => { assert.equal(l.length, w); l.forEach((x, j) => { (rows[r - 1 + i] ??= [])[c - 1 + j] = typeof x === "string" && x[0] === "'" ? x.slice(1) : typeof x === "string" && x[0] === "=" ? "#FORMULE" : x; }); }),
        getValues: () => rows.slice(r - 1, r - 1 + h).map((l) => l.slice(c - 1, c - 1 + w)),
      }),
    };
  };
  const tabs = {};
  const classeur = { getId: () => "s1", getUrl: () => "url", setSpreadsheetTimeZone() {}, getSheetByName: (n) => tabs[n] ?? null, insertSheet: (n) => (tabs[n] = feuille(n)) };
  const log = (...a) => m.logs.push(a.join(" "));
  let uuid = 0;
  const ctx = vm.createContext({
    console: { log, warn: log, error: log },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ t, setMimeType() { return this; } }) },
    HtmlService: { createTemplateFromFile: (f) => modele(f, ctx), createHtmlOutputFromFile: (f) => ({ page: f, setTitle() { return this; }, addMetaTag() { return this; } }) },
    Session: { getActiveUser: () => ({ getEmail: () => m.visiteur }), getEffectiveUser: () => ({ getEmail: () => m.executant ?? compte }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => m.props[k] ?? null, setProperty: (k, v) => (m.props[k] = v) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => m.cache[k] ?? null, put: (k, v) => (m.cache[k] = v) }) },
    LockService: { getScriptLock: () => ({ waitLock() { assert.equal(m.verrou, false, "verrou imbriqué"); m.verrou = true; }, releaseLock() { m.verrou = false; } }) },
    SpreadsheetApp: { create: () => classeur, openById: () => classeur, flush() {} },
    ScriptApp: { getProjectTriggers: () => m.triggers, newTrigger: (f) => ({ timeBased() { return this; }, everyDays() { return this; }, onMonthDay(j) { this.jour = j; return this; }, atHour() { return this; }, create: () => m.triggers.push({ getHandlerFunction: () => f }) }) },
    UrlFetchApp: { fetch: (url, options) => { m.demandes.push({ url, options }); return { getResponseCode: () => m.site?.code ?? 200, getContentText: () => m.site?.texte ?? "" }; } },
    // Comme Drive avec la permission drive.file : seulement les fichiers créés par le script.
    Drive: { Files: {
      create: (f, blob) => { const id = `f${m.drive.length + 1}`; m.drive.push({ ...plat(f), id, trashed: false, contenu: blob?.octets }); return { id }; },
      list: ({ q }) => { const parent = /'([^']+)' in parents/.exec(q)?.[1]; const nom = /name = '([^']+)'/.exec(q)?.[1]; return { files: m.drive.filter((f) => !f.trashed && (parent ? f.parents?.includes(parent) : f.name === nom)).reverse() }; },
      update: (f, id) => Object.assign(m.drive.find((x) => x.id === id), plat(f)),
    } },
    MailApp: { sendEmail: (x) => { if (m.panneMail) throw new Error("quota"); m.mails.push(x); }, getRemainingDailyQuota: () => m.quota ?? 100 },
    Utilities: { base64Decode: (t) => Buffer.from(t, "base64"), newBlob: (octets, type, nom) => ({ octets, type, nom }), getUuid: () => `id-${++uuid}`, formatDate: (d, tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d) },
  });
  vm.runInContext(source, ctx);
  m.visiteur = compte;
  ctx.installer();
  m.visiteur = visiteur;
  m.poster = (o) => JSON.parse(ctx.doPost({ postData: { contents: typeof o === "string" ? o : JSON.stringify(o) } }).t);
  m.ctx = ctx;
  return m;
}
const personne = { type: "demande", prenom: "Ana", nom: "Test", occupation: "J’étudie", precision: "", envies: ["Être écouté"], email: "ana@exemple.test", whatsapp: "", majeur: true, site: "" };

test("une demande est enregistrée et notifiée", () => {
  const m = monde();
  assert.deepEqual(m.poster(personne), { ok: true });
  assert.equal(m.feuilles.Demandes.length, 2);
  assert.equal(m.feuilles.Demandes[1][8], "nouveau");
  assert.equal(m.mails[0].to, "moi@exemple.test");
  assert.equal(m.mails[0].replyTo, "ana@exemple.test");
});

test("un e-mail de notification en échec ne perd pas la demande", () => {
  const m = monde();
  m.panneMail = true;
  assert.equal(m.poster(personne).ok, true);
  assert.equal(m.feuilles.Demandes.length, 2);
});

test("les entrées invalides sont refusées", () => {
  const m = monde();
  for (const c of ["", "{", "null", "[]", { type: "constructor" }, { type: "donnees" }, { type: "question", question: "Bonjour" }, { ...personne, email: "x" }, { ...personne, email: "a@b.co,c@d.co" }, { ...personne, prenom: 3 }, { ...personne, majeur: false }, { ...personne, majeur: "oui" }, { ...personne, whatsapp: "34567890" }, { ...personne, whatsapp: "+509 abc" }, "x".repeat(9000)]) assert.equal(m.poster(c).ok, false);
  assert.equal(m.feuilles.Demandes.length, 1);
});

test("le piège à robots n'enregistre rien", () => {
  const m = monde();
  assert.equal(m.poster({ ...personne, site: "http://spam" }).ok, true);
  assert.equal(m.feuilles.Demandes.length, 1);
  assert.equal(m.mails.length, 0);
});

test("aucune formule ne passe dans le tableur", () => {
  const m = monde();
  m.poster({ ...personne, prenom: '=IMPORTXML("http://x")', nom: "\n=1+1", precision: "+509" });
  assert.ok(!m.feuilles.Demandes.flat().includes("#FORMULE"));
  assert.equal(m.feuilles.Demandes[1][3], "=1+1");
});

test("la limite arrête les demandes en rafale", () => {
  const m = monde();
  const r = Array.from({ length: 21 }, () => m.poster(personne));
  assert.equal(r.filter((x) => x.ok).length, 20);
  assert.equal(r[20].erreur, "trop");
});

test("les mesures ne gardent que ce qui est prévu", () => {
  const m = monde();
  assert.equal(m.poster({ type: "mesure", ecran: "mobile", pages: { "/": { page: 2, pirate: 9, musique: 9999 }, "/admin": { page: 1 } } }).ok, true);
  assert.deepEqual(m.feuilles.Mesures.slice(1).map((l) => l.slice(1)), [["/", "mobile", "page", 2], ["/", "mobile", "musique", 50]]);
  assert.equal(m.poster({ type: "mesure", ecran: "montre", pages: { "/": { page: 1 } } }).ok, false);
  assert.equal(m.poster({ type: "mesure", ecran: "mobile", pages: { "/": { page: "NaN" } } }).ok, false);
});

test("le tableau de bord est réservé au propriétaire", () => {
  for (const visiteur of ["", "autre@exemple.test"]) {
    const m = monde({ visiteur });
    m.poster(personne);
    assert.equal(m.ctx.doGet().page, undefined);
    for (const appel of [() => m.ctx.donnees(30), () => m.ctx.suivre("id-1", "accepté", ""), () => m.ctx.effacer("id-1"), () => m.ctx.installer()]) assert.throws(appel, /refusé/);
  }
});

test("déployé « en tant qu'utilisateur », seuls le propriétaire et les comptes de ADMINS entrent", () => {
  const m = monde();
  m.poster(personne);
  m.props.ADMINS = " Deux@exemple.test, trois@exemple.test ";
  const ouvrir = (compte) => {
    // Dans ce mode, le script s'exécute avec le compte du visiteur.
    m.visiteur = m.executant = compte;
    return m.ctx.doGet().page;
  };
  for (const compte of ["moi@exemple.test", "deux@exemple.test", "trois@exemple.test"]) {
    assert.equal(ouvrir(compte), "Dashboard", compte);
    assert.equal(m.ctx.donnees(30).total, 1);
  }
  for (const compte of ["", "autre@exemple.test", "exemple.test"]) {
    assert.equal(ouvrir(compte), undefined, compte);
    for (const action of [() => m.ctx.donnees(30), () => m.ctx.suivre("id-1", "accepté", ""), () => m.ctx.effacer("id-1"), () => m.ctx.installer()]) assert.throws(action, /Accès refusé/);
  }
  // Un invité ne devient pas propriétaire.
  ouvrir("deux@exemple.test");
  assert.throws(() => m.ctx.installer(), /Accès refusé/);
});

test("le propriétaire suit, note et efface une demande", () => {
  const m = monde({ visiteur: "moi@exemple.test" });
  assert.equal(m.ctx.doGet().page, "Dashboard");
  m.poster(personne);
  m.poster({ ...personne, prenom: "Bo", email: "bo@exemple.test" });
  m.poster({ type: "mesure", ecran: "bureau", pages: { "/": { page: 3, "acces-ouvert": 1 } } });
  let d = plat(m.ctx.donnees(7));
  assert.equal(d.parJour.length, 7);
  assert.equal(d.parJour[6][1], 3);
  assert.deepEqual([d.nouvelles, d.total, d.demandes[0].prenom], [2, 2, "Bo"]);
  m.ctx.suivre("id-1", "accepté", "=note");
  assert.throws(() => m.ctx.suivre("id-1", "autre", ""));
  m.ctx.effacer("id-2");
  d = plat(m.ctx.donnees(7));
  assert.deepEqual([d.nouvelles, d.demandes[0].statut, d.demandes[0].notes], [0, "accepté", "=note"]);
  assert.throws(() => m.ctx.effacer("id-2"), /introuvable/);
});

test("la même adresse met à jour la demande, sans toucher au suivi", () => {
  const m = monde({ visiteur: "moi@exemple.test" });
  m.poster({ ...personne, whatsapp: "+509 3456 7890" });
  m.poster({ ...personne, email: "bo@exemple.test" });
  m.ctx.suivre("id-1", "en attente", "à rappeler");
  assert.deepEqual(m.poster({ ...personne, prenom: "Anna", email: "ANA@exemple.test" }), { ok: true });
  const [d] = plat(m.ctx.donnees(30)).demandes.filter((x) => x.id === "id-1");
  assert.equal(m.feuilles.Demandes.length, 3);
  assert.deepEqual([d.prenom, d.statut, d.notes, d.whatsapp], ["Anna", "en attente", "à rappeler", "+50934567890"]);
  assert.match(m.mails.at(-1).subject, /^Demande renvoyée/);
});

test("une demande acceptée ne peut plus être modifiée du dehors", () => {
  const m = monde({ visiteur: "moi@exemple.test" });
  m.poster({ ...personne, whatsapp: "+50934567890" });
  m.ctx.suivre("id-1", "accepté", "");
  const avant = plat(m.feuilles.Demandes);
  assert.deepEqual(m.poster({ ...personne, whatsapp: "+50999999999" }), { ok: true });
  assert.deepEqual(plat(m.feuilles.Demandes), avant);
  assert.match(m.mails.at(-1).body, /pas été modifiée/);
});

test("la confirmation part une fois, sans rien de saisi, et jamais d'un compte privé", () => {
  const pour = (m) => m.mails.filter((x) => x.to === "ana@exemple.test");
  const prive = monde();
  prive.poster(personne);
  assert.equal(pour(prive).length, 0);
  const m = monde({ compte: "knowmerly@gmail.com" });
  m.poster({ ...personne, prenom: "http://spam" });
  m.poster(personne);
  assert.equal(pour(m).length, 1);
  assert.ok(!JSON.stringify(pour(m)).includes("spam"));
  const plein = monde({ compte: "knowmerly@gmail.com" });
  plein.quota = 20;
  plein.poster(personne);
  assert.deepEqual(plein.mails.map((x) => x.to), ["knowmerly@gmail.com"]);
});

test("les réponses du chatbot sont comptées", () => {
  const m = monde({ visiteur: "moi@exemple.test" });
  m.poster({ type: "mesure", ecran: "mobile", pages: { "/": { reponse: 4, "reponse-panne": 1, "reponse-limite": 2 } } });
  assert.deepEqual(plat(m.ctx.donnees(7)).evenements, { reponse: 4, "reponse-panne": 1, "reponse-limite": 2 });
});

test("la période se compare à la précédente, seulement si elle est complète", () => {
  const m = monde({ visiteur: "moi@exemple.test" });
  const il_y_a = (n) => new Date(Date.now() - n * 86400000);
  m.feuilles.Mesures.push([il_y_a(8), "/", "mobile", "page", 5], [il_y_a(8), "/", "mobile", "reponse-panne", 9], [il_y_a(0), "/", "mobile", "question", 2], [il_y_a(0), "/", "mobile", "reponse", 2]);
  assert.equal(m.ctx.donnees(7).avant, null);
  m.feuilles.Mesures.push([il_y_a(20), "/", "mobile", "page", 1]);
  const d = plat(m.ctx.donnees(7));
  assert.equal(d.avant.length, 7);
  assert.equal(d.avant.reduce((s, j) => s + j[1], 0), 5);
  assert.deepEqual(d.parJour[6].slice(1), [0, 2, 0]);
  assert.deepEqual([d.evenements, d.sante, d.pages, d.tableur], [{ question: 2, reponse: 2 }, { reponse: 2 }, {}, "url"]);
  assert.deepEqual(plat(m.ctx.donnees(30)).sante, { reponse: 2 });
  assert.deepEqual([m.ctx.donnees(365).avant, m.ctx.donnees(365).parJour.length], [null, 365]);
});

test("le nettoyage garde les demandes acceptées et ce qui est récent", () => {
  const m = monde();
  const vieux = new Date(Date.now() - 400 * 86400000);
  const ligne = (id, date, statut) => [id, date, "", "", "", "", "", "", statut, ""];
  m.feuilles.Demandes.push(ligne("a", vieux, "refusé"), ligne("b", vieux, "accepté"), ligne("c", vieux, "nouveau"), ligne("d", vieux, "nouveau"), ligne("e", new Date(), "nouveau"));
  m.feuilles.Mesures.push([vieux, "/", "mobile", "page", 1], [new Date(), "/", "mobile", "page", 1]);
  m.ctx.nettoyer();
  assert.deepEqual(m.feuilles.Demandes.slice(1).map((l) => l[0]), ["b", "e"]);
  assert.equal(m.feuilles.Mesures.length, 2);
});

test("installer peut être relancé", () => {
  const m = monde({ visiteur: "moi@exemple.test" });
  m.poster(personne);
  m.ctx.installer();
  assert.equal(m.feuilles.Demandes.length, 2);
  assert.equal(m.triggers.length, 2);
});

test("une valeur changée en date ou en nombre par Sheets n'empêche pas l'affichage", () => {
  const m = monde({ visiteur: "moi@exemple.test" });
  m.poster(personne);
  m.feuilles.Demandes[1][5] = new Date("2026-01-01");
  m.feuilles.Demandes[1][3] = 42;
  const [d] = plat(m.ctx.donnees(30)).demandes;
  assert.equal(d.nom, "42");
  assert.equal(typeof d.precision, "string");
  assert.match(d.date, /^\d{4}-\d\d-\d\d$/);
});

test("les e-mails sont sobres, lisibles sans images et signés par une personne", () => {
  const m = monde({ compte: "knowmerly@gmail.com" });
  m.poster(personne);
  assert.equal(m.mails.length, 2);
  for (const mail of m.mails) {
    // Gmail retire un SVG, et une adresse d'image dirait quand l'e-mail est ouvert : l'image voyage avec lui.
    assert.deepEqual(mail.htmlBody.match(/<img [^>]*src="[^"]*"/g).map((i) => i.split("src=")[1]), ['"cid:logo"']);
    assert.doesNotMatch(mail.htmlBody, /<svg|<script|url\(/);
    const { octets, type } = mail.inlineImages.logo;
    assert.equal(type, "image/png");
    assert.equal(octets.subarray(1, 4).toString(), "PNG");
    assert.ok(octets.length < 10000);
    // Si la messagerie bloque les images, le nom reste lisible.
    assert.match(mail.htmlBody, /alt="Merly"/);
    // Lecteurs d'écran : langue sur <html> et sur le contenu, un seul titre, tableaux de mise en page signalés.
    assert.equal(mail.htmlBody.match(/lang="fr" dir="ltr"/g).length, 2);
    assert.equal(mail.htmlBody.match(/<h1/g).length, 1);
    assert.equal(mail.htmlBody.match(/<table/g).length, mail.htmlBody.match(/<table role="presentation"/g).length);
    assert.match(mail.htmlBody, /prefers-color-scheme:dark/);
    assert.ok(mail.body.length > 100);
    assert.ok(mail.subject.length <= 50, mail.subject);
    assert.doesNotMatch(mail.subject, /^Merly :/);
  }
  const confirmation = m.mails.find((x) => x.to === "ana@exemple.test");
  // Les deux versions disent la même chose.
  for (const version of [confirmation.htmlBody, confirmation.body]) {
    for (const mot of ["bien reçu", "effacer", "WhatsApp", "Le créateur de Merly"]) assert.ok(version.includes(mot), mot);
  }
  assert.equal(confirmation.replyTo, "knowmerly@gmail.com");
});

test("ce qu'un visiteur écrit n'est jamais du HTML dans l'e-mail du créateur", () => {
  const m = monde();
  m.poster({ ...personne, prenom: '<a href="http://x">', nom: "O'Neil & Co", precision: "<img src=x>", envies: ["<b>"], whatsapp: "+50934567890" });
  const { htmlBody } = m.mails[0];
  assert.doesNotMatch(htmlBody, /<a href="http:\/\/x|<img src=x|<b>/);
  for (const mot of ["&lt;a href=&quot;http://x&quot;&gt;", "O&#39;Neil &amp; Co", "&lt;img src=x&gt;", "+50934567890", "mailto:ana%40exemple.test"]) assert.ok(htmlBody.includes(mot), mot);
});

test("l'essai des e-mails n'écrit qu'au propriétaire", () => {
  const m = monde({ visiteur: "moi@exemple.test" });
  m.ctx.essayerCourriels();
  assert.deepEqual(m.mails.map((x) => x.to), ["moi@exemple.test", "moi@exemple.test"]);
  assert.equal(m.feuilles.Demandes.length, 1);
  m.visiteur = "autre@exemple.test";
  assert.throws(() => m.ctx.essayerCourriels(), /Accès refusé/);
});

test("le compte par statut porte sur toutes les demandes", () => {
  const m = monde({ visiteur: "moi@exemple.test" });
  for (let i = 0; i < 205; i++) m.feuilles.Demandes.push([`x${i}`, new Date(), "", "", "", "", "", `${i}@exemple.test`, i < 3 ? "accepté" : "en attente", "", ""]);
  const d = plat(m.ctx.donnees(7));
  assert.equal(d.demandes.length, 200);
  assert.deepEqual(d.comptes, { nouveau: 0, "en attente": 202, "contacté": 0, "accepté": 3, "refusé": 0 });
});

test("la mise en page des e-mails est dans Email.html, pas dans le script", () => {
  assert.doesNotMatch(source, /<table|<td|<style/);
  const modele = lire("Email.html");
  assert.match(modele, /<table role="presentation"/);
  // « <?= » protégerait aussi l'adresse mailto: à sa façon. Tout passe par html_ ou phrase, sans exception.
  for (const [, code] of modele.matchAll(/<\?!=([\s\S]*?)\?>/g)) assert.match(code.trim(), /^(html_|phrase|police|trait)\b/, code);
  assert.doesNotMatch(modele, /<\?=/);
});

const copie = (livres = [{ drive_id: "a", title: "Été" }]) => ({ code: 200, texte: JSON.stringify({ version: 1, livres, resumes: [], reglages: [] }) });
const copies = (m) => m.drive.filter((f) => f.parents && !f.trashed);

test("la sauvegarde du mois va dans un seul dossier du Drive", () => {
  const m = monde();
  assert.deepEqual(m.triggers.map((t) => t.getHandlerFunction()), ["nettoyer", "sauvegarder"]);
  m.props.SAUVEGARDE_CLE = "cle-de-test";
  m.site = copie();
  m.ctx.sauvegarder();
  // Le même jour, la nouvelle copie remplace la première.
  m.ctx.sauvegarder();
  assert.equal(m.drive.filter((f) => f.mimeType.endsWith("folder")).length, 1);
  assert.equal(copies(m).length, 1);
  assert.match(copies(m)[0].name, /^merly-\d{4}-\d\d-\d\d\.json$/);
  assert.equal(copies(m)[0].contenu, m.site.texte);
  assert.match(m.demandes[0].url, /^https:.*\/api\/sauvegarde$/);
  assert.equal(m.demandes[0].options.headers.Authorization, "Bearer cle-de-test");
  assert.equal(m.mails.length, 0);
});

test("seules les 12 dernières sauvegardes restent, et rien d'autre n'est touché", () => {
  const m = monde();
  m.props.SAUVEGARDE_CLE = "cle-de-test";
  m.site = copie();
  m.ctx.sauvegarder();
  const dossier = m.drive[0].id;
  for (let i = 1; i <= 12; i++) m.drive.push({ id: `v${i}`, name: `merly-2020-${String(i).padStart(2, "0")}-01.json`, parents: [dossier], trashed: false });
  m.drive.push({ id: "perso", name: "mes notes.txt", parents: [dossier], trashed: false });
  m.ctx.sauvegarder();
  const noms = copies(m).map((f) => f.name);
  assert.equal(noms.filter((n) => n.startsWith("merly-")).length, 12);
  assert.ok(!noms.includes("merly-2020-01-01.json"));
  assert.ok(noms.includes("merly-2020-12-01.json"));
  assert.ok(noms.includes("mes notes.txt"));
});

test("une sauvegarde ratée se dit par e-mail et garde les anciennes copies", () => {
  for (const [cle, site] of [[undefined, copie()], ["cle-de-test", { code: 401, texte: "" }], ["cle-de-test", { code: 200, texte: "<html>" }], ["cle-de-test", copie([])], ["cle-de-test", { code: 200, texte: "null" }]]) {
    const m = monde();
    if (cle) m.props.SAUVEGARDE_CLE = cle;
    m.site = site;
    assert.throws(() => m.ctx.sauvegarder());
    assert.equal(m.mails.length, 1);
    assert.equal(m.mails[0].to, "moi@exemple.test");
    assert.equal(copies(m).length, 0);
    assert.doesNotMatch(JSON.stringify([m.mails, m.logs]), /cle-de-test/);
  }
});
