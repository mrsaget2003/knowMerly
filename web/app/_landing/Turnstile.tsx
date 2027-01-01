"use client";

import { useEffect, useRef } from "react";

type Api = { render: (ou: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void };
declare global {
  interface Window {
    turnstile?: Api;
  }
}

const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/**
 * Contrôle anti-robot de Cloudflare, chargé seulement quand le formulaire en a besoin. `jeton` reçoit la preuve,
 * une chaîne vide quand elle expire, ou « erreur » si le contrôle ne peut pas se faire.
 * https://developers.cloudflare.com/turnstile/get-started/client-side-rendering/
 */
export function Turnstile({ cle, jeton }: { cle: string; jeton: (valeur: string) => void }) {
  const ou = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let id: string | undefined;
    const dessiner = () => {
      if (id || !ou.current || !window.turnstile) return;
      id = window.turnstile.render(ou.current, {
        sitekey: cle,
        size: "flexible",
        language: "fr",
        callback: jeton,
        "expired-callback": () => jeton(""),
        "error-callback": () => jeton("erreur"),
      });
    };
    let script = document.querySelector<HTMLScriptElement>(`script[src="${SRC}"]`);
    if (!script) {
      script = document.createElement("script");
      script.src = SRC;
      script.async = true;
      document.head.append(script);
    }
    const bloque = () => jeton("erreur");
    script.addEventListener("load", dessiner);
    script.addEventListener("error", bloque);
    dessiner();
    return () => {
      script.removeEventListener("load", dessiner);
      script.removeEventListener("error", bloque);
      if (id) window.turnstile?.remove(id);
      jeton("");
    };
  }, [cle, jeton]);

  return <div ref={ou} />;
}
