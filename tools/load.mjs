// Loads the game's plain scripts (data, cards, rules, ai, look) into a fresh Node context and returns their globals.
// Each call is a new, independent copy, so a test or sim run can change BAL without touching another.
//   import { loadGame } from './load.mjs';  const G = loadGame();  G.Rules.newMatch(...)
//   loadGame({ dir })   load from another js/ folder (e.g. a build's), loadGame({ tune: 'BAL.resolve=60' })
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['data.js', 'cards.js', 'rules.js', 'ai.js', 'look.js'];
const EXPORTS = ['BAL', 'TERRAIN', 'T_OPEN', 'T_RAMPART', 'T_MIRE', 'NDOMAIN', 'DOMAINS', 'TERRAIN_BY_CH', 'HINDERS', 'CLASSES', 'BEATS', 'TRAITS', 'OATHS', 'MAPS', 'MAP_CHECK', 'RULINGS', 'CARDS', 'STAT_KNOBS', 'AI_W', 'UI_T', 'HOUSES', 'Rules', 'AI', 'Look'];

export function loadGame(opts = {}) {
  const dir = opts.dir || path.join(ROOT, 'js');
  let src = FILES.map(f => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n;\n');
  // TUNE runs after the data loads and before the engine prepares the cards
  if (opts.tune) src += `\n;${opts.tune};\n`;
  src += `\n;Rules.prep();\n({ ${EXPORTS.join(', ')} })`;
  const ctx = vm.createContext({ console, Math, JSON, Set, Map, Int8Array, Int16Array, Int32Array, Uint8Array, Float64Array, Error, performance });
  return new vm.Script(src, { filename: 'game.js' }).runInContext(ctx);
}
