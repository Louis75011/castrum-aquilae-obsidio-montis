#!/usr/bin/env node
/*
 * Browser check of Castrum Aquilae in an invisible, silent Chromium (Playwright): every screen, a whole campaign
 * of 12 battles played by the AI, keyboard (AZERTY keys too), a simulated pad next to a parasite Steam Deck
 * virtual pad, the common pause menu (Escape and Start), the save code (export then import), fluidity.
 * Usage: node outils/controle.mjs [dossier-des-captures]
 * The Playwright package and browser are those of ~/outils/arx-playwright.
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

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.json': 'application/json' };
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
const SEEN = JSON.stringify({ main: 1, bataille: 1, duel: 1, prep: 1 });

async function open(viewport, init, guides = false) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, serviceWorkers: 'block' });
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  if (!guides) await page.addInitScript((s) => { try { localStorage.setItem('salle_guide_castrum-aquilae', s); } catch (e) { /* none */ } }, SEEN);
  if (init) await page.addInitScript(init);
  await page.goto(base);
  await page.waitForFunction(() => window.__castrum);
  return { ctx, page };
}
const shot = (page, name) => page.screenshot({ path: path.join(outDir, name + '.png') });
const screen = (page) => page.evaluate(() => window.__castrum.G.screen);
const allies = (page) => page.evaluate(() => window.__castrum.Moteur.allies(window.__castrum.G.battle).length);

// A fake pad: a Steam Deck virtual pad listed first (idle), then the real one driven by window.__pad
const padInit = () => {
  window.__pad = { buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] };
  const ghost = { connected: true, index: 0, id: 'Steam Virtual Gamepad (Vendor: 28de Product: 11ff)', mapping: 'standard', buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0, 0, 0] };
  navigator.getGamepads = () => [ghost, { connected: true, index: 1, id: 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', mapping: 'standard', buttons: window.__pad.buttons, axes: window.__pad.axes }];
};
const padPress = async (page, i, ms = 90) => {
  await page.evaluate((k) => { window.__pad.buttons[k].pressed = true; }, i);
  await page.waitForTimeout(ms);
  await page.evaluate((k) => { window.__pad.buttons[k].pressed = false; }, i);
  await page.waitForTimeout(90);
};

console.log('== Intégrité des fichiers ==');
{
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  check(html.trim().endsWith('</html>'), 'index.html se termine par </html>');
  const scripts = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  check(scripts.every((s) => fs.existsSync(path.join(root, s))), scripts.length + ' scripts, tous présents');
  check(scripts[0] === 'js/intro.js' && scripts[1] === 'js/socle.js', 'intro.js puis socle.js sont chargés avant le jeu');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  check(scripts.every((s) => sw.includes("'" + s + "'")), 'sw.js met tous les scripts en cache');
  check(fs.readFileSync(path.join(root, 'js/socle.js'), 'utf8') === fs.readFileSync(path.join(root, '..', 'socle.js'), 'utf8'), 'js/socle.js est la copie exacte de jeux/socle.js');
  check(fs.existsSync(path.join(root, 'img/partage.jpg')), 'img/partage.jpg présent');
  const texts = html + scripts.filter((s) => !s.endsWith('socle.js')).map((s) => fs.readFileSync(path.join(root, s), 'utf8')).join('') + fs.readFileSync(path.join(root, 'README.md'), 'utf8');
  check(!/[—–]/.test(texts), 'aucun tiret long dans les textes ni le README');
}

console.log('== Tous les écrans, sans erreur ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  for (const s of ['titre', 'recit', 'prep', 'arsenal', 'escarmouche', 'fin']) {
    await page.evaluate((n) => window.__castrum.go(n), s);
    await page.waitForTimeout(250);
    check((await screen(page)) === s && await page.evaluate((n) => document.querySelector('#s-' + n).classList.contains('on'), s), 'écran ' + s);
    await shot(page, 'ecran-' + s);
  }
  await page.evaluate(() => window.__castrum.go('titre'));
  check(/v\d+\.\d+\.\d+/.test(await page.textContent('#version')) && await page.isVisible('#version'), 'version visible en bas de l\'écran titre');
  await page.evaluate(() => { const c = window.__castrum; c.start({ battle: 9, donation: 2000 }); c.fast(45, 'optimal'); });
  await page.waitForTimeout(400);
  check((await screen(page)) === 'bataille', 'écran de bataille');
  await shot(page, 'ecran-bataille');
  await page.keyboard.press('Escape'); await page.waitForTimeout(200);
  check(await page.evaluate(() => window.Salle.isOpen()), 'menu Pause commun');
  await shot(page, 'ecran-pause');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await page.evaluate(() => window.__castrum.duel());
  await page.waitForTimeout(1900);
  check((await screen(page)) === 'duel', 'écran du duel au Donjon');
  await shot(page, 'ecran-duel');
  // play the duel through the page: cells and buttons
  for (let k = 0; k < 120 && await page.evaluate(() => { const s = window.__castrum.G.duel; return s && !s.result; }); k++) {
    const step = await page.evaluate(() => {
      const s = window.__castrum.G.duel;
      if (window.__castrum.G.duelBusy || s.turn !== 'player') return 'wait';
      if (s.stage === 'move') {
        const u = window.__castrum.Duel.current(s);
        const cells = window.__castrum.Duel.reachable(s, u).sort((a, b) => window.__castrum.Duel.man(a, s.boss) - window.__castrum.Duel.man(b, s.boss));
        return '#duel-grid button[data-x="' + cells[0].x + '"][data-y="' + cells[0].y + '"]';
      }
      return window.__castrum.Duel.canStrike(s) ? '[data-duel="strike"]' : '[data-duel="guard"]';
    });
    if (step === 'wait') await page.waitForTimeout(250); else await page.click(step);
  }
  check(await page.evaluate(() => !!window.__castrum.G.duel.result), 'le duel se joue jusqu\'au bout à la souris : ' + await page.evaluate(() => window.__castrum.G.duel.result));
  await page.waitForFunction(() => window.__castrum.G.screen === 'resultat', null, { timeout: 8000 }).catch(() => {});
  check((await screen(page)) === 'resultat', 'écran de résultat après le duel');
  await shot(page, 'ecran-resultat');
  // the guide button on the title
  await page.evaluate(() => window.__castrum.go('titre'));
  await page.click('[data-action="guide"]'); await page.waitForTimeout(300);
  check(await page.evaluate(() => !!document.querySelector('.sj-bubble')), '« Comment jouer » au titre ouvre les bulles');
  await shot(page, 'ecran-comment-jouer');
  await page.keyboard.press('Escape'); await page.waitForTimeout(150);
  await ctx.close();
}

console.log('== Tutoriel en bulles à la première bataille ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 }, null, true);
  await page.evaluate(() => window.__castrum.start({ battle: 0 }));
  const shown = await page.waitForSelector('.sj-bubble', { timeout: 3000 }).then(() => true, () => false);
  check(shown, 'les bulles apparaissent à la première bataille');
  const t0 = await page.evaluate(() => window.__castrum.G.battle.t);
  await page.waitForTimeout(500);
  check(await page.evaluate((t) => window.__castrum.G.battle.t === t, t0), 'la bataille est figée pendant les bulles');
  let n = 0;
  while (n < 6 && await page.evaluate(() => !!document.querySelector('.sj-bubble'))) { await page.keyboard.press('Enter'); await page.waitForTimeout(200); n++; }
  check(n >= 3 && n <= 5, n + ' bulles passées à la touche Entrée');
  await page.waitForTimeout(300);
  check(await page.evaluate((t) => window.__castrum.G.battle.t > t, t0), 'la bataille repart après les bulles');
  await ctx.close();
}

console.log('== Clavier (touches physiques, AZERTY compris) ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  await page.evaluate(() => window.__castrum.start({ battle: 0, donation: 1000 }));
  await page.waitForTimeout(300);
  await page.keyboard.press('Digit1');
  check(await page.evaluate(() => window.__castrum.G.armed) === 'fantassin', 'la touche 1 (ou & en AZERTY, même code) choisit le Fantassin');
  await page.keyboard.press('KeyE');
  check(await page.evaluate(() => window.__castrum.G.armed) === 'assaillant', 'E passe au corps suivant');
  await page.keyboard.press('KeyQ');
  check(await page.evaluate(() => window.__castrum.G.armed) === 'fantassin', 'A en AZERTY (code KeyQ) revient au précédent');
  const before = await allies(page);
  await page.keyboard.press('ArrowDown'); await page.keyboard.press('KeyA'); await page.keyboard.press('KeyW');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  check((await allies(page)) === before + 1, 'flèches, ZQSD et Entrée posent une unité');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Enter'); await page.waitForTimeout(60);
  check(await page.evaluate(() => !!window.__castrum.G.selected), 'Entrée sur l\'unité la choisit');
  await page.keyboard.press('KeyO'); await page.waitForTimeout(60);
  check(await page.evaluate(() => { const c = window.__castrum; const u = c.G.battle.ents.find((e) => e.id === c.G.selected); return u && u.order === 'advance'; }), 'O donne l\'ordre Avancer');
  await page.keyboard.press('KeyR'); await page.waitForTimeout(80);
  check((await allies(page)) === before, 'R renvoie l\'unité');
  await page.keyboard.press('KeyP'); await page.waitForTimeout(200);
  check(await page.evaluate(() => window.Salle.isOpen()), 'P ouvre le menu Pause');
  const t0 = await page.evaluate(() => window.__castrum.G.battle.t);
  await page.waitForTimeout(400);
  check(await page.evaluate((t) => window.__castrum.G.battle.t === t, t0), 'la bataille est figée pendant la pause');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  check(await page.evaluate((t) => window.__castrum.G.battle.t > t && !window.Salle.isOpen(), t0), 'Échap referme et la bataille reprend');
  // menus: arrows and Enter
  await page.evaluate(() => window.__castrum.go('titre'));
  await page.waitForTimeout(200);
  await page.keyboard.press('ArrowDown'); await page.waitForTimeout(60);
  check(await page.evaluate(() => document.activeElement && document.activeElement.dataset.action === 'skirmish'), 'les flèches parcourent le menu titre');
  await page.keyboard.press('Enter'); await page.waitForTimeout(250);
  check((await screen(page)) === 'escarmouche', 'Entrée ouvre l\'Escarmouche');
  await page.keyboard.press('Backspace'); await page.waitForTimeout(250);
  check((await screen(page)) === 'titre', 'Retour arrière revient au titre');
  await ctx.close();
}

console.log('== Manette (avec une manette virtuelle Steam Deck parasite) ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 }, padInit);
  await page.waitForTimeout(300);
  check((await screen(page)) === 'titre' && !(await page.evaluate(() => window.Salle.isOpen())), 'la manette virtuelle listée en premier ne gêne pas');
  await page.evaluate(() => window.__castrum.start({ battle: 0, donation: 1000 }));
  await page.waitForTimeout(300);
  await padPress(page, 3);
  check(await page.evaluate(() => window.__castrum.G.armed) === 'fantassin', 'Y choisit une carte');
  await padPress(page, 5);
  check(await page.evaluate(() => window.__castrum.G.armed) === 'assaillant', 'RB passe au corps suivant');
  const before = await allies(page);
  await padPress(page, 13); await padPress(page, 0);
  check((await allies(page)) === before + 1, 'croix puis A pose une unité');
  await padPress(page, 1);
  check((await allies(page)) === before, 'B renvoie l\'unité sous le curseur');
  await padPress(page, 9, 120);
  await page.waitForTimeout(150);
  check(await page.evaluate(() => window.Salle.isOpen()), 'Start ouvre le menu Pause commun');
  await padPress(page, 9, 120);
  await page.waitForTimeout(200);
  check(!(await page.evaluate(() => window.Salle.isOpen())), 'Start le referme');
  // menus with the cross
  await page.evaluate(() => { window.__castrum.G.battle = null; window.__castrum.go('titre'); });
  await page.waitForTimeout(250);
  await padPress(page, 13); await padPress(page, 0);
  await page.waitForTimeout(250);
  check((await screen(page)) === 'escarmouche', 'la croix et A naviguent dans les menus');
  await padPress(page, 1); await page.waitForTimeout(250);
  check((await screen(page)) === 'titre', 'B revient au titre');
  await ctx.close();
}

console.log('== Campagne entière jouée par l\'IA (12 batailles, Facile) ==');
{
  const init = () => { localStorage.setItem('salle_reglages_castrum-aquilae', JSON.stringify({ difficulty: 'facile', music: 0.5, sfx: 0.5 })); };
  const { ctx, page } = await open({ width: 1280, height: 800 }, init);
  await page.evaluate(() => { window.__castrum.save = Object.assign(window.__castrum.save, { introSeen: true }); });
  const log = [];
  let tries = 0;
  for (let guard = 0; guard < 40; guard++) {
    const st = await page.evaluate(() => ({ next: window.__castrum.save.next, done: window.__castrum.save.done }));
    if (st.done) break;
    await page.evaluate(() => window.__castrum.go('prep'));
    await page.waitForTimeout(80);
    if (st.next === 4 || st.next === 8) {
      check(await page.isVisible('#prep-abbot'), 'l\'abbé de passage avant la bataille ' + (st.next + 1));
      await page.evaluate(() => { const s = window.__castrum.save; if (s.tresor >= 1500 && !s.techs.trifrondeur) { s.techs.trifrondeur = true; s.tresor -= 1500; } });
    }
    if (st.next === 3) await shot(page, 'ecran-preparation');
    // a donation if the purse allows, then to battle through the real button
    await page.evaluate(() => { const b = [...document.querySelectorAll('#donations button:not(:disabled)')].pop(); if (b) b.click(); });
    await page.click('[data-action="fight"]');
    await page.waitForTimeout(60);
    const phase = await page.evaluate(() => window.__castrum.play('optimal'));
    tries++;
    log.push((st.next + 1) + ':' + (phase === 'won' ? 'V' : 'D'));
    await page.waitForFunction(() => window.__castrum.G.screen === 'resultat', null, { timeout: 5000 });
  }
  const s = await page.evaluate(() => window.__castrum.save);
  check(s.done && s.items.length === 12, 'campagne achevée en ' + tries + ' batailles (' + log.join(' ') + '), 12 objets');
  await page.click('#res-buttons button.primary'); await page.waitForTimeout(250);
  check((await screen(page)) === 'fin', 'écran de fin après la douzième bataille');
  await shot(page, 'ecran-fin');
  const rec = await page.evaluate(() => [window.Salle.stat('victoires'), window.Salle.stat('acte_max'), window.Salle.stat('ennemis'), window.Salle.stat('campagnes')]);
  check(rec[0] >= 12 && rec[1] === 3 && rec[2] > 100 && rec[3] === 1, 'records : victoires ' + rec[0] + ', acte ' + rec[1] + ', ennemis ' + rec[2] + ', campagnes ' + rec[3]);
  await ctx.close();
}

console.log('== Code de sauvegarde : export puis import ==');
{
  const init = () => { localStorage.setItem('castrum_aquilae_save', JSON.stringify({ next: 5, tresor: 7777, items: ['plume', 'huile'], techs: { trifrondeur: true }, wins: 5, introSeen: true })); };
  const a = await open({ width: 1280, height: 800 }, init);
  await a.page.keyboard.press('Escape'); await a.page.waitForTimeout(200);
  await a.page.locator('.sj-item', { hasText: /auvegarde/ }).first().click(); await a.page.waitForTimeout(150);
  await a.page.locator('.sj-item', { hasText: 'Copier mon code' }).click(); await a.page.waitForTimeout(400);
  let code = await a.page.evaluate(async () => { const box = document.querySelector('.sj-code'); if (box && box.value) return box.value; try { return await navigator.clipboard.readText(); } catch (e) { return ''; } });
  check(/^SJ[01]\.castrum-aquilae\./.test(code), 'code exporté (' + code.length + ' caractères)');
  await a.ctx.close();
  const b = await open({ width: 1280, height: 800 });
  check((await b.page.evaluate(() => window.__castrum.save.next)) === 0, 'appareil neuf : campagne au début');
  await b.page.keyboard.press('Escape'); await b.page.waitForTimeout(200);
  await b.page.locator('.sj-item', { hasText: /auvegarde/ }).first().click(); await b.page.waitForTimeout(150);
  await b.page.locator('.sj-item', { hasText: 'Coller un code' }).click(); await b.page.waitForTimeout(150);
  await b.page.fill('.sj-code', code);
  await b.page.locator('.sj-item', { hasText: 'Importer ce code' }).click(); await b.page.waitForTimeout(250);
  await Promise.all([b.page.waitForNavigation(), b.page.locator('.sj-item', { hasText: 'Remplacer' }).click()]);
  await b.page.waitForFunction(() => window.__castrum);
  const s = await b.page.evaluate(() => window.__castrum.save);
  check(s.next === 5 && s.tresor === 7777 && s.items.length === 2 && s.techs.trifrondeur, 'import : bataille 6, 7777 écus, 2 objets, Trifrondeur débloqué');
  await b.ctx.close();
}

console.log('== Confirmation avant d\'effacer ==');
{
  const init = () => { localStorage.setItem('castrum_aquilae_save', JSON.stringify({ next: 3, tresor: 5000, introSeen: true })); };
  const { ctx, page } = await open({ width: 1280, height: 800 }, init);
  await page.click('[data-action="erase"]'); await page.waitForTimeout(200);
  await page.locator('.sj-item', { hasText: 'Garder' }).click(); await page.waitForTimeout(150);
  check((await page.evaluate(() => window.__castrum.save.next)) === 3, '« Garder » ne touche à rien');
  await page.click('[data-action="erase"]'); await page.waitForTimeout(200);
  await page.locator('.sj-item', { hasText: 'Effacer' }).click(); await page.waitForTimeout(150);
  check((await page.evaluate(() => window.__castrum.save.next)) === 0, '« Effacer » remet la campagne au début');
  await ctx.close();
}

console.log('== Fluidité en bataille pleine ==');
{
  const { ctx, page } = await open({ width: 1280, height: 800 });
  await page.evaluate(() => { const c = window.__castrum; c.start({ battle: 11, donation: 5000 }); c.fast(70, 'optimal'); });
  const crowd = await page.evaluate(() => window.__castrum.G.battle.ents.filter((e) => e.hp > 0).length);
  // cost of one frame: one simulation step and one full drawing
  const ms = await page.evaluate(() => {
    const c = window.__castrum, b = c.G.battle;
    const t0 = performance.now();
    for (let i = 0; i < 120; i++) { c.Moteur.step(b); c.Rendu.frame(b, performance.now()); }
    return (performance.now() - t0) / 120;
  });
  await page.waitForTimeout(3000);
  const fps = await page.evaluate(() => window.__castrum.fps());
  check(1000 / ms >= 55, crowd + ' unités : ' + ms.toFixed(2) + ' ms par image (pas + dessin), soit ' + Math.round(1000 / ms) + ' images par seconde possibles');
  check(fps.median >= 55, 'boucle mesurée dans la page : ' + Math.round(fps.median) + ' images par seconde (médiane), ' + Math.round(fps.mean) + ' en moyenne');
  await shot(page, 'ecran-bataille-pleine');
  await ctx.close();
}

await browser.close();
server.close();
check(errors.length === 0, 'aucune erreur de page ni de console' + (errors.length ? ' : ' + errors.slice(0, 5).join(' | ') : ''));
console.log(failed ? failed + ' ECHEC(S)' : 'TOUT EST VERT');
process.exit(failed ? 1 : 0);
