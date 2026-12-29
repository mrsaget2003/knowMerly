import { whatsappUrl } from "./site";
import { Diagram } from "./_landing/Diagram";
import { Faq } from "./_landing/Faq";
import { Footer } from "./_landing/Footer";
import { Gallery } from "./_landing/Gallery";
import { Header } from "./_landing/Header";
import { HeroTree } from "./_landing/HeroTree";
import { Intro } from "./_landing/Intro";
import { CURVE } from "./_landing/Logo";
import { Scene } from "./_landing/Scene";
import { Statements } from "./_landing/Statements";
import { Ways } from "./_landing/Ways";
import hero from "./_landing/Hero.module.css";
import styles from "./page.module.css";

export default function Home() {
  return (
    <>
      <Intro />
      <div id="page">
        <a href="#contenu" className={styles.skip}>
          Aller au contenu
        </a>
        <Header />
        <main id="contenu">
          <section id="haut" className={`rails ${hero.hero}`}>
            <div className={hero.text}>
              <h1>Mieux comprendre, se sentir écouté.</h1>
              <p className={hero.lead}>Merly est une confidente IA. Vous lui écrivez sur WhatsApp, elle vous écoute.</p>
              <a className="button" href={whatsappUrl}>
                Commencer sur WhatsApp
              </a>
              <p className={hero.note}>Pilote privé, sur invitation.</p>
            </div>
            <div className="rule" />
            <div className={hero.stage}>
              <HeroTree />
            </div>
          </section>

          <Scene />

          <section className="arc rails" aria-label="En quelques phrases">
            <div className={styles.air} />
            <div className="rule" />
            <Statements />
            <Diagram />
          </section>

          <section id="quotidien" className="rails" aria-labelledby="quotidien-titre">
            <h2 id="quotidien-titre" className={`container ${styles.heading}`}>
              De petites choses, au quotidien.
            </h2>
            <Gallery />
          </section>

          <section id="facons" className={`arc rails ${styles.tint}`} aria-labelledby="facons-titre">
            <div className={`container ${styles.intro}`}>
              <h2 id="facons-titre">Elle est là de trois façons.</h2>
              <p>Selon ce dont vous avez besoin.</p>
            </div>
            <div className="rule" />
            <Ways />
            <div className="rule" />
            <div className={styles.air} />
          </section>

          <section id="limites" className="arc rails" aria-labelledby="limites-titre">
            <div className={`container ${styles.limits}`}>
              <div>
                <h2 id="limites-titre">Elle ne remplace pas vos proches.</h2>
                <p>
                  Merly est une IA. Ni psychologue, ni médecin, ni service d’urgence. Et quand c’est lourd, elle vous encourage aussi à
                  appeler quelqu’un que vous aimez.
                </p>
                <p>
                  Besoin d’aide maintenant&nbsp;? <a href="https://findahelpline.com/countries/ht">Voir les lignes d’aide en Haïti</a>
                </p>
              </div>
              <figure className={styles.anatomy}>
                <svg viewBox="-70 -14 250 128" aria-hidden="true">
                  <path fill="var(--accent)" d={CURVE} />
                  <circle fill="var(--accent)" cx="47.28" cy="41.63" r="15.4" />
                  <g fill="none" stroke="var(--text)" strokeWidth=".6">
                    <path d="M47.28 41.63 22 8H0" />
                    <path d="M78 76l24 20h16" />
                  </g>
                  <circle fill="var(--background)" cx="47.28" cy="41.63" r="1.8" />
                  <circle fill="var(--background)" cx="78" cy="76" r="1.8" />
                </svg>
                <figcaption>
                  <span>Ce que vous portez</span>
                  <span>Ce qui vous écoute</span>
                </figcaption>
              </figure>
            </div>
            <div className="rule" />
          </section>

          <section id="questions" className="rails" aria-labelledby="questions-titre">
            <div className={`container ${styles.faq}`}>
              <div>
                <h2 id="questions-titre">Demandez ce que vous voulez savoir.</h2>
                <p>Des réponses simples, même quand elles sont moins flatteuses.</p>
              </div>
              <Faq />
            </div>
            <div className="rule" />
          </section>
        </main>
        <Footer />
      </div>
    </>
  );
}
