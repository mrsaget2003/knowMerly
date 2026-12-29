"use client";

import { useEffect, useRef, useState } from "react";
import { Symbol } from "./Logo";
import { setPref, usePref } from "./prefs";
import styles from "./Intro.module.css";

type Point = { x: number; y: number };

/** Le tracé fait-il presque un tour complet autour de son centre ? */
function isCircle(points: Point[]) {
  if (points.length < 12) return false;
  const cx = points.reduce((sum, p) => sum + p.x, 0) / points.length;
  const cy = points.reduce((sum, p) => sum + p.y, 0) / points.length;
  const radii = points.map((p) => Math.hypot(p.x - cx, p.y - cy));
  const mean = radii.reduce((a, b) => a + b, 0) / radii.length;
  if (mean < 28) return false;
  let turned = 0;
  for (let i = 1; i < points.length; i++) {
    let step = Math.atan2(points[i].y - cy, points[i].x - cx) - Math.atan2(points[i - 1].y - cy, points[i - 1].x - cx);
    if (step > Math.PI) step -= 2 * Math.PI;
    if (step < -Math.PI) step += 2 * Math.PI;
    turned += step;
  }
  return Math.abs(turned) > 1.65 * Math.PI && Math.min(...radii) > mean * 0.4;
}

export function Intro() {
  const intro = usePref("intro", "off");
  const [hint, setHint] = useState("Cliquez, puis dessinez sans relâcher.");
  const [done, setDone] = useState(false);
  const path = useRef<SVGPathElement>(null);
  const skip = useRef<HTMLButtonElement>(null);
  const points = useRef<Point[] | null>(null);
  const on = intro === "on";

  useEffect(() => {
    if (!on) return;
    const page = document.getElementById("page");
    page?.setAttribute("inert", "");
    skip.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPref("intro", "off");
    };
    addEventListener("keydown", onKey);
    return () => {
      removeEventListener("keydown", onKey);
      page?.removeAttribute("inert");
    };
  }, [on]);

  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(() => setPref("intro", "off"), 1300);
    return () => clearTimeout(timer);
  }, [done]);

  const draw = () => path.current?.setAttribute("d", points.current?.length ? "M" + points.current.map((p) => `${p.x} ${p.y}`).join("L") : "");

  return (
    <div
      className={styles.intro}
      role="dialog"
      aria-modal="true"
      aria-labelledby="intro-titre"
      data-done={done || undefined}
      onPointerDown={(e) => {
        if (done || (e.target as Element).closest("button")) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        points.current = [{ x: e.clientX, y: e.clientY }];
        draw();
      }}
      onPointerMove={(e) => {
        if (done || !points.current) return;
        points.current.push({ x: e.clientX, y: e.clientY });
        draw();
      }}
      onPointerUp={() => {
        if (done || !points.current) return;
        if (isCircle(points.current)) {
          setDone(true);
        } else {
          setHint("Presque. Faites le tour en entier, ou passez.");
          points.current = null;
          draw();
          return;
        }
        points.current = null;
      }}
      onPointerCancel={() => {
        points.current = null;
        draw();
      }}
    >
      <svg className={styles.ink} aria-hidden="true">
        <path ref={path} />
      </svg>
      <Symbol className={styles.symbol} />
      <div className={styles.text}>
        <p id="intro-titre">Tracez un cercle.</p>
        <p aria-live="polite">{hint}</p>
      </div>
      <button ref={skip} type="button" className={styles.skip} onClick={() => setPref("intro", "off")}>
        <kbd>Échap</kbd> pour passer
      </button>
    </div>
  );
}
