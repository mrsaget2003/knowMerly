import { contactEmail, whatsappUrl } from "../site";
import { Hills } from "./Hills";
import { Progress } from "./Progress";
import styles from "./Footer.module.css";

export function Footer() {
  return (
    <footer id="commencer" className={`rails ${styles.footer}`}>
      <div className={`container ${styles.top}`}>
        <div className={styles.start}>
          <h2>Quand vous voulez.</h2>
          <p>
            Merly est en pilote privé : elle ne répond qu’aux numéros autorisés. Pour demander un accès ou aider le projet, écrivez à{" "}
            <a href={`mailto:${contactEmail}?subject=Merly`}>{contactEmail}</a>.
          </p>
          <a className="button" href={whatsappUrl.startsWith("#") ? `mailto:${contactEmail}?subject=${encodeURIComponent("Accès au pilote Merly")}` : whatsappUrl}>
            {whatsappUrl.startsWith("#") ? "Demander un accès" : "Commencer sur WhatsApp"}
          </a>
        </div>
        <nav aria-label="Pied de page">
          <ul>
            <li><a href="#quotidien">Au quotidien</a></li>
            <li><a href="#facons">Trois façons</a></li>
            <li><a href="#limites">Ses limites</a></li>
            <li><a href="#questions">Questions</a></li>
          </ul>
          <ul className={styles.small}>
            <li><a href="https://findahelpline.com/countries/ht">Lignes d’aide en Haïti</a></li>
            <li><a href="https://github.com/mrsaget2003/knowMerly">Code source</a></li>
            <li><a href="https://mrsaget2003.netlify.app">Portfolio du créateur</a></li>
          </ul>
        </nav>
      </div>
      <Progress className={styles.land}>
        <Hills layer={0} />
        <p className={styles.giant} aria-hidden="true">Écrivez-lui</p>
        <Hills layer={1} />
      </Progress>
    </footer>
  );
}
