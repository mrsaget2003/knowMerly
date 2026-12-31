"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "../../_landing/icons";
import styles from "../admin.module.css";

const PAGES = [
  ["/admin", "État", "home-smile"],
  ["/admin/usage", "Usage", "chart-2"],
  ["/admin/bibliotheque", "Livres", "book-2"],
  ["/admin/reglages", "Réglages", "settings"],
  ["/admin/journal", "Journal", "history"],
] as const;

export function Nav() {
  const ici = usePathname();
  return (
    <nav className={styles.nav} aria-label="Tableau de bord">
      <ul>
        {PAGES.map(([href, nom, icone]) => (
          <li key={href}>
            <Link href={href} aria-current={ici === href ? "page" : undefined}>
              <Icon name={icone} active={ici === href} />
              {nom}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

export function Sortie() {
  const sortir = async () => {
    await fetch("/api/auth/sign-out", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
    // Un vrai chargement : rien du tableau de bord ne reste en mémoire dans l'onglet.
    location.replace("/admin/connexion");
  };
  return (
    <button type="button" className={styles.sortie} onClick={sortir}>
      <Icon name="logout-2" />
      Se déconnecter
    </button>
  );
}
