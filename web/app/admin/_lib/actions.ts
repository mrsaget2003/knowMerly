"use server";

import { refresh } from "next/cache";
import { base } from "./acces";
import { lireReglages, type Champ } from "./calculs";
import { enregistrer } from "./requetes";

export type Retour = { ok?: string; erreur?: string; erreurs?: Partial<Record<Champ, string>> };

const DELAI = "Merly en tient compte dans 30 secondes au plus.";
const RATE = "Non enregistré : la base ne répond pas. Réessayez.";

async function ecrire(valeurs: Parameters<typeof enregistrer>[1], ok: string): Promise<Retour> {
  const pool = await base();
  try {
    await enregistrer(pool, valeurs);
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
  return valeurs ? ecrire(valeurs, `Enregistré. ${DELAI}`) : { erreurs };
}

export async function rendreAuServeur(): Promise<Retour> {
  return ecrire({ models: null, debounce_seconds: null, max_file_mb: null }, `Valeurs du serveur rétablies. ${DELAI}`);
}

export async function mettreEnPause(_: Retour, formulaire: FormData): Promise<Retour> {
  const pause = formulaire.get("pause") === "oui";
  return ecrire({ paused: pause }, `${pause ? "Pause demandée" : "Reprise demandée"}. ${DELAI}`);
}

export async function synchroniser(): Promise<Retour> {
  return ecrire({ sync: true }, "");
}
