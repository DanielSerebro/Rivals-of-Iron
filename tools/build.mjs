// Rivals of Iron build: packages the game for players. Adapted from Spillover's build (no Android, no Mac).
//
//   node tools/build.mjs              web app + single file + dev file + Windows desktop build
//   node tools/build.mjs --web        web app + single file + dev file only (no Electron)
//   node tools/build.mjs --no-desktop same as --web
//   node tools/build.mjs --no-dev     skip the dev file
//   node tools/build.mjs --no-check   skip the rules tests and maps check (not for releases)
//
// Output, all in dist/:
//   web/                     the game as static files: host anywhere (itch.io HTML game, Netlify)
//   RivalsOfIron-web.zip     the same, zipped for itch.io
//   RivalsOfIron.html        the whole game in one file: open it in any desktop browser, no server needed
//   desktop/                 RivalsOfIron.exe (portable, one file) and RivalsOfIron.zip (the unpacked app).
//                            Windows only; Linux and the Steam Deck run it through Proton.
//   RivalsOfIron-Dev.html    the game in one file plus the dev tools panel (js/dev.js). Keeps its own saves.
//                            js/dev.js is stripped from every other output, and the build fails if it leaks.
// The demo edition (WP16) and the server exe (WP10) are added to this script when they exist.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const DESK = path.join(ROOT, 'desktop');
const args = new Set(process.argv.slice(2));
const wantDesktop = !args.has('--web') && !args.has('--no-desktop');

// everything the game needs at runtime
const GAME = ['index.html', 'css', 'js', 'fonts', 'icons'];   // add 'img' back when the game has pictures
const log = (...a) => console.log('›', ...a);

const EDITIONS = [
  { id: 'full', name: 'Rivals of Iron', file: 'RivalsOfIron', out: DIST },
  // single file only: no web app, zip or desktop build
  { id: 'dev', dev: true, name: 'Rivals of Iron Dev', file: 'RivalsOfIron-Dev', out: DIST, singleOnly: true },
].filter(e => !e.dev || !args.has('--no-dev'));

function walk(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out); else out.push(path.relative(base, p).split(path.sep).join('/'));
  }
  return out;
}
// The dev build is the same code with one flag set before the scripts load (DEV in js/data.js).
const DEV_TAG = '<script src="js/dev.js"></script>';
function patchIndex(html, ed) {
  if (!html.includes(DEV_TAG)) throw new Error('index.html no longer loads js/dev.js where the build expects it');
  if (ed.dev) return html
    .replace('<title>Rivals of Iron</title>', `<title>${ed.name}</title>`)
    .replace(DEV_TAG, '<script>window.RIVALS_DEV = true;</script>\n' + DEV_TAG);
  return html.replace(DEV_TAG, '');   // players never get the dev tools
}
function copyGame(to, ed) {
  fs.rmSync(to, { recursive: true, force: true });
  fs.mkdirSync(to, { recursive: true });
  for (const f of GAME) fs.cpSync(path.join(ROOT, f), path.join(to, f), { recursive: true });
  fs.rmSync(path.join(to, 'js', 'dev.js'), { force: true });
  const idx = path.join(to, 'index.html');
  fs.writeFileSync(idx, patchIndex(fs.readFileSync(idx, 'utf8'), ed));
  checkNoDev(to);
}
// fail if the dev panel turns up anywhere in a player output
function checkNoDev(dir) {
  for (const f of walk(dir)) if (/\.(js|html)$/.test(f)) {
    const t = fs.readFileSync(path.join(dir, f), 'utf8');
    if (/const Dev = {/.test(t) || t.includes(DEV_TAG) || /RIVALS_DEV\s*=\s*true/.test(t)) throw new Error(`dev tools leaked into a player build: ${f}`);
  }
}

/* ---------- checks ---------- */
for (const f of GAME) if (!fs.existsSync(path.join(ROOT, f))) {
  if (f === 'fonts') { log('fonts missing, downloading'); execSync('node tools/fetch-fonts.mjs', { cwd: ROOT, stdio: 'inherit' }); }
  else if (f === 'icons') { log('icons missing, drawing placeholders'); execSync('node tools/make-icons.mjs', { cwd: ROOT, stdio: 'inherit' }); }
  else throw new Error('missing ' + f);
}
// A bad map or a failing ruling fails the build.
if (!args.has('--no-check')) {
  log('maps check');
  execSync('node tools/maps-check.mjs', { cwd: ROOT, stdio: 'inherit' });
  log('rules tests');
  try { execSync('node --test "tools/tests/*.test.mjs"', { cwd: ROOT, stdio: 'pipe' }); }
  catch (e) { throw new Error('rules tests failed:\n' + (e.stdout || '') + (e.stderr || '')); }
}
// js/version.js is the one place the version lives (committed). Every build adds 1 to its last
// number and copies it into desktop/package.json.
const VFILE = path.join(ROOT, 'js', 'version.js');
const vsrc = fs.readFileSync(VFILE, 'utf8');
const vm = vsrc.match(/const VERSION = '(\d+)\.(\d+)\.(\d+)';/);
if (!vm) throw new Error("js/version.js needs const VERSION = 'x.y.z';");
const version = `${vm[1]}.${vm[2]}.${+vm[3] + 1}`;
fs.writeFileSync(VFILE, vsrc.replace(vm[0], `const VERSION = '${version}';`));
const PKG = path.join(DESK, 'package.json'), pkgSrc = fs.readFileSync(PKG, 'utf8');
if (JSON.parse(pkgSrc).version !== version) fs.writeFileSync(PKG, pkgSrc.replace(/"version": "[^"]*"/, `"version": "${version}"`));
log('version ' + version);
fs.mkdirSync(DIST, { recursive: true });

// minimal zip writer (deflate), so the build needs nothing installed
function zip(dir, out) {
  const parts = [], central = []; let offset = 0;
  const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc32 = b => { let c = -1; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  for (const f of walk(dir)) {
    const data = fs.readFileSync(path.join(dir, f)), comp = zlib.deflateRawSync(data, { level: 9 }), name = Buffer.from(f);
    const crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(0, 10); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(name.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(0, 12); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(name.length, 28); ch.writeUInt32LE(offset, 42);
    parts.push(lh, name, comp); central.push(ch, name); offset += 30 + name.length + comp.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(central.length / 2, 8); end.writeUInt16LE(central.length / 2, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  fs.writeFileSync(out, Buffer.concat([...parts, cd, end]));
}
const rel = p => path.relative(ROOT, p).split(path.sep).join('/');

for (const ed of EDITIONS) {
  log(`— ${ed.name} —`);
  fs.mkdirSync(ed.out, { recursive: true });

  /* ---------- 1. web app + zip ---------- */
  if (!ed.singleOnly) {
    const WEB = path.join(ed.out, 'web');
    copyGame(WEB, ed);
    log('web app →', rel(WEB));
    zip(WEB, path.join(ed.out, ed.file + '-web.zip'));
    log('web zip →', rel(path.join(ed.out, ed.file + '-web.zip')));
  }

  /* ---------- 2. single-file HTML ---------- */
  {
    const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');
    const dataUri = (f, type) => `data:${type};base64,${fs.readFileSync(path.join(ROOT, f)).toString('base64')}`;
    const fontsCss = read('fonts/fonts.css').replace(/url\(([^)]+\.woff2)\)/g, (_, f) => `url(${dataUri('fonts/' + f, 'font/woff2')})`);
    let html = patchIndex(read('index.html'), ed);
    html = html.replace('<link rel="stylesheet" href="fonts/fonts.css">', () => `<style>\n${fontsCss}</style>`);
    const css = read('css/style.css').replace(/url\(\.\.\/(img\/[\w.-]+\.(jpg|png))\)/g, (_, f, ext) => `url(${dataUri(f, ext === 'jpg' ? 'image/jpeg' : 'image/png')})`);
    html = html.replace('<link rel="stylesheet" href="css/style.css">', () => `<style>\n${css}</style>`);
    html = html.replace(/src="(img\/[\w.-]+\.(jpg|png))"/g, (_, f, ext) => `src="${dataUri(f, ext === 'jpg' ? 'image/jpeg' : 'image/png')}"`);
    html = html.replace(/<link rel="icon" href="([^"]+)"([^>]*)>/g, (_, f, rest) => `<link rel="icon" href="${dataUri(f, 'image/png')}"${rest}>`);
    html = html.replace(/<script src="(js\/[\w.]+)"><\/script>/g, (_, f) => `<script>\n${read(f).replace(/<\/script/gi, '<\\/script')}\n</script>`);
    if (/(href|src)="(css|js|fonts|img|icons)\//.test(html) || /url\(\.\.\//.test(html)) throw new Error('single-file build still references an external file');
    if (!ed.dev && /const Dev = {/.test(html)) throw new Error('dev tools leaked into a player build');
    const out = path.join(ed.out, ed.file + '.html');
    fs.writeFileSync(out, html);
    log('single file →', rel(out), `(${Math.round(html.length / 1024)} KB)`);
  }

  /* ---------- 3. desktop (Electron, Windows) ---------- */
  if (wantDesktop && !ed.singleOnly) {
    copyGame(path.join(DESK, 'game'), ed);
    if (!fs.existsSync(path.join(DESK, 'node_modules', 'electron-builder'))) {
      log('installing Electron tooling (first build only, ~200 MB)');
      execSync('npm install --no-audit --no-fund', { cwd: DESK, stdio: 'inherit' });
    }
    log('building desktop app (Windows)');
    execSync('npx electron-builder --win --publish never', { cwd: DESK, stdio: 'inherit' });
    log('desktop →', rel(path.join(ed.out, 'desktop')));
  }
}
log('done');
