"use strict";

/*
 * Main loop of Castrum Aquilae: fixed 60 Hz simulation separated from the drawing, common pause menu
 * (socle.js), clicks of the screens, and the hook window.__castrum for the automated checks.
 */
let accumulator = 0;
let lastTime = performance.now();
const fpsWindow = [];

function drainEvents(b) {
  let hits = 0;
  for (const ev of b.events) {
    if (ev.kind === "place") Audio8.sfx("place");
    else if (ev.kind === "hit" && hits++ < 2) Audio8.sfx(ev.strong ? "strong" : "hit");
    else if (ev.kind === "heal") Audio8.sfx("heal");
    else if (ev.kind === "bomb") Audio8.sfx("bomb");
    else if (ev.kind === "fuse") Audio8.sfx("fuse");
    else if (ev.kind === "kill") Audio8.sfx("kill");
    else if (ev.kind === "gate") Audio8.sfx("gate");
    else if (ev.kind === "remove") Audio8.sfx("remove");
    else if (ev.kind === "commander") { Audio8.sfx("horn"); banner("Le Commandeur Grandcor entre dans la bataille !", 2400); }
  }
  b.events.length = 0;
}

function loop(now) {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;
  fpsWindow.push(dt);
  if (fpsWindow.length > 120) fpsWindow.shift();
  Entrees.poll(now);
  const b = G.battle;
  if (G.screen === "bataille" && b) {
    if (!G.paused && !G.frozen && b.phase === "battle") {
      accumulator += dt * G.speed;
      let n = 0;
      while (accumulator >= Moteur.DT && n < 12) {
        if (G.autoplay) Moteur.playerAI(b, G.autoplay);
        Moteur.step(b);
        accumulator -= Moteur.DT;
        n++;
        if (b.phase !== "battle") break;
      }
      if (b.phase !== "battle") { accumulator = 0; onBattleOver(); }
    } else accumulator = 0;
    drainEvents(b);
    Rendu.frame(b, now);
    updatePanel();
  }
  requestAnimationFrame(loop);
}

// ----- clicks of the screens -----
document.addEventListener("click", (ev) => {
  Audio8.unlock();
  const t = ev.target.closest("button, input");
  if (!t) return;
  const a = t.dataset.action;
  if (t.classList.contains("card")) { armType(t.dataset.type); t.blur(); return; }
  if (t.dataset.order) { doOrder(t.dataset.order); return; }
  if (t.dataset.duel) { duelAct(t.dataset.duel); return; }
  if (t.parentElement && t.parentElement.id === "duel-grid") { duelCell(Number(t.dataset.x), Number(t.dataset.y)); return; }
  if (t.dataset.don !== undefined) { G.donation = Number(t.dataset.don); renderPrep(); const btn = document.querySelector('[data-don="' + G.donation + '"]'); if (btn) btn.focus(); return; }
  if (t.dataset.tech) {
    const tech = TECHS[t.dataset.tech];
    window.Salle.confirm("Débloquer " + tech.name + " pour " + fmt(tech.cost) + " écus ?", { ok: "Débloquer", cancel: "Annuler" }).then((ok) => {
      if (!ok || saveData.tresor < tech.cost) return;
      saveData.tresor -= tech.cost;
      saveData.techs[t.dataset.tech] = true;
      persistSave();
      renderArsenal();
    });
    return;
  }
  if (t.id === "repair") { renderPrep(); return; }
  switch (a) {
    case "campaign":
      if (saveData.done && saveData.next === 0) {
        window.Salle.confirm("Recommencer la campagne ? Le trésor, les objets et l'Arsenal repartent de zéro (les records restent).", { ok: "Recommencer", cancel: "Annuler" }).then((ok) => {
          if (!ok) return;
          const wins = saveData.wins;
          saveData = defaultSave();
          saveData.wins = wins;
          saveData.introSeen = true;
          persistSave();
          renderPrep(); show("prep");
        });
        return;
      }
      if (!saveData.introSeen) { renderIntro(); show("recit"); return; }
      renderPrep(); show("prep");
      setTimeout(() => { if (G.screen === "prep") window.Salle.firstGuide("prep", guideSteps("prep")); }, 400);
      return;
    case "intro": renderIntro(); show("recit"); return;
    case "intro-done":
      saveData.introSeen = true; persistSave();
      renderPrep(); show("prep");
      return;
    case "skirmish": show("escarmouche"); return;
    case "skirmish-go":
      G.skirmishAct = Number(t.dataset.act) || 0;
      startBattle({ mode: "escarmouche", act: G.skirmishAct, donation: 1000 });
      return;
    case "guide": window.Salle.guide(guideSteps()); return;
    case "erase":
      window.Salle.confirm("Effacer la campagne de ce navigateur ? Trésor, objets et progression seront perdus.", { ok: "Effacer", cancel: "Garder" }).then((ok) => {
        if (ok) { eraseSave(); renderTitle(); }
      });
      return;
    case "to-title": renderTitle(); show("titre"); return;
    case "arsenal": renderArsenal(); show("arsenal"); return;
    case "arsenal-back": renderPrep(); show("prep"); return;
    case "prep": renderPrep(); show("prep"); return;
    case "ending": renderEnding(); show("fin"); return;
    case "fight": {
      const f = fee();
      const repair = !document.getElementById("repair-row").hidden && document.getElementById("repair").checked;
      saveData.tresor = Math.max(0, saveData.tresor - Math.min(saveData.tresor, f) - G.donation - (repair ? 400 : 0));
      persistSave();
      startBattle({ mode: "campagne", battle: saveData.next, donation: G.donation, repair });
      G.donation = 0;
      return;
    }
    default:
  }
});
document.getElementById("fs-btn").addEventListener("click", (e) => { e.stopPropagation(); toggleFullscreen(); });

// ----- common pause menu -----
window.Salle.init({
  id: "castrum-aquilae",
  music: true,
  sfx: true,
  onVolume: ({ music, sfx }) => { volume.music = music; volume.sfx = sfx; Audio8.applyVolume(); },
  difficulty: true,
  onDifficulty: () => { if (G.screen === "prep") renderPrep(); },
  controls: [
    ["Curseur de case", "Flèches, ZQSD ou WASD", "Croix ou stick gauche"],
    ["Choisir un corps", "1 à 9 et 0 (pavé aussi), A et E ou Tab pour parcourir", "LB et RB, ou Y"],
    ["Poser, choisir une unité, l'envoyer", "Entrée ou Espace", "A"],
    ["Renvoyer une unité", "R ou Suppr, clic droit", "B"],
    ["Ordre (avancer, tenir, repli)", "O", "X"],
    ["Action spéciale (bombe, tourner, soigner)", "T", "LT"],
    ["Vitesse x1 ou x2", "V", "RT"],
    ["Duel au Donjon", "Flèches, Entrée, G garde, T Taille de l'Aigle", "Croix, A, B retour"],
    ["Plein écran", "F", ""],
    ["Sur téléphone ou tablette", "Toucher une carte puis une case (glisser pour viser), toucher une unité puis un ordre, double toucher pour renvoyer", ""],
    ["Pause", "Échap ou P", "Start"]
  ],
  onPause: () => { G.paused = true; },
  onResume: () => { G.paused = false; lastTime = performance.now(); },
  onTitle: () => {
    G.battle = null; G.duel = null; G.paused = false; G.frozen = false; G.autoplay = null;
    renderTitle(); show("titre");
  },
  canTitle: () => G.screen !== "titre",
  leaveWarning: "La bataille en cours sera perdue (la campagne reste sauvegardée entre les batailles).",
  saveKeys: [SAVE_KEY],
  records: () => [
    ["Batailles gagnées", window.Salle.stat("victoires")],
    ["Meilleur acte atteint", window.Salle.stat("acte_max") || 0],
    ["Ennemis vaincus", window.Salle.stat("ennemis")],
    ["Duels gagnés au Donjon", window.Salle.stat("duels_gagnes")],
    ["Escarmouches gagnées", window.Salle.stat("escarmouches")],
    ["Campagnes achevées", window.Salle.stat("campagnes")],
    ["Trésor actuel", fmt(saveData.tresor) + " écus"]
  ],
  guide: () => guideSteps(),
  // Start waits for the opening signatures to end.
  canOpenByPad: () => !(window.SalleIntro && window.SalleIntro.active()),
  button: { top: "8px", left: "8px" }
});

// the save code may have replaced the save: reload it when the page comes back
window.addEventListener("storage", () => { saveData = loadSave(); });

// ----- start -----
Entrees.setup();
Rendu.setup(document.getElementById("board"));
window.addEventListener("resize", () => { if (G.screen === "bataille") Rendu.resize(); });
renderTitle();
show("titre");
requestAnimationFrame(loop);

if ("serviceWorker" in navigator && location.protocol.startsWith("http") && !/localhost|127\.0\.0\.1/.test(location.hostname)) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

// ----- hook for the automated checks (outils/controle.mjs) -----
window.__castrum = {
  get G() { return G; },
  get save() { return saveData; },
  set save(v) { saveData = v; persistSave(); },
  reload() { saveData = loadSave(); renderTitle(); },
  go(screen) {
    if (screen === "prep") renderPrep();
    if (screen === "arsenal") renderArsenal();
    if (screen === "recit") renderIntro();
    if (screen === "fin") renderEnding();
    if (screen === "titre") renderTitle();
    show(screen);
  },
  start(opts) { startBattle(opts || {}); return G.battle; },
  // advance the simulation by s seconds at once (no drawing), optionally with a player AI
  fast(s, ai) {
    const b = G.battle;
    for (let i = 0; i < s * 60 && b && b.phase === "battle"; i++) { if (ai) Moteur.playerAI(b, ai); Moteur.step(b); }
    return b && b.phase;
  },
  // play the whole battle at once with a player AI, the duel at the Keep included, then show the result
  play(ai) {
    const b = G.battle;
    for (let i = 0; b && i < 60 * 300 && (b.phase === "battle" || b.phase === "duel"); i++) {
      if (b.phase === "duel") {
        const cmd = b.ents.find((e) => e.id === b.commander);
        const s = Duel.create({ difficulty: difficulty(), act: b.act, bossFraction: cmd ? cmd.hp / cmd.maxHp : 1, seed: 99 + i });
        const won = Duel.autoPlay(s) === "win";
        if (won) window.Salle.add("duels_gagnes");
        G.duel = s;
        Moteur.duelResult(b, won);
        break;
      }
      Moteur.playerAI(b, ai || "optimal");
      Moteur.step(b);
    }
    if (b) onBattleOver();
    return b && b.phase;
  },
  freeze(on) { G.frozen = !!on; },
  autoplay(ai) { G.autoplay = ai || null; },
  duel() { if (G.battle) { G.battle.phase = "duel"; G.battle.reason = "test"; onBattleOver(); } },
  fps() {
    const sorted = fpsWindow.slice().sort((x, y) => x - y);
    return { mean: fpsWindow.length / fpsWindow.reduce((s, v) => s + v, 0), median: 1 / sorted[Math.floor(sorted.length / 2)] };
  },
  Moteur, Duel, Rendu
};
