import { Icon } from "../../_landing/icons";
import styles from "../admin.module.css";
import type { Ton } from "./calculs";

const ICONES = { bon: "check-circle", alerte: "danger-triangle", neutre: "question-circle" } as const;

/** Toujours à côté d'un mot : la forme ne porte pas le sens seule. */
export const Marque = ({ ton, taille = 20 }: { ton: Ton; taille?: number }) => (
  <span className={styles[ton]} style={{ display: "inline-flex" }}>
    <Icon name={ICONES[ton]} size={taille} active />
  </span>
);
