"use client";

import { useState } from "react";
import { nombre } from "../../_lib/calculs";
import styles from "../../admin.module.css";

type Jour = { jour: string; tokens: number; requetes: number };

const dire = (jour: string, court = false) => new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", day: "numeric", month: court ? "short" : "long" }).format(new Date(jour));

/** Les tokens des 30 derniers jours. Viser une barre donne ses chiffres ; le tableau les donne tous. */
export function Jours({ jours }: { jours: Jour[] }) {
  const [vise, viser] = useState<number | null>(null);
  const max = Math.max(...jours.map((j) => j.tokens), 1);
  const total = jours.reduce((somme, j) => somme + j.tokens, 0);
  const ici = vise === null ? null : jours[vise];
  const suivre = (e: React.PointerEvent<HTMLDivElement>) => {
    const { left, width } = e.currentTarget.getBoundingClientRect();
    viser(Math.min(jours.length - 1, Math.max(0, Math.floor(((e.clientX - left) / width) * jours.length))));
  };
  return (
    <div className={styles.graphique}>
      <p className={styles.lecture}>
        {ici ? (
          <>
            <strong>{nombre(ici.tokens)} tokens</strong> le {dire(ici.jour)}, en {nombre(ici.requetes)} réponse{ici.requetes > 1 ? "s" : ""}
          </>
        ) : (
          <>
            <strong>{nombre(total)} tokens</strong> en 30 jours, {nombre(Math.round(total / jours.length))} par jour en moyenne
          </>
        )}
      </p>
      <div className={styles.barres} aria-hidden="true" data-vise={ici ? "oui" : undefined} onPointerMove={suivre} onPointerDown={suivre} onPointerLeave={() => viser(null)}>
        {jours.map((j, i) => (
          <div key={j.jour} data-ici={i === vise ? "" : undefined}>
            <div style={{ height: j.tokens ? `max(2px, ${(j.tokens / max) * 100}%)` : 0 }} />
          </div>
        ))}
      </div>
      <p className={styles.bornes} aria-hidden="true">
        <span>{dire(jours[0].jour, true)}</span>
        <span>aujourd’hui</span>
      </p>
      <details className={styles.chiffres}>
        <summary>Voir les chiffres par jour</summary>
        <table className={styles.tableau}>
          <thead>
            <tr>
              <th scope="col">Jour</th>
              <th scope="col">Réponses</th>
              <th scope="col">Tokens</th>
            </tr>
          </thead>
          <tbody>
            {jours.toReversed().map((j) => (
              <tr key={j.jour}>
                <th scope="row">{dire(j.jour)}</th>
                <td>{nombre(j.requetes)}</td>
                <td>{nombre(j.tokens)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}
