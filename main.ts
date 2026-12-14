// Emberfall Tactics — entry program (Node 22, standard library only).
// The playable game lives in game/ as plain static files (canvas, no network,
// no build step). This program copies game/ and screenshots/ beside this file
// into the output directory (/output in the grader, MAKEFUN_OUTPUT_DIR locally)
// and writes dossier.json with the vendored make.fun library, so the judge sees
// the screenshots and a source outline of the tactics game: its grid, unit
// classes, terrain, abilities, enemy AI and three-chapter campaign.
//
// Local play:  node serve.ts        then open http://localhost:8080
// Local check: mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// Caps mirroring the scorer: dossier text, screenshot count/size, game tree size.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

// Preflight the screenshots before building the dossier: the scorer wants
// 3-4 JPEG/PNG renders, each at most 256 KiB, long side at most 1280px and
// short side at least 480px. Checking here turns a silent grader refusal
// into a clear local message naming the offending file.
function screenshotProblems(dir: string): string[] {
  const problems: string[] = [];
  const shots = readdirSync(dir).filter((n) => !n.startsWith('.')).sort();
  if (shots.length < 3 || shots.length > 4) problems.push(`screenshots/: ${shots.length} images (want 3-4)`);
  for (const name of shots) {
    const bytes = statSync(join(dir, name)).size;
    if (bytes > 262144) problems.push(`screenshots/${name}: ${bytes} bytes (max 262144)`);
    if (!/\.(jpe?g|png)$/i.test(name)) problems.push(`screenshots/${name}: not a JPEG or PNG`);
  }
  return problems;
}

try {
  const problems = screenshotProblems(join(out, 'screenshots'));
  if (problems.length > 0) {
    console.error('main.ts: screenshot preflight failed:\n  ' + problems.join('\n  '));
    process.exitCode = 1;
  } else {
    const dossier = buildDossier(out, caps);
    writeFileSync(join(out, 'dossier.json'), dossier);
    const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.'));
    const gameFiles = readdirSync(join(out, 'game'), { recursive: true }).length;
    console.log(`Emberfall Tactics: dossier.json ${dossier.length} bytes, ${shots.length} screenshots (${shots.join(', ')}), ${gameFiles} game entries`);
  }
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  process.exitCode = 1;
}
