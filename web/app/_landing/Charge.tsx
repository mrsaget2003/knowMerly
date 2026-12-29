"use client";

import { useEffect, useRef } from "react";
import { gsap } from "./gsap";
import { CURVE } from "./Logo";
import styles from "./Charge.module.css";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Première visite : la lumière descend dans le creux pendant que les images du haut de page arrivent. 3,5 s au plus. */
export function Charge() {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const page = document.documentElement;
    if (page.dataset.charge !== "on") return;
    const el = root.current!;
    let alive = true;
    const size = innerWidth <= 900 ? "-s" : "";
    const theme = page.dataset.theme === "dark" ? "nuit" : "jour";
    const images = [0, 1, 2, 3, 4].map((i) => {
      const image = new Image();
      image.src = `/images/webapp/hero/plan${i}-${theme}${size}.webp`;
      return image.decode().catch(() => undefined);
    });
    const drop = gsap
      .timeline()
      .fromTo("[data-c-arc]", { opacity: 0, scale: 0.8, rotation: -30 }, { opacity: 1, scale: 1, rotation: 0, duration: 0.6, ease: "power3.out" }, 0)
      .fromTo("[data-c-point]", { y: -70, opacity: 0 }, { y: 6, opacity: 1, duration: 0.5, ease: "power2.in" }, 0.25)
      .to("[data-c-point]", { y: 0, duration: 0.7, ease: "elastic.out(1, 0.4)" })
      .to("[data-c-arc]", { keyframes: { rotation: [0, 5, -3, 0] }, duration: 0.7 }, "<");

    void Promise.race([Promise.all([...images, document.fonts.ready, drop.then()]), wait(3500)]).then(() => {
      if (!alive) return;
      try {
        sessionStorage.setItem("merly:vu", "1");
      } catch {
        // Stockage refusé : l'arrivée sera simplement rejouée.
      }
      page.dataset.charge = "fin";
      gsap
        .timeline({ onComplete: () => void delete page.dataset.charge })
        .to("[data-c-point]", { scale: 40, duration: 0.7, ease: "power3.in" })
        .to(el, { opacity: 0, duration: 0.35, ease: "power1.out" }, 0.5);
    });
    return () => {
      alive = false;
      drop.kill();
    };
  }, []);

  return (
    <div ref={root} className={styles.charge} role="status" aria-label="Chargement">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <path data-c-arc d={CURVE} />
        <circle data-c-point cx="47.28" cy="41.63" r="15.4" />
      </svg>
    </div>
  );
}
