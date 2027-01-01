import type { Metadata } from "next";
import { base } from "../../_lib/acces";
import { personnes, reglages } from "../../_lib/requetes";
import { Pause, Recherche, Reglages } from "./Formulaires";
import { Personnes } from "./Personnes";

export const metadata: Metadata = { title: "Réglages" };

export default async function PageReglages() {
  const pool = await base();
  const [{ valeurs, statut }, liste] = await Promise.all([reglages(pool), personnes(pool)]);
  const pause = valeurs.paused ?? false;
  const recherche = valeurs.web_search ?? statut?.web_search ?? false;
  // Sans réglage ici, la valeur est celle que le serveur dit utiliser.
  const [modele = "", ...secours] = valeurs.models ?? statut?.models ?? [];
  return (
    <>
      <Pause pause={pause} applique={statut?.paused === pause} />
      <Recherche actif={recherche} applique={statut?.web_search === recherche} />
      <Personnes liste={liste} />
      <Reglages
        depart={{
          modele,
          secours: secours.join(", "),
          attente: String(valeurs.debounce_seconds ?? statut?.debounce_seconds ?? ""),
          taille: String(valeurs.max_file_mb ?? statut?.max_file_mb ?? ""),
          budget: String(valeurs.daily_tokens ?? ""),
          quota: String(valeurs.web_search_daily ?? statut?.web_search_daily ?? ""),
        }}
      />
    </>
  );
}
