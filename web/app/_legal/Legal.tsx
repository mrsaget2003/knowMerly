import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metadata } from "next";
import legal from "../../data/legal/legal.json";
import { Icon, type IconName } from "../_landing/icons";
import { fr } from "../site";
import { sections } from "./markdown";
import styles from "./Legal.module.css";

export type Slug = keyof typeof legal;
type Entry = { file: string; title: string; intro: string; description: string; date?: string; icons: string[] };

export function legalMetadata(slug: Slug): Metadata {
  const { title, description } = legal[slug];
  return { title, description, alternates: { canonical: `/${slug}` } };
}

/** Page à lire, écrite dans data/legal/md et décrite dans data/legal/legal.json. Le sommaire reste en vue sur grand écran. */
export function Legal({ slug }: { slug: Slug }) {
  const { file, title, intro, date, icons }: Entry = legal[slug];
  const parts = sections(readFileSync(join(process.cwd(), "data/legal/md", file), "utf8"));
  if (parts.length !== icons.length) throw new Error(`legal.json, ${slug} : ${icons.length} icônes pour ${parts.length} sections`);
  return (
    <article className={`rails ${styles.page}`}>
      <header className={`container ${styles.head}`}>
        <h1>{title}</h1>
        <p>{fr(intro)}</p>
        {date && <p className={styles.date}>Version du {date}</p>}
      </header>
      <div className={`container ${styles.columns}`}>
        <nav className={styles.toc} aria-label="Sur cette page">
          <ul className="fondu">
            {parts.map((part, i) => (
              <li key={part.id}>
                <a href={`#${part.id}`}>
                  <Icon name={icons[i] as IconName} live />
                  {part.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className={styles.text}>
          {parts.map((part) => (
            <section key={part.id} id={part.id} aria-labelledby={`${part.id}-titre`}>
              <h2 id={`${part.id}-titre`}>{part.title}</h2>
              {part.body}
            </section>
          ))}
        </div>
      </div>
    </article>
  );
}
