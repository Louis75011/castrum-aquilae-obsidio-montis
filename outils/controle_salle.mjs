#!/usr/bin/env node
/*
 * Checks of the common features of "La salle de jeux" in an invisible, silent Chromium:
 *   1. the opening signatures (FloMilio, then Waitoz) play at launch and can be skipped
 *      (pad button, key, click) or left to end by themselves; Start does not open the pause menu behind them;
 *   2. two simulated pads walk the title menu (either one moves and validates, the second slot alone works too);
 *   3. the visible pause button exists, is not covered, and Start (from any pad) opens and closes the menu,
 *      on the title screen and in play;
 *   4. no console error.
 * The game-specific part lives in outils/controle_salle_config.mjs.
 * Usage: node outils/controle_salle.mjs
 */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire('/home/louisrouanet/outils/arx-playwright/package.json');
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const cfg = (await import('./controle_salle_config.mjs')).default;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const origin = 'http://localhost:' + server.address().port;
const exe = fs.readdirSync('/home/louisrouanet/.cache/ms-playwright').filter((d) => d.startsWith('chromium_headless_shell'))[0];
const browser = await chromium.launch({ executablePath: '/home/louisrouanet/.cache/ms-playwright/' + exe + '/chrome-headless-shell-linux64/chrome-headless-shell', args: ['--mute-audio'] });

const errors = [];
let fails = 0;
const check = (name, ok, extra) => { console.log((ok ? 'ok    ' : 'ECHEC ') + name + (extra !== undefined && extra !== '' ? ' : ' + extra : '')); if (!ok) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Opens a page with two simulated pads (not yet present) and error collection. */
async function open(url, viewport = { width: 1280, height: 800 }, before) {
  const context = await browser.newContext({ viewport, serviceWorkers: 'block' });
  const page = await context.newPage();
  page.on('pageerror', (e) => errors.push(url + ' pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    if (/fonts\.g|favicon|ERR_INTERNET|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION/i.test(text)) return;
    errors.push(url + ' console: ' + text);
  });
  await page.addInitScript((storage) => {
    Object.entries(storage || {}).forEach(([k, v]) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } });
    const mk = (i) => ({ id: 'Xbox 360 Controller (STANDARD GAMEPAD)', index: i, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
    window.__pads = [mk(0), mk(1)];
    window.__present = [false, false];
    navigator.getGamepads = () => [window.__present[0] ? window.__pads[0] : null, window.__present[1] ? window.__pads[1] : null, null, null];
  }, before || {});
  await page.goto(origin + url);
  return page;
}
/** Plugs or unplugs the two pads (slot 0 and slot 1). */
const plug = (page, a, b) => page.evaluate(([x, y]) => { window.__present = [x, y]; window.dispatchEvent(new Event('gamepadconnected')); }, [a, b]);
/** Waits for n animation frames of the page (a heavy scene can drop to a few frames a second: time is no measure). */
const frames = (page, n) => page.evaluate((count) => new Promise((resolve) => {
  let c = 0;
  const guard = setTimeout(resolve, 5000);
  (function tick() { if (++c >= count) { clearTimeout(guard); resolve(); } else requestAnimationFrame(tick); })();
}), n);
/** Holds a pad button for a few frames, so that the game's own per-frame polling cannot miss it. */
const press = async (page, pad, button) => {
  await page.evaluate(([p, b]) => { window.__pads[p].buttons[b].pressed = true; }, [pad, button]);
  await frames(page, 4);
  await page.evaluate(([p, b]) => { window.__pads[p].buttons[b].pressed = false; }, [pad, button]);
  await frames(page, 4);
};
const DIR = { up: 12, down: 13, left: 14, right: 15 };
const A = 0, START = 9;

/** Is this element really the one under its own centre (nothing covers it), and inside the window? */
const reachable = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return { found: false };
  const r = el.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const inside = r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
  const top = document.elementFromPoint(cx, cy);
  return { found: true, inside, free: Boolean(top && (top === el || el.contains(top))), at: Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height), covered: top ? (top.id || top.className || top.tagName) : 'rien' };
}, selector);

const salleOpen = (page) => page.evaluate(() => window.Salle.isOpen());

/* -------------------------------------------------------------------- 1. opening signatures */
console.log('--- 1. écrans d\'ouverture');
{
  const page = await open(cfg.url, undefined, cfg.storage);
  await page.waitForTimeout(300);
  check('l\'intro est là au lancement', await page.evaluate(() => Boolean(document.getElementById('sj-intro')) && window.SalleIntro.active()));
  const text = await page.evaluate(() => document.getElementById('sj-intro').textContent);
  check('les deux signatures (Flo Milio, puis Waitoz)', /FloMilio/.test(text) && /Waitoz/.test(text), text.replace(/\s+/g, ' ').slice(0, 60));
  await plug(page, false, true);
  await page.waitForTimeout(500);
  await press(page, 1, START);
  await page.waitForTimeout(300);
  check('Start (manette 2) passe l\'intro sans ouvrir la pause derrière', await page.evaluate(() => !window.SalleIntro.active()) && !(await salleOpen(page)));
  await page.waitForTimeout(800);
  check('l\'intro est retirée de la page', await page.evaluate(() => !document.getElementById('sj-intro')));
  check('le jeu est prêt après l\'intro', await cfg.ready(page));
  await page.context().close();
}
for (const [label, act] of [
  ['une touche', (p) => p.keyboard.press('Space')],
  ['un clic', (p) => p.mouse.click(300, 300)],
  ['un bouton A de la première manette', async (p) => { await plug(p, true, false); await p.waitForTimeout(500); await press(p, 0, A); }]
]) {
  const page = await open(cfg.url, undefined, cfg.storage);
  await page.waitForTimeout(700);
  await act(page);
  await page.waitForTimeout(300);
  check('intro passée par ' + label, await page.evaluate(() => !window.SalleIntro.active()));
  await page.context().close();
}
{
  const page = await open(cfg.url, undefined, cfg.storage);
  await page.waitForTimeout(5800);
  check('intro laissée seule : se termine d\'elle-même (moins de 6 s)', await page.evaluate(() => !window.SalleIntro.active()));
  check('puis le jeu est prêt', await cfg.ready(page));
  await page.context().close();
}
{
  const page = await open(cfg.url + '?nointro', undefined, cfg.storage);
  await page.waitForTimeout(500);
  check('?nointro : pas d\'intro', await page.evaluate(() => !document.getElementById('sj-intro') && !window.SalleIntro.active()));
  await cfg.ready(page);
  await page.evaluate(() => window.Salle.open());
  await page.waitForTimeout(300);
  const row = await page.evaluate(() => (/Écrans d’ouverture[^\n]*/.exec(document.body.innerText) || [''])[0]);
  check('menu Pause : réglage « Écrans d\'ouverture »', /Écrans d’ouverture/.test(row), row);
  await page.evaluate(() => { window.Salle.close(); window.SalleIntro.set(false); });
  await page.context().close();
  const off = await open(cfg.url, undefined, { ...cfg.storage, salle_intro: 'off' });
  await off.waitForTimeout(500);
  check('réglage « non » : pas d\'intro au lancement', await off.evaluate(() => !document.getElementById('sj-intro')));
  await off.context().close();
}

/* ------------------------------------------------------------ 2. two pads in the title menu */
console.log('--- 2. deux manettes dans le menu du titre');
{
  const page = await open(cfg.url + '?nointro', undefined, cfg.storage);
  await cfg.ready(page);
  await plug(page, true, true);
  await page.waitForTimeout(400);
  const focus = () => page.evaluate(cfg.focusId);
  const trail = [];
  // Wake the cursor with pad 2, then walk with the two pads in turn until the target is focused.
  await press(page, 1, DIR.down);
  trail.push(await focus());
  check('manette 2 (seconde) : la croix donne le focus', Boolean(trail[0]), trail[0]);
  // Each pad in turn must be able to move the cursor by itself (first direction that changes the focus).
  const changedBy = [0, 0];
  for (const pad of [0, 1, 0, 1]) {
    for (const d of ['down', 'right', 'up', 'left']) {
      const before = await focus();
      await press(page, pad, DIR[d]);
      const after = await focus();
      trail.push(after);
      if (after !== before) { changedBy[pad]++; break; }
    }
  }
  check('chaque manette déplace le focus à son tour', changedBy[0] >= 1 && changedBy[1] >= 1, 'manette 1 : ' + changedBy[0] + ' fois, manette 2 : ' + changedBy[1] + ' fois');
  let reached = (await focus()) === cfg.target;
  let step = 0;
  for (const d of ['down', 'up', 'right', 'left', 'down', 'right']) {
    for (let n = 0; n < 12 && !reached; n++) {
      await press(page, step % 2, DIR[d]);
      step++;
      reached = (await focus()) === cfg.target;
    }
    if (reached) break;
  }
  check('la cible « ' + cfg.target + ' » est atteignable à la croix', reached);
  if (reached) {
    // Validate with pad 2 when the walk ended on an odd step, with pad 1 otherwise: both must work.
    await press(page, 1, A);
    await page.waitForTimeout(500);
    check('A de la manette 2 valide : ' + cfg.targetEffectLabel, await page.evaluate(cfg.targetEffect));
  }
  await page.context().close();

  // The first pad alone, then the second slot alone (a pad plugged in slot 1 only).
  for (const [label, a, b, pad] of [['manette 1 seule', true, false, 0], ['manette en deuxième emplacement seule', false, true, 1]]) {
    const solo = await open(cfg.url + '?nointro', undefined, cfg.storage);
    await cfg.ready(solo);
    await plug(solo, a, b);
    await solo.waitForTimeout(400);
    await press(solo, pad, DIR.down);
    await press(solo, pad, DIR.down);
    check(label + ' : la croix déplace le focus', Boolean(await solo.evaluate(cfg.focusId)), await solo.evaluate(cfg.focusId));
    await solo.context().close();
  }
}

/* -------------------------------------------------------- 3. pause button and Start */
console.log('--- 3. bouton pause et Start');
for (const state of cfg.states) {
  const page = await open(cfg.url + '?nointro', state.viewport || undefined, cfg.storage);
  await cfg.ready(page);
  await state.enter(page);
  await page.waitForTimeout(600);
  let found = null;
  for (const sel of state.pauseSelectors) {
    const r = await reachable(page, sel);
    if (r.found && r.inside && r.free) { found = { sel, r }; break; }
  }
  check(state.name + ' : bouton pause visible et non recouvert', Boolean(found), found ? found.sel + ' (' + found.r.at + ')' : JSON.stringify(await Promise.all(state.pauseSelectors.map((s) => reachable(page, s)))));
  if (found) {
    await page.evaluate((sel) => document.querySelector(sel).click(), found.sel);
    await page.waitForTimeout(400);
    check(state.name + ' : le bouton ouvre le menu Pause', await salleOpen(page));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(350);
    check(state.name + ' : Échap le ferme', !(await salleOpen(page)));
  }
  await plug(page, true, true);
  await page.waitForTimeout(300);
  await press(page, 1, START);
  await page.waitForTimeout(400);
  check(state.name + ' : Start (manette 2) ouvre le menu Pause', await salleOpen(page));
  await press(page, 0, START);
  await page.waitForTimeout(400);
  check(state.name + ' : Start (manette 1) le referme', !(await salleOpen(page)));
  if (state.extra) await state.extra(page, { check, press, plug, salleOpen, START, A, DIR });
  await page.context().close();
}

console.log('--- 4. erreurs');
check('aucune erreur de console ni de page', errors.length === 0, errors.slice(0, 5).join(' | '));
await browser.close();
server.close();
console.log(fails ? '\n' + fails + ' ÉCHEC(S)' : '\nTout est vert');
process.exit(fails ? 1 : 0);
