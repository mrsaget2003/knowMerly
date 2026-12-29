"use client";

import { useRef, useState } from "react";
import { fr } from "../site";
import styles from "./Diagram.module.css";

const examples = [
  { name: "Livres", text: [["vous", "Le livre sur les oiseaux, vous l’avez encore ?"], ["merly", "Oui, il est dans la bibliothèque. Je vous l’envoie, ou je vous en parle d’abord ?"]] },
  { name: "Résumés", text: [["vous", "Je n’ai pas le temps de tout lire ce soir."], ["merly", "Je peux vous résumer le livre en quelques lignes. Vous garderez le reste pour dimanche."]] },
  { name: "Souvenirs", text: [["vous", "Retenez que je préfère le thé."], ["merly", "C’est noté. Écrivez /oublier si vous changez d’avis."]] },
  { name: "Rappels", text: [["vous", "Rappelez-moi d’appeler maman à 18 h."], ["merly", "D’accord : aujourd’hui à 18 h, heure d’Haïti. C’est bien cela ?"]] },
  { name: "Devinettes", text: [["merly", "J’ai des villes sans maisons et des rivières sans eau. Que suis-je ?"], ["vous", "Une carte !"], ["merly", "Bravo. À votre tour de m’en poser une."]] },
  { name: "Bonjour du matin", text: [["vous", "Vous pouvez me dire bonjour, le matin ?"], ["merly", "Avec plaisir. Vous pourrez arrêter quand vous voulez."]] },
] as const;

export function Diagram() {
  const [active, setActive] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = examples[active];

  const onKeyDown = (e: React.KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = (active + step + examples.length) % examples.length;
    setActive(next);
    tabs.current[next]?.focus();
  };

  return (
    <figure className={`container ${styles.figure}`}>
      <div className={styles.board}>
        <svg className={styles.lines} viewBox="0 0 1200 420" preserveAspectRatio="none" aria-hidden="true">
          {examples.map((e, i) => {
            const y = 90 + (i % 3) * 120;
            const d = i < 3 ? `M200 ${y}C300 ${y} 280 210 380 210` : `M1000 ${y}C900 ${y} 920 210 820 210`;
            return (
              <g key={e.name} data-active={i === active || undefined}>
                <path d={d} pathLength="100" />
                <path d={d} pathLength="100" className={styles.pulse} />
              </g>
            );
          })}
        </svg>
        <div role="tablist" aria-label="Exemples de ce que fait Merly" className={styles.tabs} onKeyDown={onKeyDown}>
          {examples.map((e, i) => (
            <button
              key={e.name}
              ref={(el) => {
                tabs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={`exemple-${i}`}
              aria-selected={i === active}
              aria-controls="exemple"
              tabIndex={i === active ? 0 : -1}
              onClick={() => setActive(i)}
            >
              {e.name}
            </button>
          ))}
        </div>
        <div role="tabpanel" id="exemple" aria-labelledby={`exemple-${active}`} className={styles.window}>
          <ol key={active}>
            {current.text.map(([who, text]) => (
              <li key={text} data-who={who}>
                <span className="visually-hidden">{who === "vous" ? "Vous : " : "Merly : "}</span>
                {fr(text)}
              </li>
            ))}
          </ol>
        </div>
      </div>
      <figcaption>
        <span>Fig. 1</span> Exemples écrits pour cette page. Ils montrent ce qui est prévu pour le pilote.
      </figcaption>
    </figure>
  );
}
