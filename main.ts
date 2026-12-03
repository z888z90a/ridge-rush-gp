// Ridge Rush GP — hand-in program (Node 22, standard library only).
//
// Copies this repository's game/ and screenshots/ into the output directory
// and writes /output/dossier.json with the vendored make.fun library, the
// summary the judge reads. Run locally with:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// In the grader MAKEFUN_OUTPUT_DIR is unset and /output is used.

import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Empty the output directory's contents without removing the directory itself:
// a fresh grader run starts empty, a local re-run must not keep stale files.
mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) {
  rmSync(join(out, name), { recursive: true, force: true });
}

cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The gate's caps for this competition (see the kit's RULES.txt): the dossier
// text is capped at 160 KiB, at most 4 screenshots of 256 KiB each, game/
// holds at most 993 entries / 48 MiB, paths at most 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error('main.ts: dossier refused —');
    for (const line of listRefusals(out, caps)) console.error(`  ${line}`);
    console.error(`(buildDossier stopped at: ${err.message})`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}

// A second pass over the tree so the report names every refusal, not just the
// first one buildDossier met. Reads listings and sizes only.
function listRefusals(dir: string, caps: DossierCaps): string[] {
  const found: string[] = [];
  const walk = (rel: string): { files: number; bytes: number } => {
    const path = join(dir, rel);
    let files = 0;
    let bytes = 0;
    let entries: ReturnType<typeof readdirSync>;
    try {
      entries = readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${rel}/ cannot be read`);
      return { files, bytes };
    }
    for (const e of entries) {
      const child = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) {
        const sub = walk(child);
        files += sub.files;
        bytes += sub.bytes;
      } else if (e.isFile()) {
        files += 1;
        bytes += statSync(join(dir, child)).size;
      } else {
        found.push(`dossier: ${child} is not a plain file`);
      }
    }
    return { files, bytes };
  };
  const game = walk('game');
  if (game.files > (caps.game_max_files ?? Infinity)) {
    found.push(`dossier cap: game/ has ${game.files} entries (max ${caps.game_max_files})`);
  }
  if (game.bytes > (caps.game_max_bytes ?? Infinity)) {
    found.push(`dossier cap: game/ is ${game.bytes} bytes (max ${caps.game_max_bytes})`);
  }
  if (!existsSync(join(dir, 'game', 'index.html'))) {
    found.push('dossier: game/index.html is missing');
  }
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    found.push('dossier: screenshots/ is missing');
  } else {
    const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image');
    if (shots.length > (caps.screenshots?.max ?? 4)) {
      found.push(`dossier cap: screenshots/ has ${shots.length} files (max ${caps.screenshots?.max})`);
    }
    for (const name of shots) {
      const size = statSync(join(shotsDir, name)).size;
      if (size > (caps.screenshots?.max_bytes ?? 262144)) {
        found.push(`dossier cap: screenshots/${name} is ${size} bytes (max ${caps.screenshots?.max_bytes})`);
      }
    }
  }
  return found;
}

console.log(`main.ts: wrote ${out}/dossier.json`);
