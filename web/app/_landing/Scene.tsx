"use client";

import { useEffect, useRef } from "react";
import { fr } from "../site";
import { trackProgress } from "./Progress";
import { Logo } from "./Logo";
import styles from "./Scene.module.css";

const messages = [
  ["vous", "Journée difficile. Je ne sais même pas par où commencer."],
  ["merly", "Alors ne commencez pas par le début. Qu’est-ce qui pèse le plus, là, maintenant ?"],
  ["vous", "Ma sœur. On ne se parle plus."],
  ["merly", "C’est lourd, une sœur à qui on ne parle plus. Vous voulez m’en dire un peu plus ?"],
] as const;

const motes = Array.from({ length: 16 }, (_, i) => ({
  left: `${(i * 37 + 11) % 100}%`,
  top: `${(i * 23 + 7) % 62}%`,
  animationDelay: `${-((i * 1.7) % 9)}s`,
  "--size": `${3 + (i % 3) * 2}px`,
}));

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);

/** Scène épinglée : on part de l'écran du téléphone, puis on recule jusqu'à la chambre. */
export function Scene() {
  const section = useRef<HTMLElement>(null);
  const world = useRef<HTMLDivElement>(null);
  const screen = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = section.current!;
    const html = document.documentElement;
    let last = 1;
    const apply = (p: number) => {
      last = p;
      const still = html.dataset.motion === "off";
      const out = still ? 1 : ease(Math.min(1, Math.max(0, (p - 0.04) / 0.5)));
      const full = Math.max(innerWidth / screen.current!.offsetWidth, innerHeight / screen.current!.offsetHeight) * 1.35;
      world.current!.style.transform = `scale(${full ** (1 - out)})`;
      el.style.setProperty("--word", String(still ? 0 : 1 - Math.min(1, Math.max(0, (p - 0.16) / 0.1))));
      el.style.setProperty("--pill", String(Math.min(1, Math.max(0, out * 4 - 3))));
      el.dataset.step = still ? "4" : String(Math.min(4, Math.max(0, Math.floor((p - 0.36) / 0.11))));
    };
    const stop = trackProgress(el, "pin", apply);
    const prefs = new MutationObserver(() => apply(last));
    prefs.observe(html, { attributes: true, attributeFilter: ["data-motion"] });
    return () => {
      stop();
      prefs.disconnect();
    };
  }, []);

  return (
    <section ref={section} className={styles.scene} data-step="4" aria-label="Un exemple de conversation">
      <div className={styles.sticky}>
        <div ref={world} className={styles.world}>
          <svg className={styles.view} viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <path fill="#cfe2ee" d="M0 0h1440v900H0z" />
            <path fill="#dfecf4" d="M0 330h1440v570H0z" />
            <path fill="#edf5fa" d="M0 440h1440v460H0z" />
            <circle fill="#ffffff" cx="1050" cy="352" r="62" />
            <path fill="#a9c9db" d="M0 470C120 420 190 330 300 338c90 6 130 96 230 92 110-4 170-120 290-112 110 8 160 128 280 126 120-2 200-92 340-70v526H0z" />
            <path fill="#7fabc3" d="M0 560c90-20 160-96 270-86 120 10 170 90 300 84 140-6 220-92 350-80 130 14 170 84 290 74 90-8 150-40 230-34v382H0z" />
            <path fill="#4f8199" d="M0 640c150-46 270-60 420-34 170 30 260 44 430 8 200-42 400-40 590 8v278H0z" />
            <g fill="#2b5970">
              <path d="M0 716c240-40 480-44 720-20s480 20 720-16v220H0z" />
              <path d="M176 706c-4-60 2-104 16-150l8 2c-10 46-14 92-10 148z" />
              <path d="M196 560c-30-30-70-32-98-8 34-8 64-6 92 14-36-8-66 8-78 42 22-26 48-36 80-34-22 14-30 38-22 66 6-28 16-46 34-58 10 24 8 46-4 70 24-20 32-44 24-72 24 10 36 28 42 54 10-32-2-56-34-66 32-8 56 0 80 20-14-34-46-48-84-36 18-24 42-32 74-28-32-20-74-10-106 36z" />
              <path d="M1244 704c0-40 4-74 14-104l7 2c-8 32-10 64-7 102z" />
              <path d="M1262 604c-22-22-52-24-72-6 25-6 47-4 68 10-27-6-49 6-58 31 16-19 36-27 59-25-16 10-22 28-16 49 4-21 12-34 25-43 7 18 6 34-3 52 18-15 24-33 18-53 18 7 27 21 31 40 7-24-1-41-25-49 24-6 41 0 59 15-10-25-34-36-62-27 13-18 31-24 55-21-24-15-55-7-79 27z" />
            </g>
          </svg>
          <div className={styles.motes} aria-hidden="true">
            {motes.map((style, i) => (
              <i key={i} style={style} />
            ))}
          </div>
          <div className={styles.frame} aria-hidden="true" />
          <div className={styles.table} aria-hidden="true">
            <svg className={styles.books} viewBox="0 0 260 120">
              <path fill="#7cc4e8" d="M10 92h210v22H10z" />
              <path fill="#dceaf3" d="M26 68h180v24H26z" />
              <path fill="#2b5970" d="M4 46h196v22H4z" />
              <path fill="#0f2833" d="M30 92h8v22h-8zM184 68h8v24h-8zM24 46h6v22h-6zm12 0h3v22h-3z" />
            </svg>
            <svg className={styles.cup} viewBox="0 0 120 90">
              <path fill="#f5f5f5" d="M8 22h78v26c0 24-14 38-39 38S8 72 8 48z" />
              <path fill="none" stroke="#f5f5f5" strokeWidth="8" d="M84 34h10c20 0 20 30-4 30h-8" />
              <path fill="#2b5970" d="M8 22h78v8H8z" />
            </svg>
          </div>
          <div className={styles.phone}>
            <div ref={screen} className={styles.screen}>
              <p className={styles.label}>Exemple écrit pour cette page</p>
              <ol>
                {messages.map(([who, text], i) => (
                  <li key={text} className={styles[who]} style={{ "--i": i + 1 } as React.CSSProperties}>
                    <span className="visually-hidden">{who === "vous" ? "Vous : " : "Merly : "}</span>
                    {fr(text)}
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
        <Logo className={styles.word} />
        <a href="#quotidien" className={styles.pill}>
          Voir ce qu’elle fait
        </a>
      </div>
    </section>
  );
}
