import type { Metadata } from "next";
import { base } from "../../_lib/acces";
import { ilya, nombre } from "../../_lib/calculs";
import { bibliotheque } from "../../_lib/requetes";
import styles from "../../admin.module.css";
import { Synchroniser } from "./Synchroniser";

export const metadata: Metadata = { title: "Bibliothèque" };

export default async function PageBibliotheque() {
  const b = await bibliotheque(await base());
  const maintenant = new Date();
  const rate = b.derniere?.kind === "library_error";
  return (
    <>
      <h1>{b.livres ? `${nombre(b.livres)} livre${b.livres > 1 ? "s" : ""} dans la bibliothèque` : "La bibliothèque est vide"}</h1>
      <p className={styles.sous}>
        {!b.configuree && "Le serveur n’a pas de dossier Drive : voir DRIVE_FOLDER_ID dans ses variables. "}
        {rate && b.derniere && `La synchronisation a échoué ${ilya(b.derniere.le, maintenant)}. Vérifiez que le dossier Drive est partagé avec le compte de service. `}
        {b.reussie ? `Dernière synchronisation réussie ${ilya(b.reussie, maintenant)}. Elle se refait toutes les 6 heures.` : "Pas encore synchronisée."}
      </p>
      <Synchroniser enCours={b.enCours} possible={b.configuree} />
      <section aria-labelledby="consultations">
        <h2 id="consultations">Consultations</h2>
        <table className={styles.tableau}>
          <tbody>
            {(
              [
                ["Livres envoyés", b.envoyes],
                ["Résumés donnés", b.resumes],
                ["Livres trouvés sur le web", b.web],
              ] as const
            ).map(([nom, n]) => (
              <tr key={nom}>
                <th scope="row">{nom}</th>
                <td>{nombre(n)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={styles.sous}>Les envois et les résumés sont ceux des 90 derniers jours. Des totaux seulement : ni les titres, ni les personnes ne sont notés.</p>
      </section>
    </>
  );
}
