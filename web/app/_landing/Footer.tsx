"use client";

import Link from "next/link";
import { useRef } from "react";
import { contactEmail, mailto, portfolioUrl, sourceUrl, whatsappUrl } from "../site";
import { gsap, ScrollTrigger, useGSAP } from "./gsap";
import { Icon, type IconName } from "./icons";
import { usePref } from "./prefs";
import styles from "./Footer.module.css";

const links: [string, string, IconName][] = [
  ["/#facons", "Trois façons", "hand-heart"],
  ["/documentation", "Documentation", "document-text"],
  ["/#questions", "Questions", "question-circle"],
  ["/changelog", "Nouveautés", "history"],
  ["/usage#besoin-d-aide-maintenant", "Besoin d’aide", "heart-shine"],
  ["/usage", "Usage responsable", "shield-check"],
  [sourceUrl, "Code source", "code-square"],
  ["/confidentialite", "Confidentialité", "lock-keyhole-minimalistic"],
  [portfolioUrl, "Portfolio du créateur", "user-id"],
  ["/conditions", "Conditions", "diploma"],
  ["/credits", "Crédits", "smile-circle"],
];

export function Footer() {
  const root = useRef<HTMLElement>(null);
  const motion = usePref("motion", "off");
  const open = !whatsappUrl.startsWith("#");

  useGSAP(
    () => {
      if (motion === "off") return;
      // Le mot se lève derrière les fleurs, lettre après lettre, pendant que la lumière passe.
      gsap
        .timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: "[data-paysage]", start: "top 92%", end: "bottom bottom", scrub: 0.5 } })
        .fromTo("[data-lettre]", { yPercent: 118, rotation: 7 }, { yPercent: 0, rotation: 0, duration: 1, stagger: 0.09, ease: "power2.out" }, 0)
        .fromTo("[data-soleil]", { xPercent: -420 }, { xPercent: 0, duration: 2 }, 0)
        .fromTo("[data-soleil]", { yPercent: 40 }, { yPercent: 0, duration: 2, ease: "sine.out" }, 0)
        .fromTo("[data-crete]", { yPercent: 30 }, { yPercent: 0, duration: 2 }, 0)
        .fromTo("[data-fleurs]", { yPercent: 26, scale: 1.12 }, { yPercent: 0, scale: 1, duration: 2 }, 0);

      // Un vent léger, seulement quand les fleurs sont à l'écran.
      const wind = gsap.fromTo("[data-vent]", { skewX: -0.7 }, { skewX: 0.7, duration: 4.5, ease: "sine.inOut", repeat: -1, yoyo: true, paused: true });
      ScrollTrigger.create({ trigger: "[data-paysage]", start: "top bottom", end: "bottom top", onToggle: ({ isActive }) => (isActive ? wind.play() : wind.pause()) });

      // Une réponse ou une liste plus longue change la hauteur de la page : les repères sont recalculés.
      const refresh = gsap.delayedCall(0.25, () => ScrollTrigger.refresh()).pause();
      let height = document.body.offsetHeight;
      const observer = new ResizeObserver(() => {
        if (document.body.offsetHeight === height) return;
        height = document.body.offsetHeight;
        refresh.restart(true);
      });
      observer.observe(document.body);
      return () => observer.disconnect();
    },
    { scope: root, dependencies: [motion], revertOnUpdate: true },
  );

  return (
    <footer ref={root} id="commencer" className={`arc rails ${styles.footer}`}>
      <div className={`container ${styles.top}`}>
        <div className={styles.start}>
          <h2>Quand vous voulez.</h2>
          <p>Merly est en pilote privé : elle ne répond qu’aux personnes invitées. Quatre questions suffisent pour demander un accès, ou proposer votre aide.</p>
          <a className="button" href={whatsappUrl} data-mesure={open ? "whatsapp" : "acces-bas"}>
            {open ? "Commencer sur WhatsApp" : "Demander un accès"}
          </a>
        </div>
        <nav aria-label="Pied de page">
          <ul className="fondu">
            {links.map(([href, label, icon]) => (
              <li key={href}>
                <Link href={href}>
                  <Icon name={icon} live />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className={styles.land}>
        <div className={styles.view} data-paysage>
          <div className={styles.ridge} data-crete />
          <div className={styles.sun} data-soleil />
          <p className={styles.giant}>
            <a href={mailto("Merly")} aria-label={`Écrivez-nous, à ${contactEmail}`} data-libelle="Ouvrir un e-mail" data-mesure="ecrire">
              {Array.from("Écrivez-nous").map((letter, i) => (
                <span key={i} data-lettre aria-hidden="true" style={{ "--i": i } as React.CSSProperties}>
                  {letter}
                </span>
              ))}
            </a>
          </p>
          <div className={styles.flowers} data-fleurs>
            <div data-vent />
          </div>
        </div>
      </div>
    </footer>
  );
}
