"use client";

import { useEffect, useRef } from "react";
import data from "./tree-data.json";
import { trackProgress } from "./Progress";
import styles from "./Hero.module.css";

// Repère du dessin : x de -400 à 400, sol à y = 0, cime à 650, racines à -230.
const HALF = 400;
const TOP = 650;
const BOTTOM = 240;
const GROW_MS = 1900;

type Dot = { x: number; y: number; dx: number; dy: number; vx: number; vy: number; size: number; at: number; bud: boolean; root: boolean };

function buildDots() {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const dots: Dot[] = [];
  const add = (packed: number[], root: boolean) => {
    let deepest = 1;
    for (let i = 3; i < packed.length; i += 5) deepest = Math.max(deepest, packed[i]);
    for (let i = 0; i < packed.length; i += 5) {
      const r = packed[i + 2] / 10;
      const tip = packed[i + 4] === 1;
      const count = Math.max(2, Math.round(r * r * 0.5 + 1.4));
      for (let k = 0; k < count; k++) {
        const angle = random() * Math.PI * 2;
        const d = Math.sqrt(random()) * r;
        dots.push({
          x: packed[i] + Math.cos(angle) * d + (random() - 0.5) * 2.2,
          y: -packed[i + 1] + Math.sin(angle) * d + (random() - 0.5) * 4,
          dx: 0, dy: 0, vx: 0, vy: 0,
          size: 1.2 + random() * 1.4,
          at: packed[i + 3] / deepest,
          bud: false,
          root,
        });
      }
      if (tip && !root && random() < 0.55) {
        dots.push({
          x: packed[i] + (random() - 0.5) * 10, y: -packed[i + 1] + (random() - 0.5) * 10,
          dx: 0, dy: 0, vx: 0, vy: 0,
          size: 2.4 + random() * 2.4, at: 1, bud: true, root,
        });
      }
    }
  };
  add(data.tree, false);
  add(data.roots, true);
  return dots;
}

export function HeroTree() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const html = document.documentElement;
    const dots = buildDots();
    let scale = 1, width = 0, height = 0, ratio = 1;
    let grown = 0, rooted = 0, started = 0, frame = 0, visible = true;
    let pointer: { x: number; y: number } | null = null;
    let ink = "", accent = "";
    const still = () => html.dataset.motion === "off";

    const draw = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, el.width, el.height);
      ctx.setTransform(ratio * scale, 0, 0, ratio * scale, (width / 2) * ratio, TOP * scale * ratio);
      for (const bud of [false, true]) {
        ctx.fillStyle = bud ? accent : ink;
        for (const d of dots) {
          if (d.bud !== bud || d.at > (d.root ? rooted : grown)) continue;
          ctx.fillRect(d.x + d.dx, d.y + d.dy, d.size, d.size);
        }
      }
      // La lumière, tenue au creux des branches.
      const lit = Math.max(0, (grown - 0.8) * 5);
      if (lit > 0) {
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(data.light.x, -data.light.y, data.light.r * (1 - (1 - Math.min(1, lit)) ** 3), 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      frame = 0;
      let busy = false;
      if (still()) {
        grown = rooted = 1;
      } else if (html.dataset.intro !== "on") {
        started ||= now;
        grown = Math.min(1, (now - started) / GROW_MS);
        busy = grown < 1;
      }
      for (const d of dots) {
        if (pointer) {
          const x = d.x + d.dx - pointer.x;
          const y = d.y + d.dy - pointer.y;
          const near = x * x + y * y;
          if (near < 4900) {
            const push = (1 - Math.sqrt(near) / 70) * 2.4;
            const angle = Math.atan2(y, x);
            d.vx += Math.cos(angle) * push;
            d.vy += Math.sin(angle) * push;
          }
        }
        if (d.vx || d.vy || d.dx || d.dy) {
          d.vx = (d.vx - d.dx * 0.03) * 0.86;
          d.vy = (d.vy - d.dy * 0.03) * 0.86;
          d.dx += d.vx;
          d.dy += d.vy;
          if (Math.abs(d.dx) + Math.abs(d.dy) + Math.abs(d.vx) + Math.abs(d.vy) < 0.05) d.dx = d.dy = d.vx = d.vy = 0;
          else busy = true;
        }
      }
      draw();
      if (busy) wake();
    };
    const wake = () => {
      if (visible) frame ||= requestAnimationFrame(tick);
    };

    const refresh = () => {
      const css = getComputedStyle(el);
      ink = css.getPropertyValue("color");
      accent = css.getPropertyValue("outline-color");
      width = el.clientWidth;
      height = el.clientHeight;
      ratio = Math.min(2, devicePixelRatio || 1);
      el.width = width * ratio;
      el.height = height * ratio;
      scale = height / (TOP + BOTTOM);
      wake();
    };

    const move = (e: PointerEvent) => {
      if (still() || e.pointerType === "touch") return;
      const box = el.getBoundingClientRect();
      pointer = { x: (e.clientX - box.left - width / 2) / scale, y: (e.clientY - box.top) / scale - TOP };
      wake();
    };
    const leave = () => {
      pointer = null;
    };

    refresh();
    const stop = trackProgress(el, "enter", (p) => {
      if (!still()) rooted = Math.min(1, Math.max(0, (p - 0.55) * 2.4));
      wake();
    });
    const size = new ResizeObserver(refresh);
    size.observe(el);
    const prefs = new MutationObserver(refresh);
    prefs.observe(html, { attributes: true, attributeFilter: ["data-theme", "data-motion", "data-intro"] });
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      wake();
    });
    seen.observe(el);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      stop();
      size.disconnect();
      prefs.disconnect();
      seen.disconnect();
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <canvas
      ref={canvas}
      className={styles.tree}
      style={{ aspectRatio: `${HALF * 2} / ${TOP + BOTTOM}` }}
      role="img"
      aria-label="Un arbre dont les branches s’ouvrent en creux et tiennent une petite lumière."
    />
  );
}
