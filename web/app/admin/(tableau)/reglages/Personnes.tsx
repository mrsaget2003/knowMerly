"use client";

import { useActionState } from "react";
import { ajouterPersonne, retirerPersonne, type Retour } from "../../_lib/actions";
import type { Autorisee } from "../../_lib/requetes";
import styles from "../../admin.module.css";

const CHAMPS = [
  ["prenom", "Prénom", "Pour vous y retrouver.", "text"],
  ["numero", "Numéro WhatsApp", "Avec l’indicatif, par exemple +509 34 56 78 90.", "tel"],
] as const;

export function Personnes({ liste }: { liste: Autorisee[] | null }) {
  type Etat = Awaited<ReturnType<typeof ajouterPersonne>> & { saisie?: Record<string, string> };
  const [retour, action, attend] = useActionState<Etat, FormData>(async (avant, formulaire) => {
    const resultat = await ajouterPersonne(avant, formulaire);
    // React vide le formulaire après l'envoi : la saisie revient si elle est à corriger.
    return { ...resultat, saisie: resultat.ok ? undefined : (Object.fromEntries(formulaire) as Record<string, string>) };
  }, {});
  const [retrait, retirer, retire] = useActionState<Retour, string>((_, id) => retirerPersonne(id), {});
  if (!liste)
    return (
      <section aria-labelledby="personnes">
        <h2 id="personnes">Personnes autorisées</h2>
        <p className={styles.sous}>Disponible dès que le serveur de Merly aura démarré une fois.</p>
      </section>
    );
  return (
    <section aria-labelledby="personnes">
      <h2 id="personnes">Personnes autorisées</h2>
      {liste.length ? (
        <ul className={styles.personnes}>
          {liste.map(({ id, prenom, fin, venue }) => (
            <li key={id}>
              <strong>{prenom}</strong>
              <span>
                Finit par {fin}
                {venue ? "" : " · n’a pas encore écrit"}
              </span>
              <form action={retirer.bind(null, id)}>
                <button className={styles.second} disabled={retire} aria-label={`Retirer l’accès de ${prenom}`}>
                  Retirer
                </button>
              </form>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.sous}>Personne n’a encore été ajouté ici.</p>
      )}
      <p role="status" className={retrait.erreur ? styles.faute : styles.retour}>
        {retrait.erreur ?? retrait.ok}
      </p>
      <form action={action} noValidate key={JSON.stringify(retour.saisie ?? liste.length)}>
        <div className={styles.champs}>
          {CHAMPS.map(([nom, libelle, aide, type]) => {
            const faute = retour.fautes?.[nom];
            return (
              <div key={nom} className={styles.champ}>
                <label htmlFor={nom}>{libelle}</label>
                <input id={nom} name={nom} type={type} defaultValue={retour.saisie?.[nom]} autoComplete="off" aria-describedby={`${nom}-aide`} aria-invalid={faute ? true : undefined} />
                <small id={`${nom}-aide`} className={faute && styles.faute}>
                  {faute ?? aide}
                </small>
              </div>
            );
          })}
        </div>
        <div className={styles.actions}>
          <button className="button" disabled={attend}>
            {attend ? "Ajout…" : "Ajouter"}
          </button>
          <p role="status" className={retour.erreur ? styles.faute : styles.retour}>
            {retour.erreur ?? retour.ok}
          </p>
        </div>
      </form>
    </section>
  );
}
