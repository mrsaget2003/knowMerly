import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Logo } from "../../_landing/Logo";
import { Nav, Sortie } from "../_lib/Nav";
import styles from "../admin.module.css";

export const metadata: Metadata = { title: { default: "Tableau de bord", template: "%s | Tableau de bord" }, robots: { index: false, follow: false } };

/** Le cadre n'a aucune donnée. Chaque page vérifie la session elle-même, avec base(). */
export default function TableauLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={styles.cadre}>
      <header className={styles.cote}>
        <Link href="/admin" className={styles.logo} aria-label="Merly, tableau de bord">
          <Logo />
        </Link>
        <Nav />
        <Sortie />
      </header>
      <main id="contenu" className={styles.page}>
        <Suspense fallback={<p className={styles.sous}>Chargement…</p>}>{children}</Suspense>
      </main>
    </div>
  );
}
