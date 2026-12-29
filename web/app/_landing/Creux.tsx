"use client";

import { useEffect, useRef } from "react";
import { ScrollTrigger } from "./gsap";
import { usePref } from "./prefs";
import styles from "./Faq.module.css";

const FRAMES = 56;
const SIZE = 560;
const src = (i: number) => `/images/creux/${String(i).padStart(3, "0")}.webp`;

/** Séquence rendue dans Blender (web/scripts/creux.blender.py), avancée par le défilement. */
export function Creux() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const motion = usePref("motion", "off");

  useEffect(() => {
    if (motion === "off") return;
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const images: HTMLImageElement[] = [];
    let wanted = 0;
    let drawn = -1;
    const draw = () => {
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
    const loader = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        loader.disconnect();
        for (let i = 0; i < FRAMES; i++) {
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
        wanted = Math.round(progress * (FRAMES - 1));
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
