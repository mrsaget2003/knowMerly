"use client";

import { useRef, useState } from "react";
import { gsap, useGSAP } from "./gsap";
import { Icon } from "./icons";
import { usePref } from "./prefs";
import styles from "./Ways.module.css";

const ways = [
  {
    name: "Écouter",
    icon: "hand-heart",
    text: "Vous écrivez comme cela vient. Elle reformule, pose une question à la fois et ne vous retient jamais.",
    groups: [
      ["Dans la conversation", "chat-round-dots", ["Des réponses de 2 à 4 phrases", "Une seule question à la fois", "Le vous, sauf si vous préférez le tu"]],
      ["Quand c’est difficile", "heart-shine", ["Un ton sérieux, sans blague", "Une invitation à joindre un proche", "Des lignes d’aide"]],
      ["Pour sourire", "smile-circle", ["Des devinettes", "Action ou vérité, en douceur"]],
    ],
  },
  {
    name: "Retrouver",
    icon: "book-bookmark",
    text: "Un sujet ou un titre à moitié oublié suffit. Elle cherche dans la bibliothèque, puis envoie le livre ou le résume.",
    groups: [
      ["Bibliothèque", "book-2", ["Chercher un livre", "Voir la liste", "Le recevoir dans la conversation", "En demander un résumé"]],
      ["Mémoire", "notebook-bookmark", ["Ce qui compte pour vous", "/memoire pour tout relire", "/oublier pour retirer un souvenir", "/effacer pour supprimer l’historique"]],
    ],
  },
  {
    name: "Rappeler",
    icon: "bell",
    text: "Vous lui dites quand. Elle confirme le jour et l’heure, puis vous écrit au bon moment.",
    groups: [
      ["Rappels", "alarm", ["À l’heure d’Haïti", "Confirmés avant d’être créés", "Avec vos tâches du jour"]],
      ["Le matin", "sunrise", ["Un bonjour quotidien", "Désactivé tant que vous ne le demandez pas"]],
      ["Le reste du temps", "moon-sleep", ["Elle n’écrit jamais la première"]],
    ],
  },
] as const;

export function Ways() {
  const root = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const seen = useRef(false);
  const motion = usePref("motion", "off");

  // Arrivée de la section : les filets se tirent, les croix tournent, le titre monte.
  useGSAP(
    () => {
      if (motion === "off") return;
      const tl = gsap.timeline({ scrollTrigger: { trigger: "[data-titre]", start: "top 82%", once: true } });
      tl.from("[data-titre] span > span", { yPercent: 115, duration: 0.9, stagger: 0.07, ease: "power3.out" })
        .from("[data-filet]", { scaleX: 0, duration: 1.1, ease: "power3.inOut" }, 0.1)
        .from("[data-montant]", { scaleY: 0, duration: 0.9, ease: "power3.inOut" }, 0.45)
        .from("[data-croix]", { scale: 0, rotation: -180, duration: 0.7, stagger: 0.08, ease: "back.out(2)" }, 0.7);
    },
    { scope: root, dependencies: [motion], revertOnUpdate: true },
  );

  // Chaque façon ouverte : les coches se tracent une à une.
  useGSAP(
    () => {
      if (motion === "off") return;
      const panel = `#facon-${active}`;
      gsap
        .timeline({ scrollTrigger: seen.current ? undefined : { trigger: "[data-liste]", start: "top 72%", once: true, onEnter: () => (seen.current = true) } })
        .from(`${panel} li`, { autoAlpha: 0, y: 14, duration: 0.45, stagger: 0.045, ease: "power2.out" })
        .from(`${panel} li svg`, { scale: 0, duration: 0.4, stagger: 0.045, ease: "back.out(2.4)" }, 0.08)
        .fromTo(`${panel} li path:last-child`, { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 0.35, stagger: 0.045, ease: "power2.out" }, 0.25);
    },
    { scope: root, dependencies: [active, motion], revertOnUpdate: true },
  );

  return (
    <section ref={root} id="facons" className={`arc rails ${styles.section}`} aria-labelledby="facons-titre">
      <div className={`container ${styles.intro}`}>
        <h2 id="facons-titre" data-titre>
          {"Elle est là de trois façons.".split(" ").map((word) => (
            <span key={word} className={styles.word}>
              <span>{word}</span>{" "}
            </span>
          ))}
        </h2>
        <p>Selon ce dont vous avez besoin.</p>
      </div>

      <div className={styles.filet} data-filet />
      <div className={`container ${styles.ways}`}>
        {["hg", "hm", "hd", "bg", "bm", "bd"].map((corner) => (
          <i key={corner} className={styles.croix} data-coin={corner} data-croix />
        ))}
        <div className={styles.names}>
          {ways.map((way, i) => (
            <div key={way.name} className={styles.way} data-open={i === active || undefined}>
              <h3>
                <button type="button" aria-expanded={i === active} aria-controls={`facon-${i}`} onClick={() => setActive(i)}>
                  <Icon name={way.icon} size={34} active={i === active} />
                  {way.name}
                </button>
              </h3>
              <div className={styles.fold} inert={i !== active}>
                <p>{way.text}</p>
              </div>
            </div>
          ))}
        </div>
        <div className={styles.montant} data-montant />
        <div className={styles.details} data-liste>
          {ways.map((way, i) => (
            <div key={way.name} id={`facon-${i}`} className={styles.panel} data-open={i === active || undefined} inert={i !== active}>
              {way.groups.map(([title, icon, items]) => (
                <div key={title} className={styles.group}>
                  <h4>
                    <Icon name={icon} />
                    {title}
                  </h4>
                  <ul>
                    {items.map((item) => (
                      <li key={item}>
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                          <path className={styles.fond} d="M12 .8C20 .8 23.200 4 23.200 12S20 23.200 12 23.200.8 20 .8 12 4 .8 12 .8Z" />
                          <path className={styles.trait} pathLength="1" d="m7.2 12.4 3.2 3.2 6.4-7" />
                        </svg>
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <div className={styles.filet} data-filet />
      <div className={styles.air} />
    </section>
  );
}
