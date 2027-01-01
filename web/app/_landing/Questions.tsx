"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { contactEmail, fr, helpMessage, helpNumbers, mailto, sourceUrl } from "../site";
import { askQuestion, mesure } from "./api";
import { Creux, type Etat } from "./Creux";
import { gsap, useGSAP } from "./gsap";
import { Icon } from "./icons";
import { Symbol } from "./Logo";
import { usePref } from "./prefs";
import { sfx } from "./sound";
import styles from "./Questions.module.css";

type Tour = { id: number; q: string; a?: string; kind?: "aide" | "mail" | "trop" | "refus" | "quota" };

/** Une personne en détresse peut écrire ici : la réponse est immédiate et la phrase ne quitte pas l'appareil. */
const DANGER = /suicid|me tuer|me faire (du )?mal|en finir|envie de mourir|veux mourir|plus envie de vivre|mettre fin a (mes jours|ma vie)|touye tet mwen|vle mouri|kill myself|want to die|end my life/;
const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ");

/** Seules ces adresses deviennent des liens dans une réponse : le modèle n'en choisit pas d'autres. */
const LIENS: Record<string, string> = {
  ...Object.fromEntries(helpNumbers.map(({ affiche, href }) => [affiche, href])),
  [sourceUrl]: sourceUrl,
  [contactEmail]: mailto("Une question sur Merly"),
  ...Object.fromEntries(["/documentation", "/changelog", "/usage", "/confidentialite", "/conditions", "/credits"].map((page) => [page, page])),
};

function mot(word: string) {
  const [, avant, coeur, apres] = /^([(«"]*)(.*?)([.,;:!?)»"]*)$/.exec(word)!;
  if (!Object.hasOwn(LIENS, coeur)) return word;
  return (
    <>
      {avant}
      {coeur.startsWith("/") ? <Link href={coeur}>{coeur}</Link> : <a href={LIENS[coeur]}>{coeur}</a>}
      {apres}
    </>
  );
}

/** `ia` : la clé Gemini est réglée sur le serveur. Sans elle, une question se prépare en e-mail. */
export function Questions({ ia }: { ia: boolean }) {
  const root = useRef<HTMLElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [tours, setTours] = useState<Tour[]>([]);
  const [text, setText] = useState("");
  const [etat, setEtat] = useState<Etat>("repos");
  const [restantes, setRestantes] = useState<number>();
  const motion = usePref("motion", "off");

  useGSAP(
    () => {
      if (motion === "off") return;
      gsap
        .timeline({ scrollTrigger: { trigger: "[data-titre-q]", start: "top 80%", once: true } })
        .from("[data-titre-q] span > span", { yPercent: 115, duration: 0.9, stagger: 0.06, ease: "power3.out" })
        .from("[data-ouvre]", { opacity: 0, y: 24, scale: 0.94, duration: 0.6, stagger: 0.12, ease: "back.out(1.4)" }, 0.35);
    },
    { scope: root, dependencies: [motion], revertOnUpdate: true },
  );

  useEffect(() => {
    const el = log.current!;
    el.scrollTo({ top: el.scrollHeight, behavior: motion === "on" ? "smooth" : "auto" });
  }, [tours, motion]);

  const ask = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = text.trim();
    if (!q || etat === "attente") return;
    setText("");
    const id = tours.length;
    const answer = (patch: Partial<Tour>) => {
      setTours((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)));
      setEtat("reponse");
      sfx("message");
    };
    setTours((all) => [...all, { id, q }]);
    setEtat("attente");
    if (DANGER.test(plain(q))) return answer({ kind: "aide" });
    mesure("question");
    // La boule a le temps d'arriver dans le creux, même quand la réponse est immédiate.
    const fall = new Promise((resolve) => setTimeout(resolve, motion === "on" ? 1700 : 0));
    if (!ia) return void fall.then(() => answer({ kind: "mail" }));
    try {
      const avant = tours.flatMap((t) => (t.a ? [{ q: t.q, a: t.a }] : [])).slice(-8);
      const [{ reponse, restantes }] = await Promise.all([askQuestion(q, avant), fall]);
      mesure("reponse");
      setRestantes(restantes);
      answer({ a: reponse });
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      if (code === "quota") setRestantes(0);
      mesure(code === "trop" || code === "quota" ? "reponse-limite" : code === "refus" ? "reponse-refus" : "reponse-panne");
      answer({ kind: code === "trop" || code === "refus" || code === "quota" ? code : "mail" });
    }
  };

  return (
    <section ref={root} id="questions" className={`arc rails ${styles.section}`} aria-labelledby="questions-titre">
      <div className={`container ${styles.columns}`}>
        <div className={styles.aside}>
          <h2 id="questions-titre" data-titre-q>
            {"Demandez ce que vous voulez savoir.".split(" ").map((word) => (
              <span key={word} className="mot">
                <span>{word}</span>{" "}
              </span>
            ))}
          </h2>
          <Creux etat={etat} />
        </div>

        <div className={styles.chat}>
          <div ref={log} className={styles.log} role="log" aria-label="Conversation" tabIndex={0}>
            <div className={styles.answer} data-ouvre>
              <Symbol className={styles.avatar} />
              <p className={styles.bubble}>{fr("Bonjour, je suis Merly, une IA. Que voulez-vous savoir ?")}</p>
            </div>
            {tours.map((t) => (
              <div key={t.id} className={styles.tour}>
                <p className={styles.question}>{fr(t.q)}</p>
                <div className={styles.answer}>
                  <Symbol className={styles.avatar} />
                  <div key={t.a || t.kind ? "a" : "p"} className={styles.bubble}>
                    {t.kind === "aide" ? (
                      <p>
                        {fr(helpMessage)}
                        {helpNumbers.map(({ nom, affiche, href }) => (
                          <span key={href} className={styles.aide}>
                            {nom}&nbsp;: <a href={href}>{affiche}</a>
                          </span>
                        ))}
                      </p>
                    ) : t.kind === "mail" ? (
                      <p>
                        Je ne peux pas répondre ici pour le moment. Écrivez-nous&nbsp;:{" "}
                        <a href={mailto("Une question sur Merly", t.q)}>envoyer cette question</a>
                      </p>
                    ) : t.kind === "trop" ? (
                      <p>{fr("Beaucoup de messages arrivent en même temps. Réessayez dans une minute.")}</p>
                    ) : t.kind === "quota" ? (
                      <p>
                        {fr("Vous avez atteint la limite de questions pour aujourd’hui. Revenez demain, ou écrivez-nous :")}{" "}
                        <a href={mailto("Une question sur Merly", t.q)}>envoyer cette question</a>
                      </p>
                    ) : t.kind === "refus" ? (
                      <p>{fr("Je ne peux pas répondre à ce message. Vous pouvez m’en écrire un autre.")}</p>
                    ) : t.a ? (
                      <p>
                        {fr(helpNumbers.reduce((a, { tel, affiche }) => a.replaceAll(tel, affiche), t.a))
                          .split(" ")
                          .map((word, i) => (
                            <span key={i} className={styles.mot} style={{ "--i": i } as React.CSSProperties}>
                              {mot(word)}{" "}
                            </span>
                          ))}
                      </p>
                    ) : (
                      <span className={styles.points} role="img" aria-label="Réponse en cours">
                        <i />
                        <i />
                        <i />
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <form className={styles.form} onSubmit={ask} data-ouvre>
            <label htmlFor="question" className="visually-hidden">
              Votre question
            </label>
            <input id="question" value={text} onChange={(e) => setText(e.target.value)} placeholder="Écrivez votre question" autoComplete="off" maxLength={500} aria-describedby="questions-note" />
            <button type="submit" aria-label="Envoyer" disabled={etat === "attente"}>
              <Icon name="plain-3" size={26} active />
            </button>
          </form>
          <p className={styles.note} id="questions-note">
            {ia ? "Merly répond avec une IA, Gemini de Google : elle peut se tromper. N’écrivez rien de personnel ici." : "N’écrivez rien de personnel ici."}
            {restantes !== undefined && ` ${restantes > 1 ? `Il vous reste ${restantes} questions` : restantes === 1 ? "Il vous reste 1 question" : "Plus de question"} aujourd’hui.`}
          </p>
        </div>
      </div>
    </section>
  );
}
