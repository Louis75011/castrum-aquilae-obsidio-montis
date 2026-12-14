/* Castrum Aquilae: game-specific part of controle_salle.mjs. */
export default {
  url: '/',
  storage: { 'salle_guide_castrum-aquilae': JSON.stringify({ main: 1, bataille: 1, duel: 1, prep: 1 }) },
  ready: (page) => page.waitForFunction(() => window.__castrum && window.__castrum.G.screen === 'titre', null, { timeout: 8000 }).then(() => true).catch(() => false),
  // The pad cursor is the real keyboard focus inside the current screen.
  focusId: () => { const el = document.activeElement; return el && el !== document.body && el.closest('.screen.on') ? (el.id || el.textContent.trim().slice(0, 24)) : ''; },
  target: 'Récit',
  targetEffectLabel: 'l\'écran du récit s\'ouvre',
  targetEffect: () => window.__castrum.G.screen === 'recit',
  states: [
    { name: 'titre', pauseSelectors: ['.sj-fab'], enter: async () => {} },
    { name: 'titre (téléphone 390x844)', viewport: { width: 390, height: 844 }, pauseSelectors: ['.sj-fab'], enter: async () => {} },
    {
      name: 'bataille',
      pauseSelectors: ['.sj-fab'],
      enter: async (page) => { await page.evaluate(() => window.__castrum.start({ battle: 0 })); await page.waitForTimeout(600); }
    },
    {
      name: 'bataille (téléphone 390x844)',
      viewport: { width: 390, height: 844 },
      pauseSelectors: ['.sj-fab'],
      enter: async (page) => { await page.evaluate(() => window.__castrum.start({ battle: 0 })); await page.waitForTimeout(600); }
    },
    {
      name: 'duel du Donjon',
      pauseSelectors: ['.sj-fab'],
      enter: async (page) => {
        await page.evaluate(() => { const c = window.__castrum; c.start({ battle: 0 }); c.G.battle.phase = 'duel'; c.go('duel'); });
        await page.waitForTimeout(500);
      }
    }
  ]
};
