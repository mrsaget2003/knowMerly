import type { Metadata } from "next";
import { base } from "../../_lib/acces";
import { reglages } from "../../_lib/requetes";
import { Pause, Reglages } from "./Formulaires";

export const metadata: Metadata = { title: "Réglages" };

export default async function PageReglages() {
  const { valeurs, statut } = await reglages(await base());
  const pause = valeurs.paused ?? false;
  // Sans réglage ici, la valeur est celle que le serveur dit utiliser.
  const [modele = "", ...secours] = valeurs.models ?? statut?.models ?? [];
  return (
    <>
      <Pause pause={pause} applique={statut?.paused === pause} />
      <Reglages
        depart={{
          modele,
          secours: secours.join(", "),
          attente: String(valeurs.debounce_seconds ?? statut?.debounce_seconds ?? ""),
          taille: String(valeurs.max_file_mb ?? statut?.max_file_mb ?? ""),
          budget: String(valeurs.daily_tokens ?? ""),
        }}
      />
    </>
  );
}
