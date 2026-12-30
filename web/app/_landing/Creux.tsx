"use client";

import { useEffect, useRef } from "react";
import { gsap, ScrollTrigger } from "./gsap";
import { usePref } from "./prefs";
import styles from "./Questions.module.css";

const FRAMES = 56;
const SIZE = 560;
const HELD = 40; // la courbe a retenu la boule, qui n’est pas encore éclairée
const src = (i: number) => `/images/webapp/questions/creux/${String(i).padStart(3, "0")}.webp`;

export type Etat = "repos" | "attente" | "reponse";

/** Séquence rendue dans Blender (scripts/creux.blender.py). Le défilement l'avance, puis chaque question la rejoue : elle tombe, est retenue, et s'éclaire avec la réponse. */
export function Creux({ etat }: { etat: Etat }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const motion = usePref("motion", "off");
  const frame = useRef({ i: 0, draw: () => {}, asked: false });

  useEffect(() => {
    const state = frame.current;
    if (motion === "off" || etat === "repos") return;
    if (etat === "attente") {
      state.asked = true;
      state.i = 0;
    }
    const tween = gsap.to(state, {
      i: etat === "attente" ? HELD : FRAMES - 1,
      duration: etat === "attente" ? 1.7 : 0.9,
      ease: etat === "attente" ? "none" : "power2.out",
      onUpdate: () => state.draw(),
    });
    return () => void tween.kill();
  }, [etat, motion]);

  useEffect(() => {
    if (motion === "off") return;
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const images: HTMLImageElement[] = [];
    const state = frame.current;
    let drawn = -1;
    const draw = () => {
      const wanted = Math.round(state.i);
      // Si l'image voulue n'est pas encore là, la plus proche déjà chargée fait l'affaire.
      let best = -1;
      images.forEach((image, i) => {
        if (image.complete && image.naturalWidth && (best < 0 || Math.abs(i - wanted) < Math.abs(best - wanted))) best = i;
      });
      if (best < 0 || best === drawn) return;
      drawn = best;
      ctx.clearRect(0, 0, SIZE, SIZE);
      ctx.drawImage(images[best], 0, 0, SIZE, SIZE);
      el.dataset.ready = "";
    };
    state.draw = draw;
    const loader = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        loader.disconnect();
        // Téléphone et tablette : une image sur deux, la plus proche remplace celle qui manque. La dernière est toujours là.
        const step = innerWidth <= 1024 ? 2 : 1;
        for (let i = FRAMES - 1; i >= 0; i -= step) {
          const image = new Image();
          image.onload = draw;
          image.src = src(i);
          images[i] = image;
        }
      },
      { rootMargin: "1400px 0px" },
    );
    loader.observe(el);
    const trigger = ScrollTrigger.create({
      trigger: el,
      start: "top 88%",
      end: "bottom 45%",
      scrub: true,
      onUpdate: ({ progress }) => {
        if (state.asked) return;
        state.i = progress * (FRAMES - 1);
        draw();
      },
    });
    return () => {
      loader.disconnect();
      trigger.kill();
      images.forEach((image) => (image.onload = null));
      delete el.dataset.ready;
    };
  }, [motion]);

  return (
    <div className={styles.creux} role="img" aria-label="Une boule sombre tombe dans une courbe, s’y balance, puis s’éclaire et s’élève : le logo de Merly.">
      {/* eslint-disable-next-line @next/next/no-img-element -- image fixe déjà à sa taille */}
      <img src={src(FRAMES - 1)} width={SIZE} height={SIZE} alt="" loading="lazy" />
      <canvas ref={canvas} width={SIZE} height={SIZE} />
    </div>
  );
}
