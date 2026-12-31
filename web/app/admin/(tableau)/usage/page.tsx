import type { Metadata } from "next";
import Link from "next/link";
import { base } from "../../_lib/acces";
import { budget, nombre, ZONE } from "../../_lib/calculs";
import { reglages, usage } from "../../_lib/requetes";
import styles from "../../admin.module.css";
import { Jours } from "./Jours";

export const metadata: Metadata = { title: "Usage" };

export default async function PageUsage() {
  const pool = await base();
  const { statut } = await reglages(pool);
  const { jour, mois, budget: limite, jours, modeles } = await usage(pool, statut?.timezone ?? ZONE);
  const b = budget(jour.tokens, limite);
  const lignes = [
    ["Réponses", jour.requetes, mois.requetes],
    ["Tokens", jour.tokens, mois.tokens],
    ["Pannes de Gemini", jour.erreurs, mois.erreurs],
    ["Quotas atteints", jour.quotas, mois.quotas],
  ] as const;
  return (
    <>
      {b && limite ? (
        <>
          <h1>{b.depasse ? "Budget du jour dépassé" : `${nombre(b.reste)} tokens restants`}</h1>
          <p className={styles.sous}>
            {nombre(jour.tokens)} utilisés aujourd’hui sur les {nombre(limite)} de votre budget{b.depasse ? ". Merly continue de répondre." : `, soit ${b.part}\u00a0%.`} Ce n’est pas le quota de Google.
          </p>
          <div className={styles.jauge} role="meter" aria-label="Budget du jour utilisé" aria-valuenow={b.part} aria-valuemin={0} aria-valuemax={100}>
            <div style={{ width: `${b.part}%` }} />
          </div>
        </>
      ) : (
        <>
          <h1>{nombre(jour.tokens)} tokens aujourd’hui</h1>
          <p className={styles.sous}>Aucun budget n’est fixé.</p>
          <div className={styles.actions}>
            <Link href="/admin/reglages" className={styles.second}>
              Fixer un budget par jour
            </Link>
          </div>
        </>
      )}
      <section aria-labelledby="jours">
        <h2 id="jours">30 derniers jours</h2>
        {jours.some((j) => j.tokens) ? <Jours jours={jours} /> : <p className={styles.sous}>Pas encore de données. Elles arrivent avec la prochaine réponse de Merly.</p>}
      </section>
      <section aria-labelledby="detail">
        <h2 id="detail">En détail</h2>
        <table className={styles.tableau}>
          <thead>
            <tr>
              <td />
              <th scope="col">Aujourd’hui</th>
              <th scope="col">Ce mois</th>
            </tr>
          </thead>
          <tbody>
            {lignes.map(([nom, a, m]) => (
              <tr key={nom}>
                <th scope="row">{nom}</th>
                <td>{nombre(a)}</td>
                <td>{nombre(m)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
      {modeles.length > 0 && (
        <section aria-labelledby="modeles">
          <h2 id="modeles">Par modèle, ce mois</h2>
          <table className={styles.tableau}>
            <thead>
              <tr>
                <th scope="col">Modèle</th>
                <th scope="col">Réponses</th>
                <th scope="col">Tokens</th>
              </tr>
            </thead>
            <tbody>
              {modeles.map((m) => (
                <tr key={m.modele}>
                  <th scope="row">{m.modele}</th>
                  <td>{nombre(m.requetes)}</td>
                  <td>{nombre(m.tokens)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
