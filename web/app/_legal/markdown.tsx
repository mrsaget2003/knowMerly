import Link from "next/link";
import type { ReactNode } from "react";
import { fr } from "../site";

/** Markdown de data/legal/md : titres, paragraphes, listes, blocs de code, liens, `code` et **gras**. Rien d'autre n'est lu. */

function inline(text: string): ReactNode[] {
  return text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\))/).map((part, i) => {
    if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    if (part.startsWith("**")) return <strong key={i}>{fr(part.slice(2, -2))}</strong>;
    const link = /^\[(.+)\]\((.+)\)$/.exec(part);
    if (!link) return fr(part);
    const [, label, href] = link;
    return href.startsWith("/") ? (
      <Link key={i} href={href}>
        {label}
      </Link>
    ) : (
      <a key={i} href={href}>
        {label}
      </a>
    );
  });
}

function block(text: string, i: number): ReactNode {
  if (text.startsWith("```"))
    return (
      <pre key={i} tabIndex={0}>
        <code>{text.replace(/^```.*\n|\n```$/g, "")}</code>
      </pre>
    );
  if (text.startsWith("### ")) return <h3 key={i}>{inline(text.slice(4))}</h3>;
  const lines = text.split("\n");
  const bullet = /^(- |\d+\. )/;
  if (lines.every((line) => bullet.test(line))) {
    const List = lines[0].startsWith("- ") ? "ul" : "ol";
    return (
      <List key={i}>
        {lines.map((line) => (
          <li key={line}>{inline(line.replace(bullet, ""))}</li>
        ))}
      </List>
    );
  }
  return <p key={i}>{inline(lines.join(" "))}</p>;
}

const slug = (title: string) =>
  title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** Une section par titre « ## ». */
export function sections(markdown: string) {
  return markdown
    .replaceAll("\r\n", "\n")
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [title, ...rest] = section.split("\n");
      // Les blocs sont séparés par une ligne vide ; un bloc de code garde les siennes.
      const blocks = rest.join("\n").match(/^```[\s\S]*?^```|(?:^.+\n?)+/gm) ?? [];
      return { id: slug(title), title: fr(title.trim()), body: blocks.map((text, i) => block(text.trimEnd(), i)) };
    });
}
