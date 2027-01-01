import { createHash } from "node:crypto";
import type { Pool } from "pg";

/** Questions par jour : par visiteur, et pour tout le site. */
export const PAR_VISITEUR = 10;
const EN_TOUT = 200;

/** Change chaque jour : les questions d'un visiteur ne se relient pas d'un jour à l'autre. */
export const empreinteVisiteur = (sel: string, jour: string, ip: string) => createHash("sha256").update(`${sel}|${jour}|${ip}`).digest("hex");

/** Ajoute 1 et rend ce qui reste au visiteur, ou null si son quota ou celui du site est atteint. */
export async function compter(pool: Pool, cle: string, jour: string, max: number, total: number): Promise<number | null> {
  const plus = async (qui: string, limite: number) => {
    const { rows } = await pool.query(
      `insert into site_quota (cle, jour) values ($1, $2)
       on conflict (cle, jour) do update set n = site_quota.n + 1 where site_quota.n < $3 returning n`,
      [qui, jour, limite],
    );
    return rows[0]?.n as number | undefined;
  };
  const n = await plus(cle, max);
  if (n === undefined || (await plus("site", total)) === undefined) return null;
  return max - n;
}

/** Sans base, ou avant que le serveur ait créé la table : compté dans la mémoire de cette instance. */
const memoire = new Map<string, number>();
let jourEnMemoire = "";
function compterEnMemoire(cle: string, jour: string) {
  if (jour !== jourEnMemoire) memoire.clear();
  jourEnMemoire = jour;
  const n = memoire.get(cle) ?? 0;
  const total = memoire.get("site") ?? 0;
  if (n >= PAR_VISITEUR || total >= EN_TOUT) return null;
  memoire.set(cle, n + 1);
  memoire.set("site", total + 1);
  return PAR_VISITEUR - n - 1;
}

export async function prendre(pool: Pool | null, sel: string, ip: string): Promise<number | null> {
  // Le jour d'Haïti.
  const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Port-au-Prince" }).format(new Date());
  const cle = empreinteVisiteur(sel, jour, ip);
  if (pool) {
    try {
      return await compter(pool, cle, jour, PAR_VISITEUR, EN_TOUT);
    } catch (erreur) {
      console.warn(`quota : ${erreur instanceof Error ? erreur.name : "erreur"}`);
    }
  }
  return compterEnMemoire(cle, jour);
}
