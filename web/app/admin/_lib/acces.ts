import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { Pool } from "pg";
import { cache } from "react";
import { adresses, creerAuth, type Auth } from "./auth";
import { ouvrir } from "./pool";

const VARIABLES = ["DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL", "ADMIN_EMAILS"] as const;

/** Gardé entre deux rechargements en développement : sinon chaque modification ouvrirait de nouvelles connexions. */
const partage = globalThis as { merly?: { pool: Pool; auth: Auth } };

/** Rien n'est ouvert avant la première visite : le site public se construit et marche sans ces variables. */
export function acces(): { pool: Pool; auth: Auth; manque: [] } | { pool: null; auth: null; manque: string[] } {
  const manque = VARIABLES.filter((nom) => !process.env[nom]?.trim());
  if (manque.length) return { pool: null, auth: null, manque };
  if (!partage.merly) {
    const pool = ouvrir(process.env.DATABASE_URL!, 3);
    // Une connexion coupée au repos ne doit pas arrêter le site.
    pool.on("error", (erreur) => console.error("base : connexion perdue", erreur.message));
    partage.merly = { pool, auth: creerAuth({ pool, secret: process.env.BETTER_AUTH_SECRET!.trim(), url: process.env.BETTER_AUTH_URL!.trim() }) };
  }
  return { ...partage.merly, manque: [] };
}

/** ADMIN_EMAILS est relu à chaque visite : une adresse retirée perd l'accès tout de suite. */
export const session = cache(async () => {
  const entetes = await headers();
  const { auth } = acces();
  const ouverte = await auth?.api.getSession({ headers: entetes });
  return ouverte && adresses(process.env.ADMIN_EMAILS).includes(ouverte.user.email.toLowerCase()) ? { email: ouverte.user.email } : null;
});

/** Le seul chemin vers la base : chaque lecture et chaque action vérifie la session. */
export async function base(): Promise<Pool> {
  const ouverte = await session();
  const { pool } = acces();
  if (!ouverte || !pool) redirect("/admin/connexion");
  return pool;
}
