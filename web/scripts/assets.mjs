// Avant dev et build : copie images et musique de ../public vers web/public (ignoré par Git), et prépare les icônes.
// Une seule source : public/images/webapp/<section>/, public/audio/ et public/illustrations/iconly/.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = join(web, "..", "public");

cpSync(join(source, "images", "webapp"), join(web, "public", "images", "webapp"), { recursive: true });
cpSync(join(source, "audio"), join(web, "public", "audio"), { recursive: true });

const names = `alarm bell book-2 book-bookmark case-round chat-round-dots chat-round-line close-circle code-square
diploma document-text hand-heart hand-shake heart-shine history home-smile letter lightbulb-bolt lock-keyhole-minimalistic
menu-dots microphone moon moon-sleep notebook-bookmark pause plain-3 play question-circle shield-check skip-next smile-circle
star-fall stop-circle square-academic-cap sun sunrise user-id volume-loud add-circle arrow-left arrow-right arrow-up check-circle
alt-arrow-left chart-2 danger-triangle logout-2 settings`.split(/\s+/);

const inner = (name, family) => {
  const svg = readFileSync(join(source, "illustrations", "iconly", `${name}-${family}-duotone.svg`), "utf8");
  return svg.replace(/^<svg[^>]*>|<\/svg>\s*$/g, "");
};
const lines = names.sort().map((n) => `  "${n}": [${JSON.stringify(inner(n, "line"))}, ${JSON.stringify(inner(n, "bold"))}],`);
writeFileSync(
  join(web, "app", "_landing", "icons.data.ts"),
  `// Généré par scripts/assets.mjs : icônes Solar (480 Design, CC BY 4.0), [inactive, active].\nexport const icons = {\n${lines.join("\n")}\n} as const;\n`,
);
