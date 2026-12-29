"use client";

import { useSyncExternalStore } from "react";

type Pref = "theme" | "motion" | "intro";
const root = () => document.documentElement;

function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(root(), { attributes: true, attributeFilter: ["data-theme", "data-motion", "data-intro"] });
  return () => observer.disconnect();
}

export function usePref(name: Pref, server: string) {
  return useSyncExternalStore(subscribe, () => root().dataset[name] ?? server, () => server);
}

export function setPref(name: Pref, value: string) {
  root().dataset[name] = value;
  try {
    (name === "intro" ? sessionStorage : localStorage).setItem(`merly:${name}`, value);
  } catch {
    // Stockage refusé : le choix vaut pour cette page seulement.
  }
}
