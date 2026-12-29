"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { mesure } from "./api";
import { gsap } from "./gsap";
import { CURVE } from "./Logo";
import { usePref } from "./prefs";
import { sfx } from "./sound";
import styles from "./Ambiance.module.css";

const TARGET = "a, button, label, [data-libelle]";

/** Curseur : le point du logo suit la souris, la courbe le rattrape. Et les sons de toute l'interface. */
export function Ambiance() {
  const root = useRef<HTMLDivElement>(null);
  const motion = usePref("motion", "off");
  const path = usePathname();

  useEffect(() => mesure("page"), [path]);

  useEffect(() => {
    let over: Element | null = null;
    const onOver = (e: PointerEvent) => {
      const target = (e.target as Element).closest?.(TARGET) ?? null;
      if (target && target !== over && e.pointerType === "mouse") sfx("survol");
      over = target;
    };
    const onClick = (e: MouseEvent) => {
      const target = (e.target as Element).closest?.("a, button");
      if (target && !target.hasAttribute("data-muet")) sfx("clic");
      const event = target?.getAttribute("data-mesure");
      if (event) mesure(event);
    };
    addEventListener("pointerover", onOver, { passive: true });
    addEventListener("click", onClick);
    return () => {
      removeEventListener("pointerover", onOver);
      removeEventListener("click", onClick);
    };
  }, []);

  useEffect(() => {
    const el = root.current!;
    if (motion === "off" || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    const page = document.documentElement;
    const [point, curve] = [el.querySelector("[data-pt]"), el.querySelector("[data-arc]")];
    const label = el.querySelector("[data-mot-curseur]")!;
    const x = gsap.quickTo(curve, "x", { duration: 0.32, ease: "power3" });
    const y = gsap.quickTo(curve, "y", { duration: 0.32, ease: "power3" });
    const setX = gsap.quickSetter(point, "x", "px");
    const setY = gsap.quickSetter(point, "y", "px");
    let dialog: Element | null = null;

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      if (page.dataset.curseur !== "on") {
        page.dataset.curseur = "on";
        gsap.set(curve, { x: e.clientX, y: e.clientY });
      }
      // Une fenêtre modale s'affiche au-dessus de tout : le curseur repasse devant elle.
      const open = document.querySelector("dialog[open]");
      if (!el.matches(":popover-open") || open !== dialog) {
        if (el.matches(":popover-open")) el.hidePopover();
        el.showPopover();
        dialog = open;
      }
      setX(e.clientX);
      setY(e.clientY);
      x(e.clientX);
      y(e.clientY);
      const target = e.target as Element;
      const text = target.closest("[data-libelle]")?.getAttribute("data-libelle") ?? "";
      el.dataset.etat = text ? "mot" : target.closest("input, textarea") ? "texte" : target.closest(TARGET) ? "lien" : "";
      if (text) label.textContent = text;
    };
    const onLeave = () => (el.dataset.etat = "absent");
    const press = () => (el.dataset.appui = "");
    const release = () => delete el.dataset.appui;
    addEventListener("pointermove", onMove, { passive: true });
    page.addEventListener("pointerleave", onLeave);
    addEventListener("pointerdown", press);
    addEventListener("pointerup", release);
    return () => {
      removeEventListener("pointermove", onMove);
      page.removeEventListener("pointerleave", onLeave);
      removeEventListener("pointerdown", press);
      removeEventListener("pointerup", release);
      delete page.dataset.curseur;
      if (el.matches(":popover-open")) el.hidePopover();
    };
  }, [motion]);

  return (
    <div ref={root} className={styles.curseur} popover="manual" aria-hidden="true">
      <div className={styles.arc} data-arc>
        <svg viewBox="0 0 100 100">
          <path d={CURVE} />
        </svg>
      </div>
      <div className={styles.point} data-pt>
        <i />
        <span data-mot-curseur />
      </div>
    </div>
  );
}
