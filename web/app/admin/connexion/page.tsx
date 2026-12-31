import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Symbol } from "../../_landing/Logo";
import { acces, session } from "../_lib/acces";
import styles from "../admin.module.css";
import { Connexion } from "./Connexion";

export const metadata: Metadata = { title: "Connexion au tableau de bord", robots: { index: false, follow: false } };

async function Entree() {
  if (await session()) redirect("/admin");
  const { manque } = acces();
  if (!manque.length) return <Connexion />;
  return (
    <div>
      <p>Il n’est pas encore configuré. Variables à remplir chez l’hébergeur :</p>
      <ul>
        {manque.map((nom) => (
          <li key={nom}>{nom}</li>
        ))}
      </ul>
    </div>
  );
}

export default function PageConnexion() {
  return (
    <main id="contenu" className={styles.entree}>
      <Symbol />
      <h1>Tableau de bord de Merly</h1>
      <Suspense fallback={<p className={styles.sous}>Chargement…</p>}>
        <Entree />
      </Suspense>
    </main>
  );
}
