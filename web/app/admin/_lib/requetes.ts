import type { Pool } from "pg";
import { TYPES, type Etat, type Personne, type Reglages, type Statut } from "./calculs.ts";

/** Des comptes et des dates seulement. Aucune requête ne lit un message, un souvenir, une tâche ni un rappel. D'un numéro autorisé, seuls les 4 derniers chiffres sortent. */

export const PAR_PAGE = 25;
const LIVRES = "('library_synced', 'library_error')";

export async function etat(pool: Pool): Promise<Etat> {
  const { rows } = await pool.query(`
    select (select value from settings where key = 'status') as statut,
      (select updated_at from settings where key = 'status') as vu,
      (select max(created_at) from processed) as activite,
      (select json_build_object('kind', kind, 'le', created_at) from events where kind in ${LIVRES} order by id desc limit 1) as livres,
      (select max(created_at) from llm_usage) as reussi,
      (select max(created_at) from events where kind in ('llm_error', 'quota_reached')) as rate`);
  const { statut, vu, activite, livres, reussi, rate } = rows[0];
  return { statut, vu, activite, livres: livres && { kind: livres.kind, le: new Date(livres.le) }, gemini: { reussi, rate } };
}

export type Periode = { requetes: number; tokens: number; erreurs: number; quotas: number };
export type Usage = { jour: Periode; mois: Periode; budget: number | null; jours: { jour: string; tokens: number; requetes: number }[]; modeles: { modele: string; requetes: number; tokens: number }[] };

export async function usage(pool: Pool, zone: string): Promise<Usage> {
  const periode = async (unite: "day" | "month"): Promise<Periode> => {
    const { rows } = await pool.query(
      `with debut as (select date_trunc($2, now() at time zone $1) at time zone $1 as le)
       select u.requetes, u.tokens, e.erreurs, e.quotas from
         (select count(*)::int as requetes, coalesce(sum(input_tokens::bigint + output_tokens), 0)::float8 as tokens
            from llm_usage, debut where created_at >= le) u,
         (select count(*) filter (where kind = 'llm_error')::int as erreurs, count(*) filter (where kind = 'quota_reached')::int as quotas
            from events, debut where created_at >= le) e`,
      [zone, unite],
    );
    return rows[0];
  };
  const [parJour, parMois, jours, modeles, limite] = await Promise.all([
    periode("day"),
    periode("month"),
    pool.query(
      `with jours as (select generate_series((now() at time zone $1)::date - 29, (now() at time zone $1)::date, interval '1 day')::date as jour),
         comptes as (select (created_at at time zone $1)::date as jour, count(*)::int as requetes, sum(input_tokens::bigint + output_tokens)::float8 as tokens
           from llm_usage where created_at > now() - interval '32 days' group by 1)
       select to_char(jour, 'YYYY-MM-DD') as jour, coalesce(tokens, 0) as tokens, coalesce(requetes, 0) as requetes
       from jours left join comptes using (jour) order by 1`,
      [zone],
    ),
    pool.query(
      `select model as modele, count(*)::int as requetes, sum(input_tokens::bigint + output_tokens)::float8 as tokens from llm_usage
       where created_at >= date_trunc('month', now() at time zone $1) at time zone $1 group by 1 order by 3 desc`,
      [zone],
    ),
    pool.query("select value from settings where key = 'daily_tokens'"),
  ]);
  return { jour: parJour, mois: parMois, budget: limite.rows[0]?.value ?? null, jours: jours.rows, modeles: modeles.rows };
}

export type Bibliotheque = { livres: number; web: number; envoyes: number; resumes: number; derniere: { kind: string; le: Date } | null; reussie: Date | null; enCours: boolean; configuree: boolean };

export async function bibliotheque(pool: Pool): Promise<Bibliotheque> {
  const { rows } = await pool.query(`
    with derniere as (select kind, created_at from events where kind in ${LIVRES} order by id desc limit 1)
    select (select count(*)::int from books where source is null) as livres,
      (select count(*)::int from books where source is not null) as web,
      (select count(*)::int from events where kind = 'book_sent') as envoyes,
      (select count(*)::int from events where kind in ('summary_created', 'summary_cached')) as resumes,
      (select json_build_object('kind', kind, 'le', created_at) from derniere) as derniere,
      (select max(created_at) from events where kind = 'library_synced') as reussie,
      coalesce((select updated_at from settings where key = 'sync') > coalesce((select created_at from derniere), '-infinity'), false) as "enCours",
      coalesce((select (value->>'library')::boolean from settings where key = 'status'), false) as configuree`);
  const { derniere } = rows[0];
  return { ...rows[0], derniere: derniere && { kind: derniere.kind, le: new Date(derniere.le) } };
}

export type Valeurs = Partial<Reglages> & { paused?: boolean; web_search?: boolean };

export async function reglages(pool: Pool): Promise<{ valeurs: Valeurs; statut: Statut | null }> {
  const { rows } = await pool.query("select key, value from settings where key in ('paused', 'models', 'debounce_seconds', 'max_file_mb', 'daily_tokens', 'web_search', 'web_search_daily', 'status')");
  const { status = null, ...valeurs } = Object.fromEntries(rows.map(({ key, value }) => [key, value]));
  return { valeurs, statut: status };
}

/** Une valeur nulle retire la ligne : le serveur reprend sa variable d'environnement. */
export async function enregistrer(pool: Pool, valeurs: Partial<Record<keyof Reglages | "paused" | "web_search" | "sync", unknown>>) {
  const lignes = Object.entries(valeurs);
  const gardees = lignes.filter(([, v]) => v !== null);
  await pool.query(
    `with retirees as (delete from settings where key = any($1))
     insert into settings (key, value) select key, value from jsonb_each($2::jsonb)
     on conflict (key) do update set value = excluded.value, updated_at = clock_timestamp()`,
    [lignes.filter(([, v]) => v === null).map(([k]) => k), JSON.stringify(Object.fromEntries(gardees))],
  );
}

export type Ligne = { id: string; kind: string; meta: Record<string, unknown>; le: Date };

export async function journal(pool: Pool, type: string, page: number): Promise<{ lignes: Ligne[]; total: number }> {
  const types = TYPES.map(([kind]) => kind).filter((kind) => !type || kind === type);
  const [lignes, total] = await Promise.all([
    pool.query("select id, kind, meta, created_at as le from events where kind = any($1) order by id desc limit $2 offset $3", [types, PAR_PAGE, (page - 1) * PAR_PAGE]),
    pool.query("select count(*)::int as n from events where kind = any($1)", [types]),
  ]);
  return { lignes: lignes.rows, total: total.rows[0].n };
}

export type Autorisee = { id: string; prenom: string; fin: string; venue: boolean };

/** Nulle : la table n'existe pas encore, le serveur ne l'a pas créée. */
export async function personnes(pool: Pool): Promise<Autorisee[] | null> {
  try {
    const { rows } = await pool.query("select id, name as prenom, right(phone, 4) as fin, chat_id is not null as venue from access order by name, id");
    return rows;
  } catch (erreur) {
    if ((erreur as { code?: string }).code === "42P01") return null;
    throw erreur;
  }
}

export async function autoriser(pool: Pool, { prenom, numero }: Personne) {
  await pool.query("insert into access (phone, name) values ($1, $2) on conflict (phone) do update set name = excluded.name", [numero, prenom]);
}

export async function retirer(pool: Pool, id: string) {
  await pool.query("delete from access where id = $1", [id]);
}
