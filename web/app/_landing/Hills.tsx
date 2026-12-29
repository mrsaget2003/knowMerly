"use client";

import { useEffect, useRef } from "react";
import styles from "./Footer.module.css";

// Matrice de Bayer 4×4 : des points plus ou moins serrés au lieu d'un dégradé.
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((n) => (n + 0.5) / 16);
const DOT = 3;

/** Les mornes du pied de page. `layer` 0 : au fond, 1 : devant. */
export function Hills({ layer }: { layer: 0 | 1 }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = ref.current!;
    const draw = () => {
      const cols = Math.ceil(el.clientWidth / DOT);
      const rows = Math.ceil(el.clientHeight / DOT);
      el.width = cols;
      el.height = rows;
      const ctx = el.getContext("2d")!;
      ctx.fillStyle = getComputedStyle(el).color;
      const wide = el.clientWidth / 1440;
      for (let x = 0; x < cols; x++) {
        const t = (x * DOT) / 1440 + (1 - wide) * 0.25;
        const ridge = layer
          ? 0.58 - 0.22 * Math.sin(t * 5.2 + 0.4) - 0.07 * Math.sin(t * 13 + 1) - 0.012 * Math.sin(t * 61)
          : 0.42 - 0.2 * Math.sin(t * 4.1 + 3.6) - 0.1 * Math.sin(t * 9.4 + 0.8) - 0.01 * Math.sin(t * 73);
        const top = Math.floor(ridge * rows);
        // La pente donne la lumière : un versant clair, un versant dense.
        const slope = layer ? Math.cos(t * 5.2 + 0.4) : Math.cos(t * 9.4 + 0.8);
        for (let y = Math.max(0, top); y < rows; y++) {
          const deep = (y - top) / rows;
          const edge = y - top < 1 ? 0.6 : 0;
          const ink = edge + (layer ? 0.3 : 0.08) + deep * (layer ? 1.1 : 0.45) + slope * 0.13;
          if (ink > BAYER[(y % 4) * 4 + (x % 4)]) ctx.fillRect(x, y, 1, 1);
        }
      }
    };
    draw();
    const size = new ResizeObserver(draw);
    size.observe(el);
    const theme = new MutationObserver(draw);
    theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => {
      size.disconnect();
      theme.disconnect();
    };
  }, [layer]);

  return <canvas ref={ref} className={layer ? styles.near : styles.far} aria-hidden="true" />;
}
