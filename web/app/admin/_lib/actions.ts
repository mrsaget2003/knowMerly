"use server";

import { refresh } from "next/cache";
import type { Pool } from "pg";
import { base } from "./acces";
import { lireNumero, lireReglages, type Champ, type Personne } from "./calculs";
import { autoriser, enregistrer, retirer } from "./requetes";

export type Retour = { ok?: string; erreur?: string; erreurs?: Partial<Record<Champ, string>> };

const DELAI = "Merly en tient compte dans 30 secondes au plus.";
const RATE = "Non enregistré : la base ne répond pas. Réessayez.";

async function ecrire(requete: (pool: Pool) => Promise<unknown>, ok: string): Promise<Retour> {
  const pool = await base();
  try {
    await requete(pool);
  } catch (erreur) {
    console.error("tableau de bord : écriture refusée", erreur instanceof Error ? erreur.message : "");
    return { erreur: RATE };
  }
  refresh();
  return { ok };
}

export async function changerReglages(_: Retour, formulaire: FormData): Promise<Retour> {
  await base();
  const { erreurs, valeurs } = lireReglages(formulaire);
  return valeurs ? ecrire((pool) => enregistrer(pool, valeurs), `Enregistré. ${DELAI}`) : { erreurs };
}

export async function rendreAuServeur(): Promise<Retour> {
  return ecrire((pool) => enregistrer(pool, { models: null, debounce_seconds: null, max_file_mb: null, web_search_daily: null }), `Valeurs du serveur rétablies. ${DELAI}`);
}

export async function mettreEnPause(_: Retour, formulaire: FormData): Promise<Retour> {
  const pause = formulaire.get("pause") === "oui";
  return ecrire((pool) => enregistrer(pool, { paused: pause }), `${pause ? "Pause demandée" : "Reprise demandée"}. ${DELAI}`);
}

export async function basculerRecherche(_: Retour, formulaire: FormData): Promise<Retour> {
  const actif = formulaire.get("recherche") === "oui";
  return ecrire((pool) => enregistrer(pool, { web_search: actif }), `${actif ? "Recherche web activée" : "Recherche web désactivée"}. ${DELAI}`);
}

export async function synchroniser(): Promise<Retour> {
  return ecrire((pool) => enregistrer(pool, { sync: true }), "");
}

export async function ajouterPersonne(_: Retour, formulaire: FormData): Promise<Retour & { fautes?: Partial<Record<keyof Personne, string>> }> {
  await base();
  const { erreurs: fautes, valeurs } = lireNumero(formulaire);
  return valeurs ? ecrire((pool) => autoriser(pool, valeurs), `${valeurs.prenom} peut écrire à Merly.`) : { fautes };
}

export async function retirerPersonne(id: string): Promise<Retour> {
  await base();
  return /^\d{1,18}$/.test(id) ? ecrire((pool) => retirer(pool, id), "Accès retiré.") : { erreur: RATE };
}
