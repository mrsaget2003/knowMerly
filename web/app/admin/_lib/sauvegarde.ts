import { createHash, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";

/** Ni personne, ni message, ni souvenir, ni tâche : une copie hors de la base ne s'efface pas avec /effacer. */
const REGLAGES = ["paused", "models", "debounce_seconds", "max_file_mb", "daily_tokens"];
const CLE_MIN = 32;

export type Sauvegarde = { version: 1; le: string; livres: { drive_id: string }[]; resumes: { drive_id: string }[]; reglages: { key: string }[] };

/** Une seule requête : les livres et leurs résumés sont du même instant. */
export async function sauvegarder(pool: Pool): Promise<Sauvegarde> {
  const { rows } = await pool.query(
    `select json_build_object('version', 1, 'le', now(),
       'livres', (select coalesce(json_agg(b order by drive_id), '[]') from books b),
       'resumes', (select coalesce(json_agg(s order by drive_id, scope), '[]') from summaries s),
       'reglages', (select coalesce(json_agg(r order by key), '[]') from settings r where key = any($1))) as copie`,
    [REGLAGES],
  );
  return rows[0].copie;
}

const ABIME = "Ce fichier n'est pas une sauvegarde de Merly.";

/** Un onglet de Google Sheets téléchargé en CSV. Une case vide vaut null. */
function lireCsv(texte: string): Record<string, string | null>[] {
  const lignes: string[][] = [[]];
  // Une case, entre guillemets ou non, puis ce qui la suit : virgule, fin de ligne ou fin du fichier.
  for (const [, entre, simple, suite] of texte.replace(/^\ufeff/, "").matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    lignes[lignes.length - 1].push(entre?.replaceAll('""', '"') ?? simple);
    if (!suite) break;
    if (suite !== ",") lignes.push([]);
  }
  const [colonnes, ...cases] = lignes.filter((l) => l.some(Boolean));
  return (cases ?? []).map((l) => Object.fromEntries(colonnes.map((c, i) => [c, l[i] || null])));
}

/** Les onglets, dans n'importe quel ordre : une colonne propre à chacun le reconnaît. */
export function lireOnglets(textes: string[]): Sauvegarde {
  const copie = { version: 1, le: "", livres: [], resumes: [], reglages: [] } as Sauvegarde;
  for (const lignes of textes.map(lireCsv)) {
    const premiere = lignes[0] ?? {};
    if ("mime" in premiere) copie.livres = lignes as Sauvegarde["livres"];
    else if ("scope" in premiere) copie.resumes = lignes as Sauvegarde["resumes"];
    else if ("value" in premiere) copie.reglages = lignes.map((l) => ({ ...l, value: JSON.parse(l.value!) })) as unknown as Sauvegarde["reglages"];
    else throw new Error(ABIME);
  }
  if (!textes.length) throw new Error(ABIME);
  return copie;
}

/** Remet ce qui manque et n'écrase rien. Tout passe, ou rien ne change. Rend le nombre de lignes ajoutées. */
export async function restaurer(pool: Pool, copie: Sauvegarde) {
  if (copie?.version !== 1 || ![copie.livres, copie.resumes, copie.reglages].every(Array.isArray)) throw new Error(ABIME);
  const base = await pool.connect();
  try {
    await base.query("begin");
    const livres = await base.query("insert into books select * from jsonb_populate_recordset(null::books, $1::jsonb) on conflict do nothing", [JSON.stringify(copie.livres)]);
    const resumes = await base.query("insert into summaries select * from jsonb_populate_recordset(null::summaries, $1::jsonb) on conflict do nothing", [JSON.stringify(copie.resumes)]);
    const reglages = await base.query("insert into settings select * from jsonb_populate_recordset(null::settings, $1::jsonb) where key = any($2) on conflict do nothing", [JSON.stringify(copie.reglages), REGLAGES]);
    await base.query("commit");
    return { livres: livres.rowCount, resumes: resumes.rowCount, reglages: reglages.rowCount };
  } catch (erreur) {
    await base.query("rollback");
    throw erreur;
  } finally {
    base.release();
  }
}

const empreinte = (texte: string) => createHash("sha256").update(texte).digest();

/** GET /api/sauvegarde, pour le script Google. Sans clé assez longue ou sans base, la porte reste fermée. */
export async function repondre(demande: Request, cle: string | undefined, pool: Pool | null) {
  const attendue = cle?.trim() ?? "";
  const refus = (status: number) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (attendue.length < CLE_MIN || !pool) return refus(503);
  // Les empreintes ont la même longueur : le temps de réponse n'apprend rien sur la clé.
  if (!timingSafeEqual(empreinte(demande.headers.get("authorization") ?? ""), empreinte(`Bearer ${attendue}`))) return refus(401);
  return Response.json(await sauvegarder(pool), { headers: { "Cache-Control": "no-store" } });
}
