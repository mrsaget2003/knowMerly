"use client";

import { useState } from "react";
import styles from "./Ways.module.css";

const ways = [
  {
    name: "Écouter",
    text: "Vous écrivez comme cela vient. Elle reformule, pose une question à la fois et ne vous retient jamais.",
    groups: [
      ["Dans la conversation", ["Des réponses de 2 à 4 phrases", "Une seule question à la fois", "Le vous, sauf si vous préférez le tu"]],
      ["Quand c’est difficile", ["Un ton sérieux, sans blague", "Une invitation à joindre un proche", "Des lignes d’aide"]],
      ["Pour sourire", ["Des devinettes", "Action ou vérité, en douceur"]],
      ["À savoir", ["Merly est une IA", "Ni psychologue, ni médecin"]],
    ],
  },
  {
    name: "Retrouver",
    text: "Un sujet ou un titre à moitié oublié suffit. Elle cherche dans la bibliothèque, puis envoie le livre ou le résume.",
    groups: [
      ["Bibliothèque", ["Chercher un livre", "Voir la liste", "Le recevoir dans la conversation", "En demander un résumé"]],
      ["Mémoire", ["Ce qui compte pour vous", "/memoire pour tout relire", "/oublier pour retirer un souvenir", "/effacer pour supprimer l’historique"]],
      ["À savoir", ["Elle n’annonce que les livres présents", "Elle dit quand elle ne peut pas en lire un"]],
    ],
  },
  {
    name: "Rappeler",
    text: "Vous lui dites quand. Elle confirme le jour et l’heure, puis vous écrit au bon moment.",
    groups: [
      ["Rappels", ["À l’heure d’Haïti", "Confirmés avant d’être créés", "Avec vos tâches du jour"]],
      ["Le matin", ["Un bonjour quotidien", "Désactivé tant que vous ne le demandez pas"]],
      ["À savoir", ["Sans rappel ni bonjour demandé, elle n’écrit jamais la première"]],
    ],
  },
] as const;

export function Ways() {
  const [active, setActive] = useState(0);
  return (
    <div className={`container ${styles.ways}`}>
      <div className={styles.names}>
        {ways.map((way, i) => (
          <div key={way.name} className={styles.way}>
            <h3>
              <button type="button" aria-expanded={i === active} aria-controls={`facon-${i}`} onClick={() => setActive(i)}>
                {way.name}
              </button>
            </h3>
            <p hidden={i !== active}>{way.text}</p>
          </div>
        ))}
      </div>
      <div className={styles.details}>
        {ways.map((way, i) => (
          <div key={way.name} id={`facon-${i}`} hidden={i !== active}>
            <p className={styles.title}>
              Ce que comprend <span>{way.name.toLowerCase()}</span>
            </p>
            <div className={styles.groups}>
              {way.groups.map(([title, items]) => (
                <div key={title}>
                  <h4>{title}</h4>
                  <ul>
                    {items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
