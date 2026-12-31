"use client";

import { useActionState } from "react";
import { synchroniser, type Retour } from "../../_lib/actions";
import { Rafraichir } from "../../_lib/Rafraichir";
import styles from "../../admin.module.css";

export function Synchroniser({ enCours, possible }: { enCours: boolean; possible: boolean }) {
  const [retour, action, attend] = useActionState<Retour>(synchroniser, {});
  const occupe = enCours || attend;
  return (
    <form action={action} className={styles.actions}>
      <button className="button" disabled={occupe || !possible}>
        {occupe ? "Synchronisation…" : "Synchroniser"}
      </button>
      <p role="status" className={styles.retour}>
        {retour.erreur ?? (occupe ? "Le résultat s’affichera ici, dans une minute environ." : "")}
      </p>
      {enCours && <Rafraichir secondes={5} />}
    </form>
  );
}
