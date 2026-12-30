"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { contactEmail, mailto } from "../site";
import { mesure } from "./api";
import { Icon } from "./icons";
import { Logo } from "./Logo";
import { setPref, usePref } from "./prefs";
import { pause, play, sfx, tracks, usePlayer } from "./sound";
import styles from "./Header.module.css";

const links = [
  ["/#facons", "Trois façons"],
  ["/#questions", "Questions"],
  ["/documentation", "Documentation"],
  ["/changelog", "Nouveautés"],
] as const;

const more = [
  [mailto("Merly"), "Écrire au créateur"],
  ["/usage", "Usage responsable"],
  ["/confidentialite", "Confidentialité"],
  ["/conditions", "Conditions"],
  ["/credits", "Crédits"],
] as const;

/** Rang dans la cascade, lu par la feuille de style. */
const nth = (n: number, name = "--n") => ({ [name]: n }) as React.CSSProperties;

export function Header() {
  const theme = usePref("theme", "light");
  const motion = usePref("motion", "on");
  const sons = usePref("sons", "on");
  const player = usePlayer();
  const [open, setOpen] = useState<"" | "menu" | "musique">("");
  const [hidden, setHidden] = useState(false);
  const [floating, setFloating] = useState(false);
  const [nuit, setNuit] = useState(false);
  const header = useRef<HTMLElement>(null);

  const show = (panel: "menu" | "musique") => {
    sfx(open === panel ? "fermer" : "ouvrir");
    setOpen(open === panel ? "" : panel);
  };

  useEffect(() => {
    let last = scrollY;
    const onScroll = () => {
      const y = scrollY;
      if (Math.abs(y - last) < 6) return;
      setHidden(y > last && y > 160);
      setFloating(y > 160);
      setNuit((document.querySelector("footer")?.getBoundingClientRect().top ?? 99) < 36);
      last = y;
    };
    addEventListener("scroll", onScroll, { passive: true });
    return () => removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen("");
      header.current?.querySelector<HTMLElement>(`[aria-controls="${open}"]`)?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      if (!header.current?.contains(e.target as Node)) setOpen("");
    };
    addEventListener("keydown", onKey);
    addEventListener("pointerdown", onPointer);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  return (
    <>
      <div className={styles.voile} data-open={open === "menu" || undefined} />
      <header ref={header} className={styles.header} data-hidden={(hidden && !open) || undefined} data-floating={floating || undefined} data-nuit={nuit || undefined} data-menu={open === "menu" || undefined}>
        <svg className="visually-hidden" aria-hidden="true">
          <filter id="goutte">
            <feGaussianBlur stdDeviation="1.7" />
            <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 16 -6" />
          </filter>
        </svg>
        <div className={styles.bar}>
          <Link href="/#haut" className={styles.logo} aria-label="Merly, haut de la page d’accueil">
            <Logo />
          </Link>
          <div className={styles.tools}>
            <button type="button" className={styles.tool} data-muet aria-label="Musique" aria-expanded={open === "musique"} aria-controls="musique" onClick={() => show("musique")}>
              <span className={styles.barres} data-joue={player.playing || undefined}>
                <i />
                <i />
                <i />
                <i />
                <i />
              </span>
            </button>
            <button type="button" className={styles.tool} aria-label={theme === "dark" ? "Passer en clair" : "Passer en sombre"} onClick={() => setPref("theme", theme === "dark" ? "light" : "dark")}>
              <span className={styles.astre}>
                <span className={styles.soleil}>
                  <Icon name="sun" live />
                </span>
                <span className={styles.lune}>
                  <Icon name="moon" live />
                </span>
              </span>
            </button>
            <button type="button" className={styles.tool} data-muet aria-label="Menu" aria-expanded={open === "menu"} aria-controls="menu" onClick={() => show("menu")}>
              <span className={styles.dots} data-open={open === "menu" || undefined}>
                {Array.from({ length: 9 }, (_, i) => (
                  <i key={i} style={nth(i, "--i")} />
                ))}
              </span>
            </button>
          </div>

          <div id="musique" className={styles.musique} role="group" aria-label="Musique" inert={open !== "musique"} data-open={open === "musique" || undefined}>
            <div className={styles.commandes}>
              <p>{player.failed ? "Lecture impossible" : player.playing ? "En cours" : "En pause"}</p>
              <button
                type="button"
                className={styles.tool}
                aria-label={player.playing ? "Mettre en pause" : "Lire"}
                onClick={() => {
                  if (player.playing) return pause();
                  mesure("musique");
                  play();
                }}
              >
                <Icon name={player.playing ? "pause" : "play"} active />
              </button>
              <button type="button" className={styles.tool} aria-label="Piste suivante" onClick={() => play((player.track + 1) % tracks.length)}>
                <Icon name="skip-next" active />
              </button>
            </div>
            <div className={`fondu ${styles.pistes}`}>
              {(["Lofi", "Instrumental"] as const).map((genre) => (
                <section key={genre} aria-label={genre}>
                  <p>{genre}</p>
                  <ul>
                    {tracks.map((track, i) => track.genre === genre && (
                      <li key={track.file}>
                        <button type="button" aria-current={player.track === i || undefined} onClick={() => play(i)}>
                          <span>{track.title}</span>
                          <span>{track.length}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
            <label className={styles.choix}>
              <span>Sons de l’interface</span>
              <input type="checkbox" role="switch" checked={sons !== "off"} onChange={(e) => setPref("sons", e.target.checked ? "on" : "off")} />
            </label>
          </div>

          <nav id="menu" className={styles.menu} aria-label="Menu principal" inert={open !== "menu"} data-open={open === "menu" || undefined}>
            <ul className={`fondu ${styles.grands}`}>
              {links.map(([href, label], i) => (
                <li key={href} style={nth(i)}>
                  <Link href={href} onClick={() => setOpen("")}>
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className={styles.bas}>
              <div>
                <h2>Plus</h2>
                <ul className="fondu">
                  {more.map(([href, label], i) => (
                    <li key={href} style={nth(i + 4)}>
                      <Link href={href} onClick={() => setOpen("")} title={href.startsWith("mailto") ? contactEmail : undefined}>
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <a className={styles.carte} href="#acces" style={nth(6)} data-mesure="acces-menu" onClick={() => setOpen("")}>
                <span>
                  Demander un accès
                  <Icon name="arrow-right" size={20} active />
                </span>
              </a>
            </div>
            <label className={`${styles.choix} ${styles.mouvement}`} style={nth(9)}>
              <span>Animations</span>
              <input type="checkbox" role="switch" checked={motion !== "off"} onChange={(e) => setPref("motion", e.target.checked ? "on" : "off")} />
            </label>
          </nav>
        </div>
      </header>
    </>
  );
}
