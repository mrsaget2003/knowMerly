import help from "../../../data/aide/help.json" with { type: "json" };
import instruction from "../../../data/ai-web/instruction.json" with { type: "json" };
import type { Pool } from "pg";
import { ouvrir } from "../../admin/_lib/pool.ts";
import { prendre } from "./quota.ts";

let base: Pool | undefined;
/** La base du tableau de bord, si elle est réglée. */
function pool() {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) return null;
  if (!base) {
    base = ouvrir(url, 2);
    base.on("error", () => console.warn("quota : connexion perdue"));
  }
  return base;
}

/* La clé reste sur le serveur. Aucun texte de visiteur n'est écrit dans les journaux. */

type Tour = { q: string; a: string };
type Etape = { type: string; content?: { type: string; text?: string }[] };

/** data/ai-web/instruction.json, avec les numéros vérifiés de data/aide/help.json. */
const aide = help.numeros
  .filter((n) => n.verifie)
  .map((n) => `${n.nom} : ${n.tel}`)
  .join(" ; ");
const liste = (lignes: string[]) => lignes.map((ligne) => `- ${ligne}`).join("\n");
const instructions = `${instruction.role.join("\n")}\n\nFaits :\n${liste(instruction.faits)}\n\nRègles :\n${liste(instruction.regles)}`.replaceAll("{aide}", aide);

const refus = (erreur: string, status: number) => Response.json({ erreur }, { status });
const texte = (valeur: unknown, max: number) =>
  typeof valeur === "string"
    ? valeur
        .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ")
        .trim()
        .slice(0, max)
    : "";
const etape = (type: string, text: string): Etape => ({ type, content: [{ type: "text", text }] });

/** Premier frein, propre à chaque instance du serveur. Le vrai plafond est le quota de la clé, réglé chez Google. */
const passages = new Map<string, number[]>();
function trop(ip: string) {
  const maintenant = Date.now();
  for (const [cle, dates] of passages) if (maintenant - dates[dates.length - 1] > 60_000) passages.delete(cle);
  const recents = (passages.get(ip) ?? []).filter((date) => maintenant - date < 60_000);
  if (recents.length >= 12) return true;
  passages.set(ip, [...recents, maintenant]);
  return false;
}

export async function POST(request: Request) {
  const cle = process.env.GEMINI_API_KEY;
  if (!cle) return refus("indisponible", 503);
  // Une page d'un autre site ne peut pas se servir de la clé.
  const origine = request.headers.get("sec-fetch-site");
  if (origine && origine !== "same-origin") return refus("interdit", 403);
  const ip = request.headers.get("x-nf-client-connection-ip") ?? "local";
  if (trop(ip)) return refus("trop", 429);

  const brut = await request.text();
  if (brut.length > 20_000) return refus("invalide", 413);
  let corps: { question?: unknown; avant?: unknown } | null;
  try {
    corps = JSON.parse(brut);
  } catch {
    return refus("invalide", 400);
  }
  const question = texte(corps?.question, 500);
  if (!question) return refus("invalide", 400);
  const avant = (Array.isArray(corps?.avant) ? corps.avant : [])
    .slice(-8)
    .map((t: Partial<Tour> | null) => ({ q: texte(t?.q, 500), a: texte(t?.a, 1200) }))
    .filter(({ q, a }) => q && a);

  const restantes = await prendre(pool(), process.env.BETTER_AUTH_SECRET || cle, ip);
  if (restantes === null) return refus("quota", 429);

  const modele = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  try {
    // https://ai.google.dev/gemini-api/docs/text-generation : conversation sans stockage chez Google.
    const reponse = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": cle, "Api-Revision": "2026-05-20" },
      body: JSON.stringify({
        model: modele,
        store: false,
        system_instruction: instructions,
        input: [...avant.flatMap(({ q, a }) => [etape("user_input", q), etape("model_output", a)]), etape("user_input", question)],
        generation_config: { max_output_tokens: 800, thinking_level: "minimal" },
      }),
      signal: AbortSignal.timeout(20_000),
    });
    const resultat = await reponse.json().catch(() => null);
    if (!reponse.ok) {
      const code = String(resultat?.error?.code ?? "");
      // Le modèle aussi : Google en retire, et l'erreur est alors un 404.
      console.warn(`Gemini : statut ${reponse.status}, modèle ${modele}`);
      if (/^(safety|jailbreak|prohibited_content|blocklist)$/.test(code)) return refus("refus", 422);
      return reponse.status === 429 ? refus("trop", 429) : refus("indisponible", 502);
    }
    let dit = ((resultat?.steps ?? []) as Etape[])
      .filter((s) => s.type === "model_output")
      .flatMap((s) => s.content ?? [])
      .map((p) => (p.type === "text" ? (p.text ?? "") : ""))
      .join("")
      .trim();
    // Réponse coupée par la limite : on garde les phrases entières.
    if (resultat?.status === "incomplete") dit = /^[\s\S]*[.!?…]/.exec(dit)?.[0] ?? "";
    else if (resultat?.status !== "completed") dit = "";
    return dit ? Response.json({ reponse: dit.slice(0, 1200), restantes }) : refus("indisponible", 502);
  } catch (erreur) {
    // Le nom de l'erreur seulement : son message pourrait contenir un texte saisi.
    console.warn(`Gemini : ${erreur instanceof Error ? erreur.name : "erreur"}`);
    return refus("indisponible", 502);
  }
}
