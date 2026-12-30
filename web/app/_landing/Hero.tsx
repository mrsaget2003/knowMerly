"use client";

import { useRef } from "react";
import { fr, whatsappUrl } from "../site";
import { gsap, type ScrollTrigger, useGSAP } from "./gsap";
import { Icon } from "./icons";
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
      const $ = <T extends HTMLElement>(selector: string) => root.current!.querySelector<T>(selector)!;
      const [track, view, phone, screen, avatar, mark] = ["[data-piste]", "[data-cadre]", "[data-phone]", "[data-ecran]", "[data-avatar]", "[data-marque]"].map((s) => $(s));
      const bubbles = gsap.utils.toArray<HTMLElement>("[data-message]");
      const typing = gsap.utils.toArray<HTMLElement>("[data-typing]");

      // 1. Le paysage passe : plus un plan est loin, plus il s'attarde.
      gsap
        .timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: "[data-scene]", start: "top top", end: "bottom top", scrub: true } })
        .to("[data-plan='0'], [data-light]", { y: () => innerHeight * 0.34 }, 0)
        .to("[data-plan='1']", { y: () => innerHeight * 0.26 }, 0)
        .to("[data-plan='2']", { y: () => innerHeight * 0.18 }, 0)
        .to("[data-plan='3']", { y: () => innerHeight * 0.1 }, 0)
        .to("[data-text]", { y: () => innerHeight * 0.16 }, 0);

      // 2. La lumière tombe dans le creux : le logo se forme au milieu de l'écran.
      gsap
        .timeline({ scrollTrigger: { trigger: track, start: "top 62%", end: "top top", scrub: 0.4 } })
        .fromTo("[data-marque] path", { scale: 0.7, rotation: -26, autoAlpha: 0 }, { scale: 1, rotation: 0, autoAlpha: 1, duration: 0.7, ease: "power2.out" }, 0)
        .fromTo("[data-marque] circle", { y: -120, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: 0.75, ease: "power2.in" }, 0.25);

      // 3. On était dans l'écran : la caméra recule jusqu'au téléphone, s'arrête le temps de la conversation, puis découvre la pièce.
      const dedans = () => Math.max(view.offsetWidth / screen.offsetWidth, view.offsetHeight / screen.offsetHeight) * 1.14;
      const piece = () => {
        const [w, h] = [view.offsetWidth, view.offsetHeight];
        const size = h > w ? Math.max(h * 0.42, w / 1.88, h / 2.46) : Math.max(h * 0.62, w / 3.36, h / 1.88);
        return size / phone.offsetHeight;
      };
      /** Écart entre le centre de l'avatar et celui du téléphone, sans tenir compte des transformations. */
      const vers = (axis: "Left" | "Top", side: "Width" | "Height") => () => {
        let total = (avatar[`offset${side}`] - phone[`offset${side}`]) / 2;
        for (let el: HTMLElement | null = avatar; el && el !== phone; el = el.offsetParent as HTMLElement | null) total += el[`offset${axis}`];
        return total;
      };

      /** Hors de la scène, plus de rattrapage : un défilement rapide montrerait la pièce sous le paysage. */
      const finir = (self: ScrollTrigger) => self.getTween()?.progress(1);
      const tl = gsap.timeline({
        defaults: { ease: "none" },
        scrollTrigger: { trigger: track, start: "top top", end: () => `+=${track.offsetHeight - view.offsetHeight * 2}`, scrub: 0.5, invalidateOnRefresh: true, onLeaveBack: finir, onLeave: finir },
      });
      gsap.set("[data-interface]", { autoAlpha: 0 });
      tl.fromTo("[data-monde]", { scale: dedans }, { scale: 1, duration: 4, ease: "sine.inOut" }, 0.2)
        .fromTo(mark, { x: 0, y: 0, scale: 1 }, { x: vers("Left", "Width"), y: vers("Top", "Height"), scale: () => (phone.offsetWidth * 0.07) / mark.offsetWidth, duration: 4, ease: "sine.inOut" }, 0.2)
        .fromTo("[data-interface]", { autoAlpha: 0 }, { autoAlpha: 1, duration: 1.1, stagger: 0.15 }, 2.5)
        .fromTo("[data-avatar] svg", { autoAlpha: 0 }, { autoAlpha: 1, duration: 0.01 }, 4.2)
        .to(mark, { autoAlpha: 0, duration: 0.01 }, 4.21);

      let at = 4.1;
      bubbles.forEach((bubble, i) => {
        const dots = typing[(i - 1) / 2];
        if (bubble.dataset.message === "merly" && dots) {
          tl.fromTo(dots, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.25 }, at).to(dots, { autoAlpha: 0, duration: 0.12 }, at + 0.7);
          at += 0.75;
        }
        tl.fromTo(bubble, { autoAlpha: 0, y: 22, scale: 0.88 }, { autoAlpha: 1, y: 0, scale: 1, duration: 0.5, ease: "back.out(1.5)" }, at);
        at += 0.85;
      });
      at += 0.35;
      tl.to("[data-monde]", { scale: piece, duration: 3.4, ease: "sine.inOut" }, at)
        // Le dehors est loin : il rapetisse moins vite que la pièce.
        .fromTo("[data-vue]", { scale: 0.86 }, { scale: 1, duration: 3.4, ease: "sine.inOut" }, at)
        .to({}, { duration: 0.5 });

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
        const el = $("[data-scene]");
        el.addEventListener("pointermove", move, { passive: true });
        return () => el.removeEventListener("pointermove", move);
      });
      return () => media.revert();
    },
    { scope: root, dependencies: [motion], revertOnUpdate: true },
  );

  return (
    <section ref={root} id="haut" className={styles.hero}>
      <div className={styles.scene} data-scene>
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
          <p className={styles.lead}>Merly est une confidente IA sur WhatsApp. Vous écrivez, elle vous écoute.</p>
          <div className={styles.start}>
            <a className="button" href={whatsappUrl} data-mesure="commencer">
              Commencer sur WhatsApp
            </a>
            <p>Pilote privé, sur invitation.</p>
          </div>
        </div>
      </div>

      {/* La scène fixe : tout ce qui recule avec la caméra est dans .monde, centré sur le téléphone. */}
      <div className={`arc ${styles.piste}`} data-piste>
        <div className={styles.cadre} data-cadre>
          <div className={styles.monde} data-monde>
            {/* La feuille de style montre l'image du thème et du format ; les autres, masquées, ne sont pas téléchargées. */}
            {["jour", "nuit"].map((heure) => (
              // eslint-disable-next-line @next/next/no-img-element -- déjà à sa taille
              <img key={heure} className={styles.vue} data-vue data-heure={heure} src={`/images/webapp/hero/vue-${heure}.webp`} alt="" loading="lazy" />
            ))}
            {["large-jour", "large-nuit", "haut-jour", "haut-nuit"].map((nom) => {
              const [forme, heure] = nom.split("-");
              // eslint-disable-next-line @next/next/no-img-element -- déjà à sa taille
              return <img key={nom} className={styles.piece} data-forme={forme} data-heure={heure} src={`/images/webapp/hero/piece-${nom}.webp`} alt="" loading="lazy" />;
            })}
            <div className={styles.phone} data-phone>
              <div className={styles.screen} data-ecran>
                <div className={styles.etat} aria-hidden="true" data-interface>
                  <span>21:14</span>
                  <svg viewBox="0 0 66 14">
                    <path d="M0 9.5h3V14H0zM5 7h3v7H5zM10 4h3v10h-3zM15 1h3v13h-3z" />
                    <path d="M31 2.2c3 0 5.700 1.200 7.700 3.100l1.500-1.600A13.300 13.300 0 0 0 31 0c-3.500 0-6.800 1.400-9.200 3.700l1.500 1.600c2-1.900 4.700-3.100 7.700-3.100Zm0 4.700c1.700 0 3.200.7 4.400 1.700l1.500-1.600A8.600 8.600 0 0 0 31 4.700 8.600 8.600 0 0 0 25.100 7l1.500 1.600c1.200-1 2.700-1.700 4.400-1.700Zm0 4.600c-.9 0-1.700.4-2.300.9L31 14.800l2.300-2.400c-.6-.5-1.400-.9-2.300-.9Z" transform="translate(0 -.4)" />
                    <path fillRule="evenodd" d="M47.500.5h13a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3v-7a3 3 0 0 1 3-3Zm0 1.100a1.900 1.900 0 0 0-1.900 1.900v7c0 1 .9 1.900 1.900 1.900h13c1 0 1.900-.9 1.900-1.900v-7c0-1-.9-1.900-1.900-1.900Zm17 3.400c.8.300 1.300 1.100 1.300 2s-.5 1.700-1.300 2Z" />
                    <rect x="46.800" y="2.800" width="11" height="8.400" rx="1.500" />
                  </svg>
                </div>
                <div className={styles.contact} data-interface>
                  <Icon name="alt-arrow-left" />
                  <span className={styles.photo2} data-avatar>
                    <Symbol />
                  </span>
                  <div>
                    <p>Merly</p>
                    <p>Exemple écrit pour cette page</p>
                  </div>
                  <Icon name="menu-dots" />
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
                <div className={styles.saisie} aria-hidden="true" data-interface>
                  <Icon name="add-circle" />
                  <span>Message</span>
                  <Icon name="microphone" />
                </div>
                <i className={styles.accueil} aria-hidden="true" />
              </div>
            </div>
          </div>
          <div className={styles.marque} data-marque aria-hidden="true">
            <Symbol />
          </div>
        </div>
      </div>
    </section>
  );
}
