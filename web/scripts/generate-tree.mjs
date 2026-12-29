// Dessine l'arbre de la page d'accueil et l'écrit dans app/_landing/tree-data.json.
// Usage : node scripts/generate-tree.mjs
// Méthode : colonisation de l'espace. Les branches poussent vers des points placés
// en croissant autour de la lumière, d'où la forme du logo « Le creux ».
import { writeFileSync } from "node:fs";

let seed = 20;
const random = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const light = { x: 0, y: 418, r: 44 };

function grow({ start, attractors, step, influence, kill, wobble, every, bare = 0 }) {
  const nodes = [];
  for (const { x, y, parent } of start) {
    if (parent >= 0) nodes[parent].children++;
    nodes.push({ x, y, parent, depth: parent < 0 ? 0 : nodes[parent].depth + 1, children: 0 });
  }
  // Une branche maîtresse ne bourgeonne que par endroits, sinon elle ressemble à une fougère.
  const closed = nodes.map((n, i) => n.children > 0 && (i < bare || i % every !== 0));
  let targets = attractors;
  for (let round = 0; round < 600 && targets.length; round++) {
    const pull = new Map();
    for (const a of targets) {
      let best = -1;
      let bestD = influence * influence;
      for (let i = 0; i < nodes.length; i++) {
        if (closed[i]) continue;
        const d = (nodes[i].x - a.x) ** 2 + (nodes[i].y - a.y) ** 2;
        if (d < bestD) [best, bestD] = [i, d];
      }
      if (best < 0) continue;
      const d = Math.sqrt(bestD) || 1;
      const p = pull.get(best) ?? { x: 0, y: 0 };
      p.x += (a.x - nodes[best].x) / d;
      p.y += (a.y - nodes[best].y) / d;
      pull.set(best, p);
    }
    if (!pull.size) break;
    const before = nodes.length;
    for (const [i, p] of pull) {
      if (nodes[i].children > 2) continue;
      const angle = Math.atan2(p.y, p.x) + (random() - 0.5) * wobble;
      const x = nodes[i].x + Math.cos(angle) * step;
      const y = nodes[i].y + Math.sin(angle) * step;
      nodes[i].children++;
      nodes.push({ x, y, parent: i, depth: nodes[i].depth + 1, children: 0 });
    }
    if (nodes.length === before) break;
    const fresh = nodes.slice(before);
    targets = targets.filter((a) => fresh.every((n) => (n.x - a.x) ** 2 + (n.y - a.y) ** 2 > kill * kill));
  }
  // Épaisseur : une branche porte la somme de ses rameaux.
  const load = new Float64Array(nodes.length);
  for (let i = nodes.length - 1; i >= 0; i--) {
    if (!load[i]) load[i] = 1;
    if (nodes[i].parent >= 0) load[nodes[i].parent] += load[i];
  }
  return nodes.map((n, i) => ({ ...n, r: 0.4 + 0.62 * Math.sqrt(load[i]) }));
}

// Tronc et branches maîtresses, posés à la main (courbes de Bézier).
const wood = [];
function limb(from, points, steps) {
  const [a, b, c] = points;
  const start = from < 0 ? { x: 0, y: 0 } : wood[from];
  let parent = from;
  for (let i = from < 0 ? 0 : 1; i <= steps; i++) {
    const t = i / steps;
    const u = 1 - t;
    const mix = (k, s) => u ** 3 * s + 3 * u * u * t * a[k] + 3 * u * t * t * b[k] + t ** 3 * c[k];
    const gnarl = from < 0 ? 0 : 3.2;
    wood.push({ x: mix(0, start.x) + (random() - 0.5) * gnarl, y: mix(1, start.y) + (random() - 0.5) * gnarl, parent });
    parent = wood.length - 1;
  }
  return parent;
}
const top = limb(-1, [[46, 52], [-44, 108], [6, 176]], 30);
const left = limb(24, [[-50, 190], [-150, 176], [-214, 250]], 36);
limb(left - 10, [[-190, 262], [-250, 214], [-318, 262]], 26);
limb(left, [[-250, 290], [-300, 330], [-290, 410]], 24);
const right = limb(26, [[60, 200], [140, 190], [208, 276]], 36);
limb(right - 12, [[190, 236], [262, 220], [326, 280]], 26);
limb(right, [[250, 330], [290, 390], [262, 486]], 28);
limb(top, [[-20, 214], [-92, 232], [-132, 320]], 24);
limb(top, [[26, 210], [90, 236], [140, 350]], 26);

const crown = [];
while (crown.length < 1500) {
  const angle = (-196 + random() * 246) * (Math.PI / 180);
  const inner = 94;
  const outer = 300 + 78 * Math.abs(Math.cos(angle)) - 26 * Math.sin(angle * 5);
  const d = inner + (outer - inner) * Math.sqrt(random());
  const x = light.x + Math.cos(angle) * d;
  const y = light.y + Math.sin(angle) * d * 0.8;
  if (y > 128 + (1 - Math.min(1, Math.abs(x) / 110)) * 90 && y < 640) crown.push({ x, y });
}
const tree = grow({ start: wood, attractors: crown, step: 5, influence: 105, kill: 11, wobble: 1.25, every: 9, bare: 26 });

const soil = [];
while (soil.length < 1100) {
  const angle = -random() * Math.PI;
  const d = Math.pow(random(), 0.6);
  soil.push({ x: Math.cos(angle) * d * 350, y: Math.sin(angle) * d * 215 - 5 });
}
wood.length = 0;
wood.push({ x: 0, y: -2, parent: -1 });
for (const [a, b, c, n] of [
  [[-60, -8], [-120, -44], [-220, -58], 34], [[60, -8], [130, -36], [236, -66], 34],
  [[-30, -40], [-70, -80], [-120, -140], 28], [[34, -34], [60, -90], [128, -136], 28], [[-6, -50], [16, -110], [-8, -180], 30],
]) limb(0, [a, b, c], n);
const roots = grow({ start: wood, attractors: soil, step: 5, influence: 100, kill: 12, wobble: 1.25, every: 8 });

const pack = (nodes) => nodes.flatMap((n) => [Math.round(n.x), Math.round(n.y), Math.round(n.r * 10), n.depth, n.children ? 0 : 1]);
writeFileSync(new URL("../app/_landing/tree-data.json", import.meta.url), JSON.stringify({ light, tree: pack(tree), roots: pack(roots) }) + "\n");
const range = (k) => [Math.min(...tree.map((n) => n[k])), Math.max(...tree.map((n) => n[k]))].map(Math.round);
console.log(`${tree.length} points d'arbre, ${roots.length} de racines, x ${range("x")}, y ${range("y")}`);
