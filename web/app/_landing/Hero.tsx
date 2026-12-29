"use client";

import { useRef } from "react";
import { fr, whatsappUrl } from "../site";
import { gsap, useGSAP } from "./gsap";
import { Symbol } from "./Logo";
import { usePref } from "./prefs";
import styles from "./Hero.module.css";

const title = ["Mieux comprendre,", "se sentir écouté."];

const messages = [
  ["vous", "Journée difficile. Je ne sais même pas par où commencer."],
  ["merly", "Alors ne commencez pas par le début. Qu’est-ce qui pèse le plus, là, maintenant ?"],
  ["vous", "Ma sœur. On ne se parle plus."],
  ["merly", "C’est lourd, une sœur à qui on ne parle plus. Vous voulez m’en dire un peu plus ?"],
] as const;

/** Un plan de montagne : le défilement déplace .plan, le pointeur .drift, l'arrivée .photo. */
function Plan({ index }: { index: number }) {
  return (
    <div className={styles.plan} data-plan={index}>
      <div className={styles.drift} data-drift={index}>
        <div className={styles.photo} />
      </div>
    </div>
  );
}

export function Hero() {
  const root = useRef<HTMLElement>(null);
  const motion = usePref("motion", "off");

  useGSAP(
    () => {
      if (motion === "off") return;
      const plan = (i: number) => `[data-plan="${i}"]`;
      const bubbles = gsap.utils.toArray<HTMLElement>("[data-message]");
      const typing = gsap.utils.toArray<HTMLElement>("[data-typing]");

      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: root.current, start: "top top", end: () => `+=${root.current!.offsetHeight - innerHeight * 2}`, scrub: 0.6, invalidateOnRefresh: true },
      });

      // 1. La caméra avance dans la vallée : plus un plan est proche, plus il bouge.
      tl.to("[data-text] > *", { y: -90, autoAlpha: 0, duration: 1.5, stagger: 0.12, ease: "power1.in" }, 0)
        .to(plan(0), { yPercent: -3, scale: 1.04, duration: 5 }, 0)
        .to(plan(1), { yPercent: -2, scale: 1.12, duration: 5 }, 0)
        .to(plan(2), { yPercent: 3, scale: 1.24, duration: 5 }, 0)
        .to(plan(3), { yPercent: 12, scale: 1.42, duration: 5 }, 0)
        .to(plan(4), { yPercent: 62, scale: 1.9, duration: 5, ease: "power1.in" }, 0)
        .to("[data-light]", { x: () => innerWidth * 0.13, y: () => -innerHeight * 0.3, scale: 1.35, duration: 5, ease: "power1.out" }, 0)
        // 2. Le téléphone se lève derrière la colline la plus proche.
        .fromTo("[data-phone]", { y: () => innerHeight * 0.95, rotationX: 52, rotationZ: -7 }, { y: 0, rotationX: 0, rotationZ: 0, duration: 3, ease: "power2.out" }, 1);

      // 3. La conversation s'écrit au fil du défilement.
      let at = 3.4;
      bubbles.forEach((bubble, i) => {
        const dots = typing[(i - 1) / 2];
        if (bubble.dataset.message === "merly" && dots) {
          tl.fromTo(dots, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.25 }, at).to(dots, { autoAlpha: 0, duration: 0.12 }, at + 0.75);
          at += 0.8;
        }
        tl.fromTo(bubble, { autoAlpha: 0, y: 26, scale: 0.86 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.5, ease: "back.out(1.6)" }, at);
        at += 0.95;
      });
      tl.to({}, { duration: 0.6 }, at);

      // Le pointeur donne un peu de profondeur, seulement avec une souris.
      const media = gsap.matchMedia();
      media.add("(hover: hover) and (pointer: fine)", () => {
        const layers = gsap.utils.toArray<HTMLElement>("[data-drift]", root.current).map((el) => ({
          depth: Number(el.dataset.drift) + 1,
          x: gsap.quickTo(el, "x", { duration: 0.9, ease: "power3" }),
          y: gsap.quickTo(el, "y", { duration: 0.9, ease: "power3" }),
        }));
        const move = (e: PointerEvent) => {
          const dx = e.clientX / innerWidth - 0.5;
          const dy = e.clientY / innerHeight - 0.5;
          layers.forEach(({ depth, x, y }) => {
            x(dx * -7 * depth);
            y(dy * -2.5 * depth);
          });
        };
        const el = root.current!;
        el.addEventListener("pointermove", move, { passive: true });
        return () => el.removeEventListener("pointermove", move);
      });
      return () => media.revert();
    },
    { scope: root, dependencies: [motion], revertOnUpdate: true },
  );

  return (
    <section ref={root} id="haut" className={styles.hero}>
      <div className={styles.scene}>
        <div className={styles.land} aria-hidden="true">
          <Plan index={0} />
          <div className={styles.light} data-light>
            <div data-drift="0">
              <i />
            </div>
          </div>
          <Plan index={1} />
          <Plan index={2} />
          <Plan index={3} />
        </div>

        <div className={styles.stage}>
          <div className={styles.phone} data-phone>
            <div className={styles.screen}>
              <div className={styles.contact}>
                <Symbol />
                <div>
                  <p>Merly</p>
                  <p>Exemple écrit pour cette page</p>
                </div>
              </div>
              <ol>
                {messages.map(([who, text]) => (
                  <li key={text} className={styles[who]}>
                    {who === "merly" && (
                      <span className={styles.typing} data-typing aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                    <p data-message={who}>
                      <span className="visually-hidden">{who === "vous" ? "Vous : " : "Merly : "}</span>
                      {fr(text)}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>

        <div className={`${styles.land} ${styles.near}`} aria-hidden="true">
          <Plan index={4} />
        </div>

        <div className={styles.text} data-text>
          <h1>
            {title.map((line, l) => (
              <span key={line} className={styles.line}>
                {line.split(" ").map((word, w) => (
                  <span key={word} className={styles.word}>
                    <span style={{ "--i": l * 2 + w } as React.CSSProperties}>{word}</span>{" "}
                  </span>
                ))}
              </span>
            ))}
          </h1>
          <p className={styles.lead}>Merly est une confidente IA. Vous lui écrivez sur WhatsApp, elle vous écoute.</p>
          <div className={styles.start}>
            <a className="button" href={whatsappUrl}>
              Commencer sur WhatsApp
            </a>
            <p>Pilote privé, sur invitation.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
