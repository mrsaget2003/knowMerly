import { Faq } from "./_landing/Faq";
import { Footer } from "./_landing/Footer";
import { Header } from "./_landing/Header";
import { Hero } from "./_landing/Hero";
import { Ways } from "./_landing/Ways";
import styles from "./page.module.css";

export default function Home() {
  return (
    <>
      <a href="#contenu" className={styles.skip}>
        Aller au contenu
      </a>
      <Header />
      <main id="contenu">
        <Hero />
        <Ways />
        <Faq />
      </main>
      <Footer />
    </>
  );
}
