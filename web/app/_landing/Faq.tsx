"use client";

import { useState } from "react";
import { contactEmail, fr } from "../site";
import { Icon } from "./icons";
import { Symbol } from "./Logo";
import styles from "./Faq.module.css";

const questions = [
  { q: "Merly est-elle une personne ?", words: "humain personne ia robot vraie intelligence", a: "Non. Merly est une IA. Elle vous le dit si vous le demandez, et ne prétend jamais avoir vécu quelque chose." },
  { q: "Qui peut lire mes messages ?", words: "confidentiel prive vie privee lire google gemini donnees securite secret", a: "Merly s’appuie sur Gemini, de Google. Avec la version gratuite, des personnes chez Google peuvent lire des échanges. La personne qui administre Merly a aussi accès à la base de données. N’y écrivez pas ce que personne d’autre ne doit lire." },
  { q: "Puis-je tout effacer ?", words: "effacer supprimer oublier historique souvenir", a: "Oui. /effacer supprime votre historique, et /oublier retire un souvenir précis." },
  { q: "Remplace-t-elle un psychologue ?", words: "psychologue medecin therapie urgence aide sante", a: "Non. Merly n’est ni psychologue, ni médecin, ni un service d’urgence. Si vous êtes en danger, appelez un service d’urgence ou une personne proche. Des lignes d’aide sont indiquées en bas de cette page." },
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
  const [shown, setShown] = useState({ q: questions[0].q, a: questions[0].a });
  const [text, setText] = useState("");

  return (
    <div className={styles.chat}>
      <div className={styles.log} aria-live="polite" key={shown.q}>
        <p className={styles.question}>{fr(shown.q)}</p>
        <div className={styles.answer}>
          <Symbol className={styles.avatar} />
          <p>{fr(shown.a)}</p>
        </div>
      </div>
      <p className={styles.label} id="faq-liste">
        Les questions qui reviennent
      </p>
      <ul className={styles.list} aria-labelledby="faq-liste">
        {questions.map(({ q, a }) => (
          <li key={q}>
            <button type="button" aria-pressed={shown.q === q} onClick={() => setShown({ q, a })}>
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
          setShown({ q, a: find(q) });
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
  );
}
