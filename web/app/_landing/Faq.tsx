"use client";

import { useRef, useState } from "react";
import { contactEmail, fr } from "../site";
import { Creux } from "./Creux";
import { gsap, useGSAP } from "./gsap";
import { Icon } from "./icons";
import { Symbol } from "./Logo";
import { usePref } from "./prefs";
import styles from "./Faq.module.css";

const questions = [
  { q: "Merly est-elle une personne ?", words: "humain personne ia robot vraie intelligence", a: "Non. Merly est une IA. Elle vous le dit si vous le demandez, et ne prétend jamais avoir vécu quelque chose." },
  { q: "Qui peut lire mes messages ?", words: "confidentiel prive vie privee lire google gemini donnees securite secret", a: "Merly s’appuie sur Gemini, de Google. Avec la version gratuite, des personnes chez Google peuvent lire des échanges. La personne qui administre Merly a aussi accès à la base de données. N’y écrivez pas ce que personne d’autre ne doit lire." },
  { q: "Puis-je tout effacer ?", words: "effacer supprimer oublier historique souvenir", a: "Oui. /effacer supprime votre historique, et /oublier retire un souvenir précis." },
  { q: "Remplace-t-elle un psychologue ?", words: "psychologue medecin therapie urgence aide sante", a: "Non. Merly n’est ni psychologue, ni médecin, ni un service d’urgence. Si vous êtes en danger, appelez un service d’urgence ou une personne proche. Des lignes d’aide sont indiquées sur cette page." },
  { q: "Est-ce que tout le monde peut l’utiliser ?", words: "commencer acces inscription numero whatsapp essayer prix gratuit pilote", a: `Pas encore. Merly est en pilote privé et ne répond qu’aux numéros autorisés. Pour en parler, écrivez à ${contactEmail}.` },
  { q: "Quelles langues parle-t-elle ?", words: "langue francais kreyol creole anglais", a: "Le français. Le kreyòl est prévu pour une prochaine version." },
];

const plain = (text: string) => text.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

function find(text: string) {
  const words = plain(text).split(/[^a-z]+/).filter((w) => w.length > 3);
  const scores = questions.map(({ q, words: extra }) => {
    const known = plain(`${q} ${extra}`).split(/[^a-z]+/);
    return words.filter((w) => known.some((k) => k.length > 3 && (k.startsWith(w) || w.startsWith(k)))).length;
  });
  const best = Math.max(...scores);
  return best > 0 ? questions[scores.indexOf(best)].a : `Je n’ai pas de réponse écrite à cette question. Vous pouvez la poser à ${contactEmail}.`;
}

export function Faq() {
  const root = useRef<HTMLElement>(null);
  const [shown, setShown] = useState({ q: questions[0].q, a: questions[0].a, id: 0 });
  const [text, setText] = useState("");
  const motion = usePref("motion", "off");
  const ask = (q: string, a: string) => setShown(({ id }) => ({ q, a, id: id + 1 }));

  // Chaque réponse arrive comme dans une conversation : la question, trois points, puis les mots.
  useGSAP(
    () => {
      if (motion === "off") return;
      gsap
        .timeline({ scrollTrigger: shown.id ? undefined : { trigger: "[data-log]", start: "top 78%", once: true } })
        .from("[data-question]", { opacity: 0, y: 24, scale: 0.88, duration: 0.45, ease: "back.out(1.6)" })
        .from("[data-reponse]", { opacity: 0, y: 12, duration: 0.3, ease: "power2.out" }, 0.35)
        .fromTo("[data-points]", { opacity: 1 }, { opacity: 0, duration: 0.15 }, 1.05)
        .from("[data-mot]", { opacity: 0, y: 7, duration: 0.35, stagger: { amount: 0.55 }, ease: "power2.out" }, 1.15);
    },
    { scope: root, dependencies: [shown, motion], revertOnUpdate: true },
  );

  return (
    <section ref={root} id="questions" className={`arc rails ${styles.section}`} aria-labelledby="questions-titre">
      <div className={`container ${styles.columns}`}>
        <div className={styles.aside}>
          <h2 id="questions-titre">Demandez ce que vous voulez savoir.</h2>
          <p>Des réponses simples, même quand elles sont moins flatteuses.</p>
          <Creux />
          <p className={styles.limits}>
            Merly est une IA. Elle ne remplace ni vos proches, ni un psychologue, ni un médecin, ni un service d’urgence. Besoin d’aide
            maintenant&nbsp;? <a href="https://findahelpline.com/countries/ht">Voir les lignes d’aide en Haïti</a>
          </p>
        </div>

        <div className={styles.chat}>
          <div className={styles.log} aria-live="polite" data-log>
            <div key={shown.id} className={styles.exchange}>
              <p className={styles.question} data-question>
                {fr(shown.q)}
              </p>
              <div className={styles.answer} data-reponse>
                <Symbol className={styles.avatar} />
                <div className={styles.bubble}>
                  <span className={styles.points} data-points aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <p>
                    {fr(shown.a)
                      .split(" ")
                      .map((word, i) => (
                        <span key={i}>
                          <span className={styles.mot} data-mot>
                            {word}
                          </span>{" "}
                        </span>
                      ))}
                  </p>
                </div>
              </div>
            </div>
          </div>
          <ul className={styles.list} aria-label="Les questions qui reviennent">
            {questions.map(({ q, a }) => (
              <li key={q}>
                <button type="button" aria-pressed={shown.q === q} onClick={() => ask(q, a)}>
                  {fr(q)}
                </button>
              </li>
            ))}
          </ul>
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              const q = text.trim();
              if (!q) return;
              ask(q, find(q));
              setText("");
            }}
          >
            <label htmlFor="question" className="visually-hidden">
              Votre question
            </label>
            <input id="question" value={text} onChange={(e) => setText(e.target.value)} placeholder="Une autre question…" autoComplete="off" maxLength={200} aria-describedby="faq-note" />
            <button type="submit" aria-label="Chercher la réponse">
              <Icon name="send" />
            </button>
          </form>
          <p className={styles.note} id="faq-note">
            Ces réponses sont écrites à l’avance. Votre question reste dans votre navigateur.
          </p>
        </div>
      </div>
    </section>
  );
}
