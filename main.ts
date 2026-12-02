// Apex Ember GP — entry program, Node 22, stdlib only.
//
// What it does: gather this repo's game/ and screenshots/ into the output
// folder and drop a dossier.json there using the vendored make.fun helper,
// the way the kit describes. When you run it by hand, MAKEFUN_OUTPUT_DIR
// lets you point it somewhere other than /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// Folder this file lives in, and the folder the grader collects from.
const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const targetDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Copy a folder over when it is there; the destination is made either way,
// so an entry without pictures still ships an empty screenshots folder.
function copyTreeIfPresent(source: string, destination: string): void {
  mkdirSync(destination, { recursive: true });
  if (!existsSync(source)) return;
  cpSync(source, destination, { recursive: true });
}

// Stage the playable game and the pictures first.
mkdirSync(targetDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(targetDir, 'game'), { recursive: true });
copyTreeIfPresent(join(repoRoot, 'screenshots'), join(targetDir, 'screenshots'));

// Limits handed to the dossier builder. text_max_bytes is the one that
// changes the bytes; the rest simply reject an entry the scorer would
// reject anyway — too many screenshots, one too large, too many game
// files, too much game data in total, or a game path that is too long.
const limits: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(targetDir, limits);
  writeFileSync(join(targetDir, 'dossier.json'), dossier);
  console.log('main.ts: dossier.json written for Apex Ember GP');
} catch (problem) {
  if (!(problem instanceof DossierError)) throw problem;
  // The builder refuses at the first broken limit and names the offending
  // file and limit in its message. A failed run keeps its output from the
  // grader, so read that message on a local run like the one above.
  console.error(`main.ts: dossier.json not written: ${problem.message}`);
  process.exitCode = 1;
}
