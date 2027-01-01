"use client";

import { appscriptUrl as url, hasBackend } from "../site";

export type Demande = { prenom: string; nom: string; occupation: string; precision: string; envies: string[]; email: string; whatsapp: string; majeur: boolean; site: string; jeton?: string };

/** Corps en texte brut : Apps Script ne répond pas aux requêtes de contrôle CORS qu'un JSON déclencherait. */
async function post<T>(type: string, data: object): Promise<T> {
  const response = await fetch(url, { method: "POST", body: JSON.stringify({ type, ...data }), signal: AbortSignal.timeout(25_000) });
  const json = (await response.json()) as T & { ok: boolean; erreur?: string };
  if (!json.ok) throw new Error(json.erreur ?? "refus");
  return json;
}

export const sendDemande = (demande: Demande) => post<{ ok: true }>("demande", demande);

/** Le site lui-même répond (app/api/questions) : la clé Gemini ne quitte pas le serveur. */
export async function askQuestion(question: string, avant: { q: string; a: string }[]): Promise<{ reponse: string; restantes?: number }> {
  const response = await fetch("/api/questions", { method: "POST", body: JSON.stringify({ question, avant }), signal: AbortSignal.timeout(25_000) });
  const json = (await response.json()) as { reponse?: string; erreur?: string; restantes?: number };
  if (!json.reponse) throw new Error(json.erreur ?? "indisponible");
  return { reponse: json.reponse, restantes: json.restantes };
}

/* Mesure d'usage : des compteurs par page, sans cookie ni identifiant, jamais de texte saisi. */
let pages: Record<string, Record<string, number>> = {};
let ready = false;

export function mesure(event: string) {
  const { globalPrivacyControl } = navigator as Navigator & { globalPrivacyControl?: boolean };
  if (!hasBackend || globalPrivacyControl || navigator.doNotTrack === "1") return;
  const counts = (pages[location.pathname] ??= {});
  counts[event] = (counts[event] ?? 0) + 1;
  if (ready) return;
  ready = true;
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || !Object.keys(pages).length) return;
    const ecran = innerWidth < 700 ? "mobile" : innerWidth < 1100 ? "tablette" : "bureau";
    navigator.sendBeacon(url, JSON.stringify({ type: "mesure", ecran, pages }));
    pages = {};
  });
}
