import { fr } from "../site";
import { Progress } from "./Progress";
import styles from "./Statements.module.css";

const lines = [
  "Vous n’avez pas besoin de bien l’écrire.",
  "Elle vous écoute, puis vous pose une question.",
  "Elle retrouve le livre dont vous parliez, et l’heure à laquelle appeler votre mère.",
  "Merly est une IA. Elle vous le dit.",
];

export function Statements() {
  return (
    <div className={styles.lines}>
      {lines.map((line) => (
        <Progress key={line} className={styles.line}>
          <p>{fr(line)}</p>
        </Progress>
      ))}
    </div>
  );
}
