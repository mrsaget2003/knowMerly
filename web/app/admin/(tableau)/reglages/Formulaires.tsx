"use client";

import { useActionState } from "react";
import { basculerRecherche, changerReglages, mettreEnPause, rendreAuServeur, type Retour } from "../../_lib/actions";
import type { Champ } from "../../_lib/calculs";
import styles from "../../admin.module.css";

const Message = ({ retour }: { retour: Retour }) => (
  <p role="status" className={retour.erreur ? styles.faute : styles.retour}>
    {retour.erreur ?? retour.ok}
  </p>
);

export function Pause({ pause, applique }: { pause: boolean; applique: boolean }) {
  const [retour, action, attend] = useActionState<Retour, FormData>(mettreEnPause, {});
  return (
    <form action={action}>
      <h1>{pause ? "Merly est en pause" : "Merly répond"}</h1>
      <p className={styles.sous}>
        En pause, Merly dit seulement qu’elle revient bientôt, et ses rappels partiront après. Les réponses de détresse, /aide et /effacer marchent toujours.
        {!applique && " Le serveur n’a pas encore appliqué ce choix."}
      </p>
      <input type="hidden" name="pause" value={pause ? "non" : "oui"} />
      <div className={styles.actions}>
        <button className={styles.second} disabled={attend}>
          {pause ? "Reprendre" : "Mettre en pause"}
        </button>
        <Message retour={retour} />
      </div>
    </form>
  );
}

export function Recherche({ actif, applique }: { actif: boolean; applique: boolean }) {
  const [retour, action, attend] = useActionState<Retour, FormData>(basculerRecherche, {});
  return (
    <form action={action}>
      <h2>{actif ? "Recherche web activée" : "Recherche web désactivée"}</h2>
      <p className={styles.sous}>
        Activée, Merly peut chercher une information à jour sur le web, avec ses sources, pour une question de fait ou d’actualité. Elle ne cherche jamais sur un message personnel.
        {!applique && " Le serveur n’a pas encore appliqué ce choix."}
      </p>
      <input type="hidden" name="recherche" value={actif ? "non" : "oui"} />
      <div className={styles.actions}>
        <button className={styles.second} disabled={attend}>
          {actif ? "Désactiver la recherche" : "Activer la recherche"}
        </button>
        <Message retour={retour} />
      </div>
    </form>
  );
}

export type Depart = Record<Champ, string>;

const CHAMPS: [Champ, string, string][] = [
  ["modele", "Modèle principal", "Le nom donné par Google AI Studio."],
  ["secours", "Modèles de secours", "3 au plus, dans l’ordre d’essai, séparés par des virgules."],
  ["attente", "Attente avant de répondre, en secondes", "Pour regrouper des messages rapprochés. De 0 à 60."],
  ["taille", "Taille maximale d’un livre envoyé, en Mo", "De 1 à 100."],
  ["budget", "Budget de tokens par jour", "Un repère pour la page Usage. Merly répond même s’il est dépassé."],
  ["quota", "Recherches web par jour et par personne", "De 1 à 1000, ou rien pour la valeur du serveur."],
];

export function Reglages({ depart }: { depart: Depart }) {
  const [retour, action, attend] = useActionState<Retour & { saisie?: Depart }, FormData>(async (avant, formulaire) => {
    const resultat = await changerReglages(avant, formulaire);
    // React vide le formulaire après l'envoi : la saisie revient si elle est à corriger.
    return { ...resultat, saisie: resultat.ok ? undefined : (Object.fromEntries(formulaire) as Depart) };
  }, {});
  const [rendu, rendre, rendant] = useActionState<Retour>(rendreAuServeur, {});
  const valeurs = retour.saisie ?? depart;
  return (
    <section aria-labelledby="valeurs">
      <h2 id="valeurs">Réponses et limites</h2>
      <form action={action} noValidate key={JSON.stringify(valeurs)}>
        <div className={styles.champs}>
          {CHAMPS.map(([nom, libelle, aide]) => {
            const faute = retour.erreurs?.[nom];
            return (
              <div key={nom} className={styles.champ}>
                <label htmlFor={nom}>{libelle}</label>
                <input id={nom} name={nom} defaultValue={valeurs[nom]} inputMode={nom === "modele" || nom === "secours" ? "text" : "numeric"} autoComplete="off" spellCheck={false} aria-describedby={`${nom}-aide`} aria-invalid={faute ? true : undefined} />
                <small id={`${nom}-aide`} className={faute && styles.faute}>
                  {faute ?? aide}
                </small>
              </div>
            );
          })}
        </div>
        <div className={styles.actions}>
          <button className="button" disabled={attend}>
            {attend ? "Enregistrement…" : "Enregistrer"}
          </button>
          <Message retour={retour} />
        </div>
      </form>
      <form action={rendre} className={styles.actions}>
        <button className={styles.second} disabled={rendant}>
          Revenir aux valeurs du serveur
        </button>
        <Message retour={rendu} />
      </form>
    </section>
  );
}
