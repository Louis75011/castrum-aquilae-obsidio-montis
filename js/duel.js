"use strict";

/*
 * Duel at the Keep (adaptation of the hall): when Grandcor reaches the Sanctuary gate, the condottiere and
 * two guards face him on a 5x5 grid, turn by turn. Duel is the pure logic (also run by outils/simuler.js);
 * DuelUI draws it in the page and drives it with the mouse, touch, keyboard and pad.
 */
const Duel = (function () {
  const SIZE = 5;

  function create(opts) {
    const o = Object.assign({ difficulty: "normal", act: 0, bossFraction: 1, seed: 777 }, opts);
    const d = DIFFICULTY[o.difficulty] || DIFFICULTY.normal;
    const bossHp = Math.round((220 + 100 * Math.max(0.2, o.bossFraction) + o.act * 25) / d.duel);
    return {
      seed: o.seed >>> 0 || 1, round: 1, turn: "player", active: 0, stage: "move", result: null, log: [],
      units: [
        { id: "hero", name: HERO.name, x: 2, y: 4, hp: Math.round(115 * d.duel), maxHp: Math.round(115 * d.duel), atk: [18, 25], move: 2, special: 1, guard: false },
        { id: "g1", name: "Garde de l'Arx", x: 1, y: 4, hp: 62, maxHp: 62, atk: [9, 13], move: 2, special: 0, guard: false },
        { id: "g2", name: "Garde de l'Arx", x: 3, y: 4, hp: 62, maxHp: 62, atk: [9, 13], move: 2, special: 0, guard: false }
      ],
      boss: { x: 2, y: 0, hp: bossHp, maxHp: bossHp, atk: [Math.round((21 + o.act * 2) / d.duel), Math.round((29 + o.act * 2) / d.duel)], move: 2 }
    };
  }
  function rnd(s) {
    let t = (s.seed = (s.seed + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  const roll = (s, [lo, hi]) => lo + Math.floor(rnd(s) * (hi - lo + 1));
  const man = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const living = (s) => s.units.filter((u) => u.hp > 0);
  const occupied = (s, x, y, except) => (s.boss.x === x && s.boss.y === y) || s.units.some((u) => u !== except && u.hp > 0 && u.x === x && u.y === y);

  function current(s) { return s.units[s.active]; }
  function reachable(s, u) {
    const out = [];
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      if (man(u, { x, y }) <= u.move && !occupied(s, x, y, u)) out.push({ x, y });
    }
    return out;
  }
  function moveTo(s, x, y) {
    const u = current(s);
    if (s.turn !== "player" || s.stage !== "move" || !reachable(s, u).some((c) => c.x === x && c.y === y)) return false;
    u.x = x; u.y = y;
    s.stage = "act";
    return true;
  }
  function canStrike(s) { return s.turn === "player" && s.stage === "act" && man(current(s), s.boss) === 1; }
  function act(s, kind) {
    const u = current(s);
    if (s.turn !== "player" || s.stage !== "act") return false;
    if (kind === "strike" || kind === "special") {
      if (man(u, s.boss) !== 1) return false;
      let dmg = roll(s, u.atk);
      if (kind === "special") {
        if (!u.special) return false;
        u.special = 0;
        dmg = Math.round(dmg * 2.3);
        s.log.push(u.name + " : Taille de l'Aigle, " + dmg + " dégâts !");
      } else s.log.push(u.name + " frappe : " + dmg + ".");
      s.boss.hp -= dmg;
      s.lastHit = { who: "boss", dmg };
      if (s.boss.hp <= 0) { s.boss.hp = 0; s.result = "win"; s.log.push("Grandcor s'effondre !"); return true; }
    } else if (kind === "guard") {
      u.guard = true;
      s.log.push(u.name + " se met en garde.");
    }
    next(s);
    return true;
  }
  function next(s) {
    s.stage = "move";
    let i = s.active + 1;
    while (i < s.units.length && s.units[i].hp <= 0) i++;
    if (i < s.units.length) { s.active = i; return; }
    s.turn = "boss";
  }

  // The Commander moves toward the weakest reachable fighter and strikes; every third round his horn
  // sweeps all eight cells around him.
  function bossTurn(s) {
    if (s.result || s.turn !== "boss") return;
    const b = s.boss;
    const hitUnit = (u, base) => {
      let dmg = base;
      if (u.guard) dmg = Math.round(dmg * 0.45);
      u.hp -= dmg;
      s.log.push("Grandcor frappe " + u.name + " : " + dmg + ".");
      if (u.hp <= 0) { u.hp = 0; s.log.push(u.name + " tombe."); }
    };
    if (s.round % 3 === 0) {
      s.log.push("Grandcor sonne de la corne et tournoie !");
      living(s).filter((u) => Math.abs(u.x - b.x) <= 1 && Math.abs(u.y - b.y) <= 1).forEach((u) => hitUnit(u, Math.round(roll(s, b.atk) * 0.75)));
    } else {
      const targets = living(s).sort((p, q) => (p.hp - q.hp) + (man(p, b) - man(q, b)) * 12);
      const t = targets[0];
      if (t && man(t, b) > 1) {
        // step toward the target, up to two cells
        for (let k = 0; k < b.move && man(t, b) > 1; k++) {
          const opts = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: b.x + dx, y: b.y + dy }))
            .filter((c) => c.x >= 0 && c.y >= 0 && c.x < SIZE && c.y < SIZE && !occupied(s, c.x, c.y))
            .sort((p, q) => man(p, t) - man(q, t));
          if (!opts.length) break;
          b.x = opts[0].x; b.y = opts[0].y;
        }
      }
      const adj = living(s).filter((u) => man(u, b) === 1).sort((p, q) => p.hp - q.hp);
      if (adj.length) hitUnit(adj[0], roll(s, b.atk));
    }
    if (s.units[0].hp <= 0) { s.result = "lose"; s.log.push("Le condottiere est à terre."); return; }
    s.units.forEach((u) => { u.guard = false; });
    s.round++;
    s.turn = "player";
    s.stage = "move";
    s.active = s.units.findIndex((u) => u.hp > 0);
  }

  // A sensible player, for the simulator and the demo
  function autoStep(s) {
    if (s.result) return;
    if (s.turn === "boss") { bossTurn(s); return; }
    const u = current(s);
    if (s.stage === "move") {
      const cells = reachable(s, u);
      const adj = cells.filter((c) => man(c, s.boss) === 1);
      const low = u.hp < u.maxHp * 0.3 && s.boss.hp > 30;
      const pick = (low && u.id !== "hero" ? null : adj[0]) || cells.sort((p, q) => man(p, s.boss) - man(q, s.boss))[low ? cells.length - 1 : 0] || { x: u.x, y: u.y };
      if (!moveTo(s, pick.x, pick.y)) { u.x = u.x; s.stage = "act"; }
      return;
    }
    if (man(u, s.boss) === 1) {
      if (u.special && (s.boss.hp < 60 || s.round >= 2)) act(s, "special");
      else act(s, "strike");
    } else act(s, "guard");
  }
  function autoPlay(s, limit = 400) {
    for (let i = 0; i < limit && !s.result; i++) autoStep(s);
    return s.result || "lose";
  }

  return { SIZE, create, current, reachable, moveTo, canStrike, act, bossTurn, autoStep, autoPlay, man };
})();

if (typeof module !== "undefined") module.exports = { Duel };
