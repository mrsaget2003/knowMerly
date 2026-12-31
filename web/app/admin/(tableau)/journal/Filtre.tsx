"use client";

import { useRouter } from "next/navigation";
import { TYPES } from "../../_lib/calculs";
import styles from "../../admin.module.css";

export function Filtre({ type }: { type: string }) {
  const router = useRouter();
  return (
    <div className={styles.champ}>
      <label htmlFor="type">Type d’événement</label>
      <select id="type" value={type} onChange={(e) => router.push(`/admin/journal${e.target.value && `?type=${e.target.value}`}`)}>
        <option value="">Tous</option>
        {TYPES.map(([kind, titre]) => (
          <option key={kind} value={kind}>
            {titre}
          </option>
        ))}
      </select>
    </div>
  );
}
