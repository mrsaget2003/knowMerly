import { fr } from "../site";
import styles from "./Gallery.module.css";

const P = { night: "#17323f", blue: "#2b5970", mid: "#4f8199", sky: "#7cc4e8", pale: "#dceaf3", white: "#ffffff" };

const cards = [
  {
    title: "Un livre retrouvé", kind: "Bibliothèque",
    art: (
      <svg viewBox="0 0 300 300">
        <path fill={P.pale} d="M0 0h300v300H0z" />
        <path fill={P.blue} d="M34 104c44-14 84-8 116 14v112c-32-22-72-28-116-14zM266 104c-44-14-84-8-116 14v112c32-22 72-28 116-14z" />
        <path fill={P.white} d="M46 98c40-10 76-4 104 16v104c-28-20-64-26-104-16zM254 98c-40-10-76-4-104 16v104c28-20 64-26 104-16z" />
        <g className={styles.lift}>
          <path fill={P.sky} d="M190 60h26v108l-13-14-13 14z" />
        </g>
        <path stroke={P.mid} strokeWidth="4" strokeLinecap="round" fill="none" d="M66 124c20-3 40 0 60 8M66 146c20-3 40 0 60 8M66 168c14-2 28-1 40 3" />
      </svg>
    ),
  },
  {
    title: "« Appelez votre mère »", kind: "Rappel de 18 h",
    art: (
      <svg viewBox="0 0 400 400">
        <path fill={P.sky} d="M0 0h400v400H0z" />
        <circle fill={P.white} cx="200" cy="190" r="118" />
        <g stroke={P.blue} strokeWidth="10" strokeLinecap="round">
          <path d="M200 190V108" />
          <path className={styles.hand} d="M200 190v62" />
        </g>
        <circle fill={P.blue} cx="200" cy="190" r="11" />
        <path fill={P.blue} d="M0 330c80-46 150-46 216-14 64 30 124 26 184-6v90H0z" />
        <path fill={P.night} d="M0 372c110-34 260-32 400 2v26H0z" />
      </svg>
    ),
  },
  {
    title: "Vous préférez le thé", kind: "Souvenir",
    art: (
      <svg viewBox="0 0 300 370">
        <path fill={P.night} d="M0 0h300v370H0z" />
        <g className={styles.steam} fill="none" stroke={P.sky} strokeWidth="7" strokeLinecap="round">
          <path d="M116 150c-14-20 14-34 0-56" />
          <path d="M152 150c-14-20 14-34 0-56" />
        </g>
        <path fill={P.pale} d="M66 176h136v44c0 42-26 66-68 66s-68-24-68-66z" />
        <path fill="none" stroke={P.pale} strokeWidth="13" d="M200 196h16c36 0 34 52-4 52h-14" />
        <path fill={P.sky} d="M66 176h136v13H66z" />
        <path fill={P.blue} d="M0 304h300v66H0z" />
      </svg>
    ),
  },
  {
    title: "Une devinette", kind: "Jeux",
    art: (
      <svg viewBox="0 0 400 400">
        <path fill={P.blue} d="M0 0h400v400H0z" />
        <path fill={P.pale} d="m56 112 96-32v208l-96 32z" />
        <path fill={P.white} d="m152 80 96 32v208l-96-32z" />
        <path fill={P.pale} d="m248 112 96-32v208l-96 32z" />
        <path fill="none" stroke={P.mid} strokeWidth="6" strokeLinecap="round" strokeDasharray="2 17" className={styles.path} d="M82 262c60-66 70 10 124-46s50-86 106-72" />
        <circle fill={P.blue} cx="314" cy="144" r="13" />
        <circle fill={P.sky} cx="82" cy="262" r="10" />
      </svg>
    ),
  },
  {
    title: "Bonjour, si vous voulez", kind: "Le matin",
    art: (
      <svg viewBox="0 0 400 400">
        <path fill={P.pale} d="M0 0h400v400H0z" />
        <circle className={styles.rise} fill={P.white} cx="190" cy="196" r="66" />
        <path fill={P.sky} d="M0 236c70 12 118 62 196 62 84 0 128-76 204-92v194H0z" />
        <path fill={P.mid} d="M0 296c90 6 130 48 214 46 78-2 120-46 186-54v112H0z" />
        <path fill={P.blue} d="M0 352c130 14 270 20 400-6v54H0z" />
      </svg>
    ),
  },
  {
    title: "Tout effacer", kind: "Votre choix",
    art: (
      <svg viewBox="0 0 300 300">
        <path fill={P.mid} d="M0 0h300v300H0z" />
        <g className={styles.wipe} fill={P.pale}>
          <rect x="104" y="62" width="150" height="36" rx="18" />
          <rect x="46" y="112" width="180" height="36" rx="18" opacity=".72" />
          <rect x="134" y="162" width="120" height="36" rx="18" opacity=".44" />
          <rect x="46" y="212" width="146" height="36" rx="18" opacity=".2" />
        </g>
      </svg>
    ),
  },
];

const facts = [
  ["2 à 4 phrases", "Ses réponses restent courtes, sauf pour un résumé ou un jeu."],
  ["Heure d’Haïti", "Elle confirme le jour et l’heure avant de créer un rappel."],
  ["/effacer", "Un mot suffit pour supprimer votre historique."],
];

function Card({ index }: { index: number }) {
  const card = cards[index];
  return (
    <article className={styles.card}>
      <div className={styles.art} aria-hidden="true">
        {card.art}
      </div>
      <div className={styles.caption}>
        <h3>{fr(card.title)}</h3>
        <p>{card.kind}</p>
      </div>
    </article>
  );
}

export function Gallery() {
  return (
    <>
      <div className={`container ${styles.grid}`}>
        <Card index={0} />
        <Card index={1} />
        <Card index={2} />
      </div>
      <div className="rule" />
      <dl className={`container ${styles.facts}`}>
        {facts.map(([name, text]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <div className="rule" />
      <div className={`container ${styles.grid} ${styles.second}`}>
        <Card index={3} />
        <Card index={4} />
        <Card index={5} />
      </div>
    </>
  );
}
