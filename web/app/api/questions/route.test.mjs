// Depuis web/ : npm test. La route tourne avec un faux Gemini, sans réseau ni clé.
import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { readFileSync } from "node:fs";

const { POST } = await import("./route.ts");
const lire = (chemin) => readFileSync(new URL(`../../../${chemin}`, import.meta.url), "utf8");
const help = JSON.parse(lire("data/aide/help.json"));

let ip = 0;
let appels = [];
let logs = [];
let gemini;
const dit = (text, status = "completed") => () => Response.json({ status, steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text }] }] });
const poser = (corps, entetes = {}) =>
  POST(new Request("http://site.test/api/questions", { method: "POST", body: typeof corps === "string" ? corps : JSON.stringify(corps), headers: { "x-nf-client-connection-ip": `ip${++ip}`, ...entetes } }));
const erreur = async (reponse) => [reponse.status, (await reponse.json()).erreur];

beforeEach(() => {
  process.env.GEMINI_API_KEY = "secret";
  appels = [];
  logs = [];
  gemini = dit("Bonjour.");
  mock.method(globalThis, "fetch", async (url, init) => (appels.push({ url, init }), gemini()));
  mock.method(console, "warn", (...a) => logs.push(a.join(" ")));
});
afterEach(() => mock.restoreAll());

test("la conversation part à Gemini avec ses tours et ses instructions", async () => {
  const reponse = await poser({ question: " Et\naprès ? ", avant: [{ q: "Qui est Merly ?", a: "Une confidente IA." }, null, { q: 3 }] });
  assert.deepEqual(await reponse.json(), { reponse: "Bonjour." });
  const { url, init } = appels[0];
  const corps = JSON.parse(String(init.body));
  assert.ok(!url.includes("secret"));
  assert.equal(init.headers["x-goog-api-key"], "secret");
  assert.equal(corps.store, false);
  assert.match(corps.system_instruction, /Tu es Merly/);
  assert.deepEqual(corps.input.map((e) => [e.type, e.content[0].text]), [
    ["user_input", "Qui est Merly ?"],
    ["model_output", "Une confidente IA."],
    ["user_input", "Et après ?"],
  ]);
});

test("les 8 derniers tours seulement, coupés à leur taille", async () => {
  await poser({ question: "x".repeat(900), avant: Array.from({ length: 12 }, (_, i) => ({ q: `q${i}`, a: "a" })) });
  const { input } = JSON.parse(String(appels[0].init.body));
  assert.equal(input.length, 17);
  assert.equal(input[0].content[0].text, "q4");
  assert.equal(input[16].content[0].text.length, 500);
});

test("sans clé, rien ne part", async () => {
  delete process.env.GEMINI_API_KEY;
  assert.deepEqual(await erreur(await poser({ question: "Bonjour" })), [503, "indisponible"]);
  assert.equal(appels.length, 0);
});

test("les entrées invalides et les autres sites sont refusés", async () => {
  for (const corps of ["", "{", "null", "[]", {}, { question: 3 }, { question: "  " }]) assert.equal((await poser(corps)).status, 400);
  assert.equal((await poser("x".repeat(20_001))).status, 413);
  assert.equal((await poser({ question: "Bonjour" }, { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal(appels.length, 0);
});

test("une rafale est arrêtée, pour ce visiteur seulement", async () => {
  const statuts = [];
  for (let i = 0; i < 14; i++) statuts.push((await poser({ question: "Bonjour" }, { "x-nf-client-connection-ip": "rafale" })).status);
  assert.deepEqual(statuts.slice(11), [200, 429, 429]);
  assert.equal((await poser({ question: "Bonjour" })).status, 200);
});

test("une panne ne montre ni erreur, ni clé, ni texte saisi", async () => {
  const cas = [
    [() => new Response("oups", { status: 500 }), [502, "indisponible"]],
    [() => Response.json({}, { status: 429 }), [429, "trop"]],
    [() => Response.json({ error: { code: "safety", message: "phrase-privée" } }, { status: 400 }), [422, "refus"]],
    [() => Response.json({ status: "failed" }), [502, "indisponible"]],
    [() => Promise.reject(new TypeError("phrase-privée secret")), [502, "indisponible"]],
  ];
  for (const [panne, attendu] of cas) {
    gemini = panne;
    assert.deepEqual(await erreur(await poser({ question: "phrase-privée" })), attendu);
  }
  assert.doesNotMatch(logs.join(), /phrase-privée|secret/);
});

test("une réponse coupée garde ses phrases entières", async () => {
  gemini = dit("Une phrase finie. Une autre qui s'arr", "incomplete");
  assert.equal((await (await poser({ question: "Bonjour" })).json()).reponse, "Une phrase finie.");
});

test("l'aide vient de help.json, sans numéro non vérifié", async () => {
  await poser({ question: "Bonjour" });
  const { system_instruction: texte } = JSON.parse(String(appels[0].init.body));
  assert.ok(texte.includes(help.liens[0].url) && !texte.includes("{aide}"));
  for (const { tel, verifie } of help.numeros) {
    if (verifie) assert.match(verifie, /^\d{4}-\d\d-\d\d$/);
    assert.equal(texte.includes(` : ${tel}`), Boolean(verifie));
  }
  // Les textes qui ne lisent pas le JSON donnent le même lien.
  for (const chemin of ["data/legal/md/usage.md", "../docs/config/aide.md"]) assert.ok(lire(chemin).includes(help.liens[0].url), chemin);
});
