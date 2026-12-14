#!/usr/bin/env node
/*
 * Touch check of Castrum Aquilae in an invisible, silent Chromium: phone upright (390x844) and sideways (844x390),
 * tablet (820x1180). Real touches go through the Chrome DevTools protocol. Checks that the whole board is
 * visible, that cards and buttons are big enough (44 px) with readable text (12 px), no sideways scrolling,
 * placing a unit with a tap (and with a slide), sending it home with a double tap, the duel by touch.
 * Usage: node outils/tactile_controle.mjs [dossier-des-captures]
 */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire('/home/louisrouanet/outils/arx-playwright/package.json');
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2] || path.join(root, 'outils', 'captures');
fs.mkdirSync(outDir, { recursive: true });

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const file = path.join(root, decodeURIComponent(req.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, r));
const origin = 'http://localhost:' + server.address().port;
// ?nointro: the opening signatures would swallow the keys and clicks of the checks.
const base = origin + '/?nointro';
const browser = await chromium.launch({
  executablePath: '/home/louisrouanet/.cache/ms-playwright/chromium_headless_shell-1254/chrome-headless-shell-linux64/chrome-headless-shell',
  args: ['--mute-audio']
});
const errors = [];
let failed = 0;
const check = (ok, msg) => { console.log((ok ? '  ok     ' : '  ECHEC  ') + msg); if (!ok) failed++; };

async function open(viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, hasTouch: true, isMobile: true, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  await page.addInitScript(() => { localStorage.setItem('salle_guide_castrum-aquilae', JSON.stringify({ main: 1, bataille: 1, duel: 1, prep: 1 })); });
  await page.goto(base);
  await page.waitForFunction(() => window.__castrum);
  const cdp = await ctx.newCDPSession(page);
  return { ctx, page, cdp };
}
const touch = (cdp, type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1 }] });
async function tap(page, cdp, x, y) { await touch(cdp, 'touchStart', x, y); await page.waitForTimeout(40); await touch(cdp, 'touchEnd'); await page.waitForTimeout(60); }
const centre = (page, sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; }, sel);
// screen point of the centre of a board cell
const cellPoint = (page, c, r) => page.evaluate(([c, r]) => { const b = document.getElementById('board').getBoundingClientRect(); const p = window.__castrum.Rendu.proj(c + 0.5, r + 0.5); return { x: b.x + p.x, y: b.y + p.y }; }, [c, r]);
const allies = (page) => page.evaluate(() => window.__castrum.Moteur.allies(window.__castrum.G.battle).length);

for (const [name, vp] of [['telephone-debout', { width: 390, height: 844 }], ['telephone-couche', { width: 844, height: 390 }], ['tablette', { width: 820, height: 1180 }]]) {
  console.log('== ' + name + ' ' + vp.width + 'x' + vp.height + ' ==');
  const { ctx, page, cdp } = await open(vp);
  // menus by touch
  await tap(page, cdp, ...Object.values(await centre(page, '[data-action="skirmish"]')));
  await page.waitForTimeout(250);
  check(await page.evaluate(() => window.__castrum.G.screen) === 'escarmouche', 'menu titre au toucher');
  await tap(page, cdp, ...Object.values(await centre(page, '[data-action="skirmish-go"][data-act="1"]')));
  await page.waitForTimeout(500);
  check(await page.evaluate(() => window.__castrum.G.screen) === 'bataille', 'bataille lancée au toucher');
  const geo = await page.evaluate(() => {
    const b = document.getElementById('board').getBoundingClientRect();
    const R = window.__castrum.Rendu;
    const tl = R.proj(0, 0), br = R.proj(9, 14);
    const pts = [[b.x + tl.x, b.y + tl.y - R.cs * 0.6], [b.x + br.x, b.y + br.y]];
    const inside = pts.every(([x, y]) => x >= 0 && y >= 0 && x <= innerWidth && y <= innerHeight);
    const cards = [...document.querySelectorAll('.card')].map((c) => c.getBoundingClientRect());
    const orders = [...document.querySelectorAll('#orders button')].map((c) => c.getBoundingClientRect());
    const visible = (r) => r.bottom <= innerHeight + 0.5 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.left >= 0;
    const small = [...document.querySelectorAll('#panel *')].filter((el) => el.childNodes.length && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && el.offsetParent)
      .map((el) => parseFloat(getComputedStyle(el).fontSize)).filter((f) => f < 12);
    return {
      inside, cell: R.cs,
      cardMin: Math.min(...cards.map((r) => Math.min(r.width, r.height))), ordersMin: Math.min(...orders.map((r) => Math.min(r.width, r.height))),
      allVisible: cards.concat(orders).every(visible), scroll: document.documentElement.scrollWidth > innerWidth + 1 || document.documentElement.scrollHeight > innerHeight + 1,
      small: small.length
    };
  });
  check(geo.inside, 'plateau entier visible (case de ' + geo.cell + ' px)');
  check(geo.cardMin >= 44 && geo.ordersMin >= 44, 'cartes et boutons d\'au moins 44 px (' + Math.round(geo.cardMin) + ' et ' + Math.round(geo.ordersMin) + ')');
  check(geo.allVisible, 'aucune carte ni bouton hors de l\'écran');
  check(!geo.scroll, 'pas de défilement de la page');
  check(geo.small === 0, 'textes du panneau d\'au moins 12 px');
  // place by tap: card, then a cell under the line
  const n0 = await allies(page);
  await tap(page, cdp, ...Object.values(await centre(page, '[data-type="bouclier"]')));
  check(await page.evaluate(() => window.__castrum.G.armed) === 'bouclier', 'toucher une carte la choisit');
  const p = await cellPoint(page, 4, 11);
  await tap(page, cdp, p.x, p.y);
  check((await allies(page)) === n0 + 1, 'toucher une case pose l\'unité');
  // place by sliding: press, slide to another cell, release
  const a = await cellPoint(page, 1, 11), z = await cellPoint(page, 2, 10);
  await touch(cdp, 'touchStart', a.x, a.y);
  for (let k = 1; k <= 5; k++) { await touch(cdp, 'touchMove', a.x + (z.x - a.x) * k / 5, a.y + (z.y - a.y) * k / 5); await page.waitForTimeout(20); }
  const preview = await page.evaluate(() => window.__castrum.Rendu.view.cursor);
  await touch(cdp, 'touchEnd'); await page.waitForTimeout(80);
  check(preview.c === 2 && preview.r === 10 && (await allies(page)) === n0 + 2, 'glisser déplace l\'aperçu de portée et pose en relâchant');
  if (name === 'telephone-debout') await page.screenshot({ path: path.join(outDir, 'tactile-' + name + '.png') });
  // orders by touch: drop the card, select the unit, Advance
  await tap(page, cdp, ...Object.values(await centre(page, '[data-type="bouclier"]')));
  await tap(page, cdp, p.x, p.y - 4);
  check(await page.evaluate(() => !!window.__castrum.G.selected), 'toucher une unité la choisit');
  await tap(page, cdp, ...Object.values(await centre(page, '[data-order="advance"]')));
  check(await page.evaluate(() => { const c = window.__castrum; const u = c.G.battle.ents.find((e) => e.id === c.G.selected); return u && u.order === 'advance'; }), 'le bouton Avancer donne l\'ordre');
  // double tap sends a unit home
  const q = await page.evaluate(() => { const c = window.__castrum; const u = c.G.battle.ents.find((e) => e.side === 'ally' && e.hp > 0 && e.type === 'bouclier' && e.order !== 'advance'); const b = document.getElementById('board').getBoundingClientRect(); const pp = c.Rendu.proj(u.x, u.y); return { x: b.x + pp.x, y: b.y + pp.y }; });
  const n1 = await allies(page);
  await tap(page, cdp, q.x, q.y); await page.waitForTimeout(60); await tap(page, cdp, q.x, q.y);
  check((await allies(page)) === n1 - 1, 'double toucher renvoie l\'unité');
  // pause button of the common menu
  await tap(page, cdp, ...Object.values(await centre(page, '.sj-fab')));
  await page.waitForTimeout(250);
  const paused = await page.evaluate(() => window.Salle.isOpen());
  check(paused, 'le bouton du menu Pause s\'ouvre au toucher');
  if (paused) { await page.evaluate(() => window.Salle.close()); await page.waitForTimeout(150); }
  // duel by touch
  await page.evaluate(() => window.__castrum.duel());
  await page.waitForTimeout(1900);
  const d = await page.evaluate(() => { const g = document.getElementById('duel-grid').getBoundingClientRect(); return { ok: g.bottom <= innerHeight && g.right <= innerWidth && g.top >= 0, cell: g.width / 5 }; });
  check(d.ok && d.cell >= 44, 'grille du duel entière, cases de ' + Math.round(d.cell) + ' px');
  const reach = await centre(page, '#duel-grid button.reach');
  await tap(page, cdp, reach.x, reach.y);
  check(await page.evaluate(() => window.__castrum.G.duel.stage === 'act'), 'toucher une case dorée déplace le combattant');
  await tap(page, cdp, ...Object.values(await centre(page, '[data-duel="guard"]')));
  check(await page.evaluate(() => window.__castrum.G.duel.active === 1), 'le bouton Garde passe au garde suivant');
  if (name !== 'tablette') await page.screenshot({ path: path.join(outDir, 'tactile-duel-' + name + '.png') });
  await ctx.close();
}

console.log('== Ordinateur : rien de tactile, manette : rien ne change ==');
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await page.goto(base);
  await page.waitForFunction(() => window.__castrum);
  check(await page.evaluate(() => !window.__castrum.G.battle && !document.body.classList.contains('tact-on') && !document.getElementById('tact')), 'pas de croix ni de bouton tactile superposé sur ordinateur');
  await ctx.close();
}

await browser.close();
server.close();
check(errors.length === 0, 'aucune erreur de page ni de console' + (errors.length ? ' : ' + errors.slice(0, 5).join(' | ') : ''));
console.log(failed ? failed + ' ECHEC(S)' : 'TOUT EST VERT');
process.exit(failed ? 1 : 0);
