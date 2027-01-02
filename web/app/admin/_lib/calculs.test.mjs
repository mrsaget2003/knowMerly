import { readFileSync } from "node:fs";
import { SUPABASE_CA } from "./supabase-ca.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { budget, evenement, ilya, lireReglages, nombre, verdict, lireNumero } from "./calculs.ts";

const maintenant = new Date("2026-12-31T15:00:00Z");
const il_y_a = (minutes) => new Date(maintenant - minutes * 60000);
const sain = {
  statut: { whatsapp: "WORKING", library: true, paused: false },
  vu: il_y_a(0.3),
  activite: il_y_a(12),
  livres: { kind: "library_synced", le: il_y_a(90) },
  gemini: { reussi: il_y_a(12), rate: il_y_a(300) },
};

test("quand tout va bien, une seule phrase le dit", () => {
  const v = verdict(sain, maintenant);
  assert.equal(v.phrase, "Tout fonctionne");
  assert.deepEqual(v.points.map((p) => [p.nom, p.ton]), [["WhatsApp", "bon"], ["Base de données", "bon"], ["Bibliothèque", "bon"], ["Gemini", "bon"]]);
});

test("une panne passe en tête", () => {
  const phrase = (change) => verdict({ ...sain, ...change }, maintenant).phrase;
  assert.equal(phrase({ vu: il_y_a(5) }), "Le serveur de Merly ne répond plus");
  assert.equal(phrase({ statut: null, vu: null }), "Le serveur de Merly n’a pas encore démarré");
  assert.equal(phrase({ statut: { ...sain.statut, whatsapp: "SCAN_QR_CODE" } }), "WhatsApp demande de scanner le code");
  assert.equal(phrase({ statut: { ...sain.statut, whatsapp: "UNREACHABLE" } }), "WhatsApp ne répond pas");
  assert.equal(phrase({ statut: { ...sain.statut, paused: true } }), "Merly est en pause");
  assert.equal(phrase({ gemini: { reussi: il_y_a(60), rate: il_y_a(2) } }), "Gemini a raté sa dernière réponse");
  assert.equal(phrase({ livres: { kind: "library_error", le: il_y_a(2) } }), "La bibliothèque ne se synchronise pas");
});

test("un serveur arrêté ne laisse aucun état passer pour vrai", () => {
  const v = verdict({ ...sain, vu: il_y_a(5) }, maintenant);
  assert.deepEqual(v.points.filter((p) => p.ton === "bon").map((p) => p.nom), ["Base de données"]);
});

test("rien n'est inventé quand une donnée manque", () => {
  const v = verdict({ ...sain, statut: { ...sain.statut, library: false }, livres: null, gemini: { reussi: null, rate: null } }, maintenant);
  assert.equal(v.phrase, "Tout fonctionne");
  assert.match(v.points[2].texte, /Pas configurée/);
  assert.match(v.points[3].texte, /Pas encore de données/);
});

test("le budget restant est situé, et peut être dépassé", () => {
  assert.equal(budget(500, null), null);
  assert.deepEqual(budget(31000, 100000), { reste: 69000, part: 31, depasse: false });
  assert.deepEqual(budget(120000, 100000), { reste: 0, part: 100, depasse: true });
});

test("nombres et durées en français", () => {
  assert.equal(nombre(12400), "12\u202f400");
  assert.equal(ilya(il_y_a(0.2), maintenant), "à l’instant");
  assert.equal(ilya(il_y_a(1), maintenant), "il y a 1 minute");
  assert.equal(ilya(il_y_a(125), maintenant), "il y a 2 heures");
  assert.equal(ilya(il_y_a(60 * 24 * 3), maintenant), "il y a 3 jours");
});

test("un événement inconnu montre son nom, jamais son contenu", () => {
  assert.deepEqual(evenement("quota_reached", { model: "gemini-x" }), { titre: "Quota Gemini atteint", detail: "gemini-x", ton: "alerte" });
  assert.equal(evenement("library_synced", { books: 12 }).detail, "12 livres");
  assert.equal(evenement("waha_status", { status: "WORKING" }).ton, "bon");
  assert.equal(evenement("waha_status", { status: "STOPPED" }).ton, "alerte");
  assert.equal(evenement("waha_status", {}).ton, "neutre");
  assert.equal(evenement("message_ignored", { reason: "not_allowed" }).detail, "personne absente de ALLOWED_CHAT_IDS");
  assert.equal(evenement("message_ignored", { reason: "group" }).detail, "groupe, statut ou chaîne");
  assert.equal(evenement("message_ignored", { reason: "509" }).detail, "");
  assert.deepEqual(evenement("nouveau", { secret: "509" }), { titre: "nouveau", detail: "", ton: "neutre" });
  assert.equal(evenement("llm_error", { model: { a: 1 }, status: "x" }).detail, "");
});

const formulaire = (champs) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ modele: "gemini-helium", secours: "", attente: "6", taille: "40", budget: "", ...champs })) f.set(k, v);
  return f;
};

test("les réglages valides deviennent des lignes de la table settings", () => {
  assert.deepEqual(lireReglages(formulaire({ secours: " un, deux ,", budget: "200 000", quota: "50" })), {
    erreurs: {},
    valeurs: { models: ["gemini-helium", "un", "deux"], debounce_seconds: 6, max_file_mb: 40, daily_tokens: 200000, web_search_daily: 50 },
  });
  assert.equal(lireReglages(formulaire({})).valeurs.daily_tokens, null);
  assert.equal(lireReglages(formulaire({})).valeurs.web_search_daily, null);
});

test("chaque erreur est dite sous son champ", () => {
  for (const [champ, valeur] of [["modele", ""], ["modele", "a, b"], ["modele", "../x"], ["secours", "a,b,c,d"], ["attente", "61"], ["attente", "-1"], ["attente", "1.5"], ["taille", "0"], ["taille", "101"], ["budget", "beaucoup"], ["budget", "0"], ["quota", "0"], ["quota", "1001"], ["quota", "beaucoup"]]) {
    const { erreurs, valeurs } = lireReglages(formulaire({ [champ]: valeur }));
    assert.deepEqual(Object.keys(erreurs), [champ], `${champ} ${valeur}`);
    assert.equal(valeurs, null);
  }
});

test("un numéro se donne avec son indicatif, et un prénom", () => {
  const lire = (prenom, numero) => lireNumero(new Map([["prenom", prenom], ["numero", numero]]));
  assert.deepEqual(lire("  Marie ", "+509 34-56 (78) 90"), { valeurs: { prenom: "Marie", numero: "50934567890" } });
  for (const numero of ["34567890", "509 34 56 78 90 12 34 56", "abc50934567890", ""]) assert.ok(lire("Marie", numero).erreurs.numero, numero);
  for (const prenom of ["  ", "x".repeat(41)]) assert.ok(lire(prenom, "50934567890").erreurs.prenom, prenom);
});

test("le site et le serveur vérifient Supabase avec le même certificat", () => {
  const fichier = readFileSync(new URL("../../../../certs/supabase-ca.crt", import.meta.url), "utf8");
  assert.equal(SUPABASE_CA.trim(), fichier.replaceAll("\r", "").trim());
});
