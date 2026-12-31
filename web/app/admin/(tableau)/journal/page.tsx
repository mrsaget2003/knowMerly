import type { Metadata } from "next";
import Link from "next/link";
import { base } from "../../_lib/acces";
import { evenement, heure, jour, nombre, TYPES, ZONE } from "../../_lib/calculs";
import { Marque } from "../../_lib/Marque";
import { journal, PAR_PAGE, reglages } from "../../_lib/requetes";
import styles from "../../admin.module.css";
import { Filtre } from "./Filtre";

export const metadata: Metadata = { title: "Journal" };

export default async function PageJournal({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const pool = await base();
  const demande = await searchParams;
  const type = TYPES.find(([kind]) => kind === demande.type)?.[0] ?? "";
  const page = Math.min(1000, Math.max(1, Math.trunc(Number(demande.page)) || 1));
  const [{ lignes, total }, { statut }] = await Promise.all([journal(pool, type, page), reglages(pool)]);
  const zone = statut?.timezone ?? ZONE;
  const jours = Map.groupBy(lignes, (ligne) => jour(ligne.le, zone));
  const pages = Math.max(1, Math.ceil(total / PAR_PAGE));
  const vers = (n: number) => `/admin/journal?${new URLSearchParams({ ...(type && { type }), page: String(n) })}`;
  return (
    <>
      <h1>Journal</h1>
      <p className={styles.sous}>Des événements techniques, sans message, titre de livre ni numéro.</p>
      <div className={styles.filtre}>
        <Filtre type={type} />
        <p className={styles.retour} role="status">
          {nombre(total)} événement{total > 1 ? "s" : ""}
        </p>
      </div>
      {!lignes.length && <p className={styles.jour}>{type ? "Aucun événement de ce type." : "Rien pour l’instant. Les événements arrivent dès que le serveur tourne."}</p>}
      {[...jours].map(([nom, evenements]) => (
        <section key={nom} className={styles.jour} aria-label={nom}>
          <h2>{nom[0].toUpperCase() + nom.slice(1)}</h2>
          <ul className={styles.lignes}>
            {evenements.map(({ id, kind, meta, le }) => {
              const { titre, detail, ton } = evenement(kind, meta);
              return (
                <li key={id}>
                  <time dateTime={le.toISOString()}>{heure(le, zone)}</time>
                  {ton === "neutre" ? <span /> : <Marque ton={ton} />}
                  <div>
                    <strong>{titre}</strong> {detail && <span>{detail}</span>}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {pages > 1 && (
        <nav className={styles.pages} aria-label="Pages du journal">
          {page > 1 ? <Link href={vers(page - 1)}>Plus récents</Link> : <span />}
          <span>
            Page {page} sur {pages}
          </span>
          {page < pages ? <Link href={vers(page + 1)}>Plus anciens</Link> : <span />}
        </nav>
      )}
    </>
  );
}
