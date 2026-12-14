#!/usr/bin/env node
/*
 * Takes the nine showcase pictures (1280x720) of real screens and the share banner (img/partage.jpg, 1200x630:
 * title, subtitle, hero) in an invisible, silent Chromium. Battles are played by the game's own AI, then frozen.
 * Usage: node outils/captures.mjs [dossier-de-sortie]     then outils/vers_portail.sh <dossier>
 */
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const require = createRequire('/home/louisrouanet/outils/arx-playwright/package.json');
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = process.argv[2] || '/tmp/castrum-photos';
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

async function open(viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    localStorage.setItem('salle_guide_castrum-aquilae', JSON.stringify({ main: 1, bataille: 1, duel: 1, prep: 1 }));
    localStorage.setItem('castrum_aquilae_save', JSON.stringify({ next: 4, tresor: 4200, items: ['plume', 'huile', 'carreaux', 'pierre'], techs: {}, wins: 4, introSeen: true }));
  });
  await page.goto(base);
  await page.waitForFunction(() => window.__castrum);
  return { ctx, page };
}
const snap = (page, n) => page.screenshot({ path: path.join(outDir, n + '.png') });
// play a battle with the AI for s seconds, then freeze it with a unit selected
async function battle(page, idx, s, extra) {
  await page.evaluate(([i, t]) => { const c = window.__castrum; c.start({ battle: i, donation: 2000 }); c.fast(t, 'optimal'); c.freeze(true); }, [idx, s]);
  if (extra) await page.evaluate(extra);
  await page.evaluate(() => { document.getElementById('banner').hidden = true; });
  await page.waitForTimeout(350);
}

const { ctx, page } = await open({ width: 1280, height: 720 });
await page.evaluate(() => window.__castrum.go('titre')); await page.waitForTimeout(300); await snap(page, 1);
await page.evaluate(() => window.__castrum.go('recit')); await page.waitForTimeout(300); await snap(page, 2);
// placement: a card armed, the range of the crossbowman shown under the cursor
await battle(page, 1, 12, () => { const c = window.__castrum; c.G.armed = 'arbaletrier'; c.Rendu.view.armed = 'arbaletrier'; c.Rendu.view.cursor = { c: 2, r: 9, show: true }; document.querySelector('[data-type="arbaletrier"]').classList.add('armed'); });
await snap(page, 3);
// battle of the first act, a unit selected
await battle(page, 3, 48, () => { const c = window.__castrum; const u = c.Moteur.allies(c.G.battle).find((a) => a.type === 'bouclier') || c.Moteur.allies(c.G.battle)[0]; if (u) c.G.selected = u.id, c.Rendu.view.selected = u.id; });
await snap(page, 4);
// wyverns of the second act
await battle(page, 5, 40);
await snap(page, 5);
// a sapper's bomb going off
await page.evaluate(() => {
  const c = window.__castrum; c.start({ battle: 8, donation: 3000 }); c.fast(38, 'optimal');
  const b = c.G.battle;
  const foe = c.Moteur.enemies(b).sort((p, q) => q.y - p.y)[0];
  const col = foe ? Math.max(0, Math.min(8, Math.floor(foe.x))) : 4;
  const row = Math.max(b.placeLine, Math.min(12, foe ? Math.floor(foe.y) + 1 : 10));
  c.Moteur.place(b, 'sapeur', col, row);
  const sap = c.Moteur.allies(b).find((a) => a.type === 'sapeur');
  if (sap) c.Moteur.order(b, sap.id, 'special');
  for (let i = 0; i < 400 && !b.fx.some((f) => f.kind === 'boom' && f.t > 0.12); i++) c.Moteur.step(b);
  c.freeze(true);
  document.getElementById('banner').hidden = true;
});
await page.waitForTimeout(300); await snap(page, 6);
// duel at the Keep, after two rounds
await page.evaluate(() => { const c = window.__castrum; c.start({ battle: 7 }); c.fast(30, 'optimal'); c.duel(); });
await page.waitForTimeout(1800);
await page.evaluate(() => {
  const c = window.__castrum, s = c.G.duel;
  for (let k = 0; k < 7 && !s.result; k++) c.Duel.autoStep(s);
  if (s.turn === 'boss') c.Duel.bossTurn(s);
  renderDuel();
});
await page.waitForTimeout(200); await snap(page, 7);
await page.evaluate(() => window.__castrum.go('fin')); await page.waitForTimeout(300); await snap(page, 8);
// pause menu over a battle
await battle(page, 10, 50);
await page.keyboard.press('Escape'); await page.waitForTimeout(300); await snap(page, 9);
await ctx.close();

// share banner: the battle in the background, title, subtitle and the hero
{
  const { ctx: c2, page: p2 } = await open({ width: 1200, height: 630 });
  await battle(p2, 9, 55);
  await p2.evaluate(() => {
    document.getElementById('panel').style.display = 'none';
    document.getElementById('board-wrap').style.marginLeft = '600px';
    window.__castrum.Rendu.resize();
    const hero = Sprites.url('hero', 16);
    const el = document.createElement('div');
    el.innerHTML = '<div style="position:fixed;inset:0;z-index:99999;display:flex;align-items:center;background:linear-gradient(90deg,rgba(11,25,44,.97) 0%,rgba(11,25,44,.9) 52%,rgba(11,25,44,.1) 78%,rgba(11,25,44,0) 100%)">' +
      '<img src="' + hero + '" style="width:230px;height:230px;image-rendering:pixelated;margin:0 10px 0 40px;filter:drop-shadow(0 8px 0 rgba(0,0,0,.5))">' +
      '<div style="font-family:Georgia,serif;color:#f3ecdc;max-width:470px">' +
      '<div style="font-size:70px;line-height:1;color:#C5A059;text-shadow:0 4px 0 #000">Castrum<br>Aquilae</div>' +
      '<div style="font-family:system-ui,sans-serif;font-size:25px;letter-spacing:.14em;text-transform:uppercase;color:#D8D2C5;margin-top:12px">Le Siège du Mont</div>' +
      '<div style="font-family:system-ui,sans-serif;font-size:20px;color:#b9b2a2;margin-top:18px;line-height:1.35">Simili du Fort Condor de Final Fantasy VII,<br>sur un mont gardé par l\'Aigle de saint Jean</div>' +
      '<div style="font-size:19px;color:#C5A059;margin-top:16px;font-style:italic">Sub umbra alarum tuarum</div></div></div>';
    document.body.appendChild(el);
    document.querySelectorAll('#fs-btn, .sj-button, [class^="sj-"]').forEach((b) => { if (b.tagName === 'BUTTON') b.style.display = 'none'; });
  });
  await p2.waitForTimeout(300);
  await p2.screenshot({ path: path.join(root, 'img', 'partage.jpg'), type: 'jpeg', quality: 86 });
  await c2.close();
}

await browser.close();
server.close();
console.log(errors.length ? 'erreurs : ' + errors.join(' | ') : 'ok : 9 photos dans ' + outDir + ', bannière img/partage.jpg');
