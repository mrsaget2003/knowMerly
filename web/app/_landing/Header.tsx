"use client";

import { useEffect, useRef, useState } from "react";
import { whatsappUrl } from "../site";
import { Icon } from "./icons";
import { Logo } from "./Logo";
import { setPref, usePref } from "./prefs";
import styles from "./Header.module.css";

const links = [
  ["#quotidien", "Au quotidien"],
  ["#facons", "Trois façons"],
  ["#limites", "Ses limites"],
  ["#questions", "Questions"],
] as const;

export function Header() {
  const theme = usePref("theme", "light");
  const motion = usePref("motion", "on");
  const [open, setOpen] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [floating, setFloating] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const header = useRef<HTMLElement>(null);

  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      const y = scrollY;
      if (Math.abs(y - last) < 6) return;
      setHidden(y > last && y > 160);
      setFloating(y > 160);
      last = y;
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!header.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener("keydown", onKey);
    addEventListener("pointerdown", onPointer);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <header ref={header} className={styles.header} data-hidden={(hidden && !open) || undefined} data-floating={floating || undefined}>
      <div className={styles.bar}>
        <a href="#haut" className={styles.logo} aria-label="Merly, haut de la page">
          <Logo />
        </a>
        <div className={styles.tools}>
          <button
            type="button"
            className={styles.tool}
            aria-label={motion === "off" ? "Activer les animations" : "Arrêter les animations"}
            onClick={() => setPref("motion", motion === "off" ? "on" : "off")}
          >
            <Icon name={motion === "off" ? "play" : "pause"} />
          </button>
          <button
            type="button"
            className={styles.tool}
            aria-label={theme === "dark" ? "Passer en clair" : "Passer en sombre"}
            onClick={() => setPref("theme", theme === "dark" ? "light" : "dark")}
          >
            <Icon name={theme === "dark" ? "sun" : "moon"} />
          </button>
          <button
            ref={button}
            type="button"
            className={styles.tool}
            aria-label="Menu"
            aria-expanded={open}
            aria-controls="menu"
            onClick={() => setOpen(!open)}
          >
            <span className={styles.dots} data-open={open || undefined}>
              {Array.from({ length: 9 }, (_, i) => (
                <i key={i} />
              ))}
            </span>
          </button>
        </div>
        <nav id="menu" className={styles.menu} aria-label="Menu principal" hidden={!open}>
          <ul>
            {links.map(([href, label]) => (
              <li key={href}>
                <a href={href} onClick={() => setOpen(false)}>
                  {label}
                </a>
              </li>
            ))}
          </ul>
          <a className="button" href={whatsappUrl} onClick={() => setOpen(false)}>
            Commencer sur WhatsApp
          </a>
        </nav>
      </div>
    </header>
  );
}
