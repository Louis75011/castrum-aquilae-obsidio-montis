#!/usr/bin/env node
/*
 * Balance check without rendering: N battles per difficulty for three player AIs (naive: a single corps,
 * balanced, optimal), the duel at the Keep included. Prints win rates, durations and blocked battles.
 * Usage: node outils/simuler.js [N=200] [--duel]
 */
"use strict";
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const ctx = { console, Math, JSON, Object, Array, Map, Set, Number, String, Infinity };
vm.createContext(ctx);
for (const f of ["donnees.js", "moteur.js", "duel.js"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8") + "\n;this.__last = 1;", ctx, { filename: f });
}
vm.runInContext("this.Moteur = Moteur; this.Duel = Duel; this.BATTLE_LIMIT = BATTLE_LIMIT;", ctx);
const { Moteur, Duel } = ctx;

const N = Number(process.argv[2]) || 200;
const LEVELS = ["facile", "normal", "difficile"];

function battle(level, style, k) {
  const single = ["fantassin", "assaillant", "bouclier", "arbaletrier"][k % 4];
  const b = Moteur.create({ battle: k % 12, difficulty: level, donation: 1000, seed: 1000 + k * 7919, items: [], techs: {} });
  let duel = null;
  for (let i = 0; i < 60 * 300 && (b.phase === "battle"); i++) {
    Moteur.playerAI(b, style, single);
    Moteur.step(b);
    if (b.phase === "duel") {
      const cmd = b.ents.find((e) => e.id === b.commander);
      const s = Duel.create({ difficulty: level, act: b.act, bossFraction: cmd ? cmd.hp / cmd.maxHp : 1, seed: 31 + k });
      duel = Duel.autoPlay(s);
      Moteur.duelResult(b, duel === "win");
    }
  }
  return { won: b.phase === "won", t: b.t, blocked: b.phase === "battle", duel, reason: b.reason };
}

if (process.argv.includes("--duel")) {
  for (const level of LEVELS) {
    let w = 0;
    for (let k = 0; k < N; k++) {
      const s = Duel.create({ difficulty: level, act: k % 3, bossFraction: 0.3 + (k % 7) / 10, seed: 5 + k * 13 });
      if (Duel.autoPlay(s) === "win") w++;
    }
    console.log("Duel " + level + " : " + Math.round((w / N) * 100) + " % de victoires");
  }
  process.exit(0);
}

const rows = [];
for (const level of LEVELS) {
  for (const style of ["naive", "equilibre", "optimal"]) {
    let won = 0, maxT = 0, sumT = 0, blocked = 0, duels = 0, duelWins = 0;
    const reasons = {};
    for (let k = 0; k < N; k++) {
      const r = battle(level, style, k);
      if (r.won) won++;
      if (r.blocked) blocked++;
      if (r.duel) { duels++; if (r.duel === "win") duelWins++; }
      maxT = Math.max(maxT, r.t);
      sumT += r.t;
      reasons[r.reason] = (reasons[r.reason] || 0) + 1;
    }
    rows.push({ level, style, win: Math.round((won / N) * 100) + " %", moyenne: Math.round(sumT / N) + " s", max: Math.round(maxT) + " s", blocked, duels: duels + " (" + duelWins + " gagnés)" });
    if (process.argv.includes("--why")) console.log(level, style, reasons);
  }
}
console.table(rows);
