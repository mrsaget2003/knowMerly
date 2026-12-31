import { base } from "../_lib/acces";
import { ilya, verdict } from "../_lib/calculs";
import { Marque } from "../_lib/Marque";
import { Rafraichir } from "../_lib/Rafraichir";
import { etat } from "../_lib/requetes";
import styles from "../admin.module.css";

export default async function Etat() {
  const donnees = await etat(await base());
  const maintenant = new Date();
  const { phrase, ton, points, arrete } = verdict(donnees, maintenant);
  const { activite, vu } = donnees;
  return (
    <>
      <div className={styles.tete}>
        <Marque ton={ton} taille={40} />
        <h1>{phrase}</h1>
      </div>
      <p className={styles.sous}>
        {activite ? `Dernier message reçu ${ilya(activite, maintenant)}.` : "Aucun message reçu pour l’instant."} {vu && `Serveur vu ${ilya(vu, maintenant)}.`}
      </p>
      {arrete && <p className={styles.sous}>Relancez-le sur la machine qui l’héberge. Cette page se met à jour seule.</p>}
      <section aria-label="Détail">
        <dl className={styles.lignes}>
          {points.map((point) => (
            <div key={point.nom}>
              <Marque ton={point.ton} />
              <dt>{point.nom}</dt>
              <dd>{point.texte}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Rafraichir secondes={30} />
    </>
  );
}
