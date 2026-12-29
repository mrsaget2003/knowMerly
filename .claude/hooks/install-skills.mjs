// Installe les skills tiers listés dans .claude/skills-sources.json.
// Lancé au démarrage de Claude Code, ou à la main : node .claude/hooks/install-skills.mjs
// - n'écrase jamais un skill déjà présent ;
// - chaque dépôt est figé sur un commit : son contenu ne peut pas changer sans modifier le manifeste ;
// - ne bloque jamais la session : une erreur est affichée, puis on continue.
// Pour ne rien installer : MERLY_SKIP_SKILLS=1
import { execFile } from "node:child_process";
import { existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, cpSync, renameSync, rmSync } from "node:fs";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);
const claudeDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const skillsDir = join(claudeDir, "skills");

if (process.env.MERLY_SKIP_SKILLS) process.exit(0);

// Restes d'une installation interrompue il y a plus d'une heure.
for (const entry of readdirSync(claudeDir)) {
  const path = join(claudeDir, entry);
  if (entry.startsWith(".skills-tmp-") && Date.now() - lstatSync(path).mtimeMs > 3_600_000) {
    rmSync(path, { recursive: true, force: true });
  }
}

const { sources } = JSON.parse(readFileSync(join(claudeDir, "skills-sources.json"), "utf8"));

const todo = [];
for (const { repo, commit, skills } of sources) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[0-9a-f]{40}$/.test(commit)) {
    console.error(`Source ignorée, dépôt ou commit invalide : ${repo}`);
    continue;
  }
  const missing = Object.entries(skills).filter(
    ([name]) => /^[a-z0-9-]+$/.test(name) && !name.startsWith("knowmerly-") && !existsSync(join(skillsDir, name)),
  );
  if (missing.length) todo.push({ repo, commit, missing });
}
if (!todo.length) process.exit(0);

// Même disque que skills/, pour que le déplacement final soit atomique.
const tmp = mkdtempSync(join(claudeDir, ".skills-tmp-"));
let installed = 0;
const failed = [];

async function installSource({ repo, commit, missing }, index) {
  const checkout = join(tmp, String(index));
  const git = (...args) =>
    run("git", ["-c", "core.symlinks=false", "-c", "core.longpaths=true", "-c", "core.hooksPath=/dev/null", ...args], {
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0", GIT_LFS_SKIP_SMUDGE: "1" },
      timeout: 240_000,
    });
  const reason = (error) => String(error.stderr || error.message).trim().split("\n").pop();
  const whole = missing.some(([, path]) => path === ".");
  try {
    await git("init", "-q", checkout);
    await git("-C", checkout, "remote", "add", "origin", `https://github.com/${repo}.git`);
    await git("-C", checkout, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", commit);
    if (!whole) await git("-C", checkout, "sparse-checkout", "set", "--no-cone", "/.aucun");
    await git("-C", checkout, "checkout", "-q", commit);
  } catch (error) {
    failed.push(`${repo} (${reason(error)})`);
    return;
  }
  // Par petits lots : sur une connexion lente, une coupure ne fait perdre qu'un lot.
  const size = whole ? missing.length : 4;
  for (let i = 0; i < missing.length; i += size) {
    const batch = missing.slice(i, i + size);
    try {
      if (!whole) await git("-C", checkout, "sparse-checkout", "add", ...batch.map(([, path]) => `/${path}/`));
    } catch (error) {
      failed.push(`${batch.map(([name]) => name).join(", ")} (${reason(error)})`);
      continue;
    }
    place(batch);
  }

  function place(batch) {
    for (const [name, path] of batch) {
      try {
        const from = resolve(checkout, path);
        if (from !== checkout && !from.startsWith(checkout + sep)) throw new Error("chemin hors du dépôt");
        if (!readdirSync(from).includes("SKILL.md")) throw new Error("SKILL.md absent");
        const ready = join(tmp, `ready-${name}`);
        cpSync(from, ready, {
          recursive: true,
          filter: (file) => !lstatSync(file).isSymbolicLink() && file !== join(checkout, ".git"),
        });
        if (existsSync(join(skillsDir, name))) continue;
        renameSync(ready, join(skillsDir, name));
        installed++;
      } catch (error) {
        failed.push(`${name} (${error.message})`);
      }
    }
  }
}

try {
  // Quatre dépôts à la fois : assez rapide sans saturer une petite connexion.
  const queue = todo.map((source, index) => () => installSource(source, index));
  await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) await queue.shift()(); }));
} finally {
  rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
}

console.log(`Skills Merly : ${installed} installé(s).`);
if (failed.length) console.log(`Non installés, nouvel essai à la prochaine session : ${failed.join(", ")}`);
