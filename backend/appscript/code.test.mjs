// node --test backend/appscript/code.test.mjs : le script tourne avec de faux services Google.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("./Code.gs", import.meta.url), "utf8");
const plat = (v) => JSON.parse(JSON.stringify(v));

function monde({ visiteur = "", gemini } = {}) {
  const m = { props: {}, feuilles: {}, mails: [], appels: [], logs: [], triggers: [], cache: {}, visiteur, verrou: false };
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
    HtmlService: { createHtmlOutputFromFile: (f) => ({ page: f, setTitle() { return this; }, addMetaTag() { return this; } }) },
    Session: { getActiveUser: () => ({ getEmail: () => m.visiteur }), getEffectiveUser: () => ({ getEmail: () => "moi@exemple.test" }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => m.props[k] ?? null, setProperty: (k, v) => (m.props[k] = v) }) },
    CacheService: { getScriptCache: () => ({ get: (k) => m.cache[k] ?? null, put: (k, v) => (m.cache[k] = v) }) },
    LockService: { getScriptLock: () => ({ waitLock() { assert.equal(m.verrou, false, "verrou imbriqué"); m.verrou = true; }, releaseLock() { m.verrou = false; } }) },
    SpreadsheetApp: { create: () => classeur, openById: () => classeur, flush() {} },
    ScriptApp: { getProjectTriggers: () => m.triggers, newTrigger: (f) => ({ timeBased() { return this; }, everyDays() { return this; }, atHour() { return this; }, create: () => m.triggers.push({ getHandlerFunction: () => f }) }) },
    MailApp: { sendEmail: (x) => { if (m.panneMail) throw new Error("quota"); m.mails.push(x); } },
    Utilities: { getUuid: () => `id-${++uuid}`, formatDate: (d, tz) => new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(d) },
    UrlFetchApp: { fetch: (url, o) => { m.appels.push([url, o]); const [code, body] = gemini ?? [200, { status: "completed", steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text: "Bonjour." }] }] }]; return { getResponseCode: () => code, getContentText: () => JSON.stringify(body) }; } },
  });
  vm.runInContext(source, ctx);
  m.visiteur = "moi@exemple.test";
  ctx.installer();
  m.visiteur = visiteur;
  m.poster = (o) => JSON.parse(ctx.doPost({ postData: { contents: typeof o === "string" ? o : JSON.stringify(o) } }).t);
  m.ctx = ctx;
  return m;
}
const personne = { type: "demande", prenom: "Ana", nom: "Test", occupation: "J’étudie", precision: "", envies: ["Être écouté"], email: "ana@exemple.test", site: "" };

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
  for (const c of ["", "{", "null", "[]", { type: "constructor" }, { type: "donnees" }, { ...personne, email: "x" }, { ...personne, email: "a@b.co,c@d.co" }, { ...personne, prenom: 3 }, "x".repeat(9000)]) assert.equal(m.poster(c).ok, false);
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

test("les limites arrêtent les demandes et les questions en rafale", () => {
  const m = monde();
  m.props.GEMINI_API_KEY = "k";
  const r = Array.from({ length: 21 }, () => m.poster(personne));
  assert.equal(r.filter((x) => x.ok).length, 20);
  assert.equal(r[20].erreur, "trop");
  Array.from({ length: 20 }, () => m.poster({ type: "question", question: "Bonjour" }));
  assert.ok(m.appels.length >= 15 && m.appels.length < 20);
});

test("une question part à Gemini avec le bon format", () => {
  const m = monde();
  assert.equal(m.poster({ type: "question", question: "Qui ?" }).erreur, "indisponible");
  m.props.GEMINI_API_KEY = "secret";
  assert.deepEqual(m.poster({ type: "question", question: "Qui ?", avant: [{ q: "a", a: "b" }, null] }), { ok: true, reponse: "Bonjour." });
  const [url, o] = m.appels[0];
  const corps = JSON.parse(o.payload);
  assert.ok(!url.includes("secret"));
  assert.equal(o.headers["x-goog-api-key"], "secret");
  assert.equal(corps.store, false);
  assert.match(corps.input, /Visiteur : Qui \?$/);
});

test("une panne de Gemini ne montre ni erreur ni texte saisi", () => {
  for (const gemini of [[429, {}], [200, { status: "failed", steps: [] }], [200, { status: "completed" }]]) {
    const m = monde({ gemini });
    m.props.GEMINI_API_KEY = "secret";
    assert.deepEqual(m.poster({ type: "question", question: "phrase-privée" }), { ok: false, erreur: "indisponible" });
    assert.ok(!m.logs.join().includes("phrase-privée") && !m.logs.join().includes("secret"));
  }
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

test("le propriétaire suit, note et efface une demande", () => {
  const m = monde({ visiteur: "moi@exemple.test" });
  assert.equal(m.ctx.doGet().page, "Dashboard");
  m.poster(personne);
  m.poster({ ...personne, prenom: "Bo" });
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
  assert.equal(m.triggers.length, 1);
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
