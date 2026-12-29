"use client";

import { useEffect, useRef } from "react";

const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** Appelle `onChange` avec l'avancée (0 à 1) de l'élément dans la fenêtre. */
export function trackProgress(el: HTMLElement, mode: "pin" | "enter", onChange: (p: number) => void) {
  let frame = 0;
  const update = () => {
    frame = 0;
    const { top, height } = el.getBoundingClientRect();
    const vh = window.innerHeight;
    if (top > vh * 1.2 || top + height < -vh * 0.2) return;
    onChange(clamp(mode === "pin" ? -top / Math.max(1, height - vh) : (vh - top) / Math.max(1, Math.min(height, vh))));
  };
  const request = () => {
    frame ||= requestAnimationFrame(update);
  };
  update();
  addEventListener("scroll", request, { passive: true });
  addEventListener("resize", request);
  return () => {
    cancelAnimationFrame(frame);
    removeEventListener("scroll", request);
    removeEventListener("resize", request);
  };
}

/** Bloc qui expose son avancée en CSS, dans --p. Sans JavaScript, --p reste à 1. */
export function Progress({ children, ...props }: React.ComponentProps<"div">) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => trackProgress(ref.current!, "enter", (p) => ref.current?.style.setProperty("--p", p.toFixed(3))), []);
  return (
    <div ref={ref} {...props}>
      {children}
    </div>
  );
}
