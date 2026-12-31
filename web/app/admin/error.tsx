"use client";

import styles from "./admin.module.css";

export default function Erreur({ retry }: { retry: () => void }) {
  return (
    <div className={styles.page}>
      <h1>La base de données ne répond pas</h1>
      <p className={styles.sous}>Merly garde ses derniers réglages. Un projet Supabase gratuit s’arrête après 7 jours sans activité : ouvrez-le sur supabase.com pour le relancer.</p>
      <div className={styles.actions}>
        <button type="button" className="button" onClick={retry}>
          Réessayer
        </button>
      </div>
    </div>
  );
}
