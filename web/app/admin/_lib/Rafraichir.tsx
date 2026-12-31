"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Relit la page à intervalle fixe, seulement quand l'onglet est visible. */
export function Rafraichir({ secondes }: { secondes: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && router.refresh(), secondes * 1000);
    return () => clearInterval(id);
  }, [router, secondes]);
  return null;
}
