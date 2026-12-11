"use strict";

/*
 * Battle simulation of Castrum Aquilae: fixed step (60 Hz), no DOM, serialisable state.
 * Used by the game (jeu.js), by the automated checks and by outils/simuler.js under Node.
 *
 *   const b = Moteur.create({ battle: 0..11, difficulty: 'normal', donation: 0, items: [], techs: {}, seed })
 *   Moteur.step(b)                       one tick of 1/60 s
 *   Moteur.place(b, type, col, row)      '' when placed, else the reason
 *   Moteur.order(b, id, kind, arg)       kind: advance | hold | retreat | move {x,y} | attack id | special
 *   Moteur.remove(b, id)                 sends a unit home (half of its cost comes back)
 *   Moteur.playerAI(b, style, type)      naive | equilibre | optimal, called by the simulator and the demo
 *   b.phase: 'battle' | 'duel' (the Commander reached the gate) | 'won' | 'lost'
 */
const Moteur = (function () {
  const DT = 1 / 60;

  // ----- Random numbers (seeded, so a battle can be replayed) -----
  function rng(b) {
    let t = (b.seed = (b.seed + 0x6D2B79F5) | 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // ----- Distance fields over the grid (cached per target cell) -----
  const fields = new Map();
  function field(tc, tr) {
    const key = tr * COLS + tc;
    if (fields.has(key)) return fields.get(key);
    const dist = new Array(COLS * ROWS).fill(Infinity);
    const queue = [key];
    dist[key] = 0;
    while (queue.length) {
      const k = queue.shift();
      const c = k % COLS, r = (k / COLS) | 0;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
        if (isBlocked(nc, nr) && !(nc === tc && nr === tr)) continue;
        const nk = nr * COLS + nc;
        if (dist[nk] > dist[k] + 1) { dist[nk] = dist[k] + 1; queue.push(nk); }
      }
    }
    fields.set(key, dist);
    return dist;
  }

  // ----- Creation -----
  function create(opts) {
    const o = Object.assign({ battle: 0, difficulty: "normal", donation: 0, items: [], techs: {}, seed: 12345, skirmish: false }, opts);
    const i = Math.max(0, Math.min(11, o.battle));
    const act = Math.floor(i / 4);
    const d = DIFFICULTY[o.difficulty] || DIFFICULTY.normal;
    const items = o.items.map((id) => ITEMS.find((it) => it.id === id)).filter(Boolean);
    const bonus = { budget: 0, heal: 0, atk: {}, gate: 0, bomb: 0 };
    items.forEach((it) => {
      bonus.budget += it.budget || 0;
      bonus.heal += it.heal || 0;
      bonus.gate += it.gate || 0;
      bonus.bomb += it.bomb || 0;
      Object.entries(it.atk || {}).forEach(([k, v]) => { bonus.atk[k] = (bonus.atk[k] || 0) + v; });
    });
    const b = {
      battle: i, act, difficulty: o.difficulty, skirmish: o.skirmish, seed: o.seed >>> 0 || 1,
      t: 0, tick: 0, phase: "battle", reason: "", nextId: 1,
      ents: [], bombs: [], fx: [], events: [],
      budget: Math.round((2750 + 200 * i) * d.budget + o.donation + bonus.budget),
      gateMax: 450 + bonus.gate, gateHp: 450 + bonus.gate,
      placeLine: PLACE_LINE_START, bonus, techs: Object.assign({}, o.techs),
      kills: 0, lost: 0, spawned: 0, queue: [], commander: null, duelDone: false,
      aiClock: 0, aiState: {}
    };
    // Spawn schedule: waves every few seconds through the three passages, the Commander after 65 %
    const total = Math.round((8 + 1.8 * i) * d.count);
    const lanes = [0, 1, 2];
    let t = 4, lane = Math.floor(rng(b) * 3);
    const order = [];
    for (let n = 0; n < total;) {
      const size = Math.min(total - n, 2 + Math.floor(rng(b) * (act + 2)));
      if (lane % 3 === 0) lanes.sort(() => rng(b) - 0.5);
      const l = lanes[lane % 3];
      lane++;
      for (let k = 0; k < size; k++) order.push({ t: t + k * 1.4, lane: l });
      n += size;
      t += Math.max(6, 15 - act * 2 - i * 0.25) + rng(b) * 4;
    }
    b.queue = order;
    const cmdAt = order[Math.floor(order.length * 0.65)].t + 2;
    b.queue.push({ t: cmdAt, lane: 1, type: "commandeur" });
    b.queue.sort((a, c) => a.t - c.t);
    b.totalEnemies = b.queue.length;
    // Commander strength: 2000, 4000, 8000 at the end of each act, as in the original; less before
    const step = i % 4;
    const base = act === 0 ? 900 : COMMANDER_HP[act - 1];
    b.commanderHp = Math.round((step === 3 ? COMMANDER_HP[act] : base * 0.5 + (COMMANDER_HP[act] - base * 0.5) * (0.25 + step * 0.2)) * d.boss);
    if (o.skirmish) b.commanderHp = Math.round(COMMANDER_HP[act] * 0.6 * d.boss);
    return b;
  }

  // ----- Entities -----
  function makeAlly(b, type, x, y) {
    const u = UNITS[type];
    return {
      id: b.nextId++, side: "ally", type, x, y, hp: u.hp, maxHp: u.hp,
      atk: u.atk + (b.bonus.atk[type] || 0), cd: 0.3, order: "hold", ax: x, ay: y, target: null,
      fixed: !!u.fixed, facing: -Math.PI / 2, cohesion: false, isolated: false, hit: 0, born: b.t, anim: 0
    };
  }
  function makeEnemy(b, type, lane) {
    const e = ENEMIES[type];
    const d = DIFFICULTY[b.difficulty] || DIFFICULTY.normal;
    const hp = type === "commandeur" ? b.commanderHp : Math.round(e.hp * d.hp * (1 + b.act * 0.08));
    const col = ENTRANCES[lane];
    return {
      id: b.nextId++, side: "enemy", type, x: col + 0.5, y: 0.5, hp, maxHp: hp,
      atk: Math.round(e.atk * d.atk * (1 + b.act * 0.06)), cd: 1, fly: !!e.fly, boss: !!e.boss, target: null, hit: 0, anim: 0, lane
    };
  }
  const allies = (b) => b.ents.filter((e) => e.side === "ally" && e.hp > 0);
  const enemies = (b) => b.ents.filter((e) => e.side === "enemy" && e.hp > 0);
  const dist = (a, c) => Math.hypot(a.x - c.x, a.y - c.y);

  function rangeOf(b, a) {
    const u = UNITS[a.type];
    let r = u.rmax === 1 ? 1.25 : u.rmax + 0.25;
    if (u.rmax > 1 && a.y >= 5 && a.y < 9) r += 1;   // rampart tier: archers and engines see further
    return r;
  }

  // ----- Placement -----
  function canPlace(b, type, c, r) {
    const u = UNITS[type];
    if (!u) return "Type inconnu.";
    if (b.phase !== "battle") return "La bataille est finie.";
    if (u.tech && !b.techs[u.tech]) return "À débloquer à l'Arsenal.";
    if (allies(b).length >= MAX_UNITS) return "Vingt unités au plus sur le plateau.";
    if (b.budget < u.cost) return "Trésor insuffisant.";
    if (r < b.placeLine || r > 12 || c < 0 || c >= COLS) return "Hors de la zone de placement.";
    if (isBlocked(c, r)) return "Case infranchissable.";
    if (b.ents.some((e) => e.hp > 0 && !e.fly && Math.floor(e.x) === c && Math.floor(e.y) === r)) return "Case occupée.";
    return "";
  }
  function place(b, type, c, r) {
    const why = canPlace(b, type, c, r);
    if (why) return why;
    const a = makeAlly(b, type, c + 0.5, r + 0.5);
    b.budget -= UNITS[type].cost;
    b.ents.push(a);
    b.events.push({ kind: "place", x: a.x, y: a.y, type });
    return "";
  }
  function remove(b, id) {
    const a = b.ents.find((e) => e.id === id && e.side === "ally" && e.hp > 0);
    if (!a) return false;
    // half of the cost comes back, less if the unit is wounded
    b.budget += Math.round(UNITS[a.type].cost * 0.5 * (a.hp / a.maxHp));
    a.hp = 0;
    a.removed = true;
    b.fx.push({ kind: "puff", x: a.x, y: a.y, t: 0, life: 0.5 });
    b.events.push({ kind: "remove", x: a.x, y: a.y });
    return true;
  }

  // ----- Orders -----
  function order(b, id, kind, arg) {
    const a = b.ents.find((e) => e.id === id && e.side === "ally" && e.hp > 0);
    if (!a) return false;
    const u = UNITS[a.type];
    if (kind === "special") {
      if (u.bomb) {
        if (b.bombs.some((x) => x.owner === a.id)) return false;
        b.bombs.push({ owner: a.id, x: a.x, y: a.y - 0.2, fuse: 2.5 });
        b.events.push({ kind: "fuse", x: a.x, y: a.y });
        return true;
      }
      if (u.fixed) {
        const dirs = [-Math.PI / 2, -Math.PI / 4, -3 * Math.PI / 4];
        const k = dirs.findIndex((v) => Math.abs(v - a.facing) < 0.01);
        a.facing = dirs[(k + 1) % 3];
        return true;
      }
      if (u.heal) {
        const w = allies(b).filter((o) => o !== a && o.hp < o.maxHp && dist(o, a) <= 3).sort((p, q) => p.hp / p.maxHp - q.hp / q.maxHp)[0];
        if (w) { a.healTarget = w.id; return true; }
        return false;
      }
      return false;
    }
    if (u.fixed) return false;
    a.target = null;
    a.order = kind;
    if (kind === "hold") { a.ax = a.x; a.ay = a.y; }
    if (kind === "retreat") { a.ax = Math.floor(a.x) + 0.5; a.ay = 11.5; if (isBlocked(Math.floor(a.ax), 11)) a.ax = 4.5; }
    if (kind === "move" && arg) {
      const c = Math.max(0, Math.min(COLS - 1, Math.floor(arg.x))), r = Math.max(0, Math.min(12, Math.floor(arg.y)));
      if (isBlocked(c, r)) return false;
      a.ax = c + 0.5; a.ay = r + 0.5;
    }
    if (kind === "attack") a.target = arg;
    return true;
  }
  function specialName(type) {
    const u = UNITS[type];
    if (!u) return "";
    if (u.bomb) return "Bombe";
    if (u.fixed) return "Tourner";
    if (u.heal) return "Soigner";
    return "";
  }

  // ----- Movement -----
  function stepToward(b, e, tx, ty, speed) {
    let wx = tx, wy = ty;
    if (!e.fly) {
      const c = Math.floor(e.x), r = Math.floor(e.y);
      const tc = Math.max(0, Math.min(COLS - 1, Math.floor(tx))), tr = Math.max(0, Math.min(ROWS - 1, Math.floor(ty)));
      if (c !== tc || r !== tr) {
        const f = field(tc, tr);
        let best = f[r * COLS + c], bc = c, br = r;
        for (const [dc, dr] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const nc = c + dc, nr = r + dr;
          if (nc < 0 || nr < 0 || nc >= COLS || nr >= ROWS) continue;
          const v = f[nr * COLS + nc];
          if (v < best) { best = v; bc = nc; br = nr; }
        }
        if (bc !== c || br !== r) {
          wx = bc + 0.5; wy = br + 0.5;
          // cut the corner once well inside the current cell's lane
          if (bc === c) wx = e.x + (c + 0.5 - e.x) * 0.5;
          if (br === r) wy = e.y + (r + 0.5 - e.y) * 0.5;
        }
      }
    }
    const dx = wx - e.x, dy = wy - e.y, d = Math.hypot(dx, dy);
    if (d < 0.02) return true;
    const s = Math.min(d, speed * DT);
    e.x += (dx / d) * s;
    e.y += (dy / d) * s;
    e.anim += DT * speed * 6;
    return false;
  }

  function separate(b) {
    const list = b.ents.filter((e) => e.hp > 0);
    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const c = list[j];
        if (a.fly !== c.fly) continue;
        const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
        if (d > 0.001 && d < 0.6) {
          const push = (0.6 - d) * 0.25;
          const nx = dx / d, ny = dy / d;
          const am = a.fixed || a.boss ? 0 : 1, cm = c.fixed || c.boss ? 0 : 1;
          if (am) nudge(a, -nx * push, -ny * push);
          if (cm) nudge(c, nx * push, ny * push);
        }
      }
    }
  }
  function nudge(e, dx, dy) {
    const nx = e.x + dx, ny = e.y + dy;
    if (e.fly || !isBlocked(Math.floor(nx), Math.floor(ny))) { e.x = Math.max(0.2, Math.min(COLS - 0.2, nx)); e.y = Math.max(0.2, Math.min(ROWS - 0.2, ny)); }
  }

  // ----- Combat -----
  function damage(b, att, def, base) {
    let mult = 1;
    const allyAtt = att.side === "ally" ? att.type : null;
    const allyDef = def.side === "ally" ? def.type : null;
    if (allyAtt && COUNTERS[allyAtt]) {
      if (COUNTERS[allyAtt].beats === def.type) mult *= COUNTER_BONUS;
      if (COUNTERS[allyAtt].loses === def.type) mult *= COUNTER_MALUS;
    }
    if (allyDef && COUNTERS[allyDef]) {
      if (COUNTERS[allyDef].loses === att.type) mult *= COUNTER_BONUS;
      if (COUNTERS[allyDef].beats === att.type) mult *= COUNTER_MALUS;
    }
    if (allyDef && def.cohesion) mult *= 0.85;
    if (allyDef && def.isolated) mult *= 1.08;
    const dmg = Math.max(1, Math.round(base * mult * (0.85 + rng(b) * 0.3)));
    def.hp -= dmg;
    def.hit = 0.18;
    b.fx.push({ kind: "num", x: def.x, y: def.y - 0.4, t: 0, life: 0.7, text: String(dmg), color: mult > 1.2 ? "#7CFC6A" : mult < 0.8 ? "#ff8070" : "#fff" });
    b.events.push({ kind: "hit", x: def.x, y: def.y, strong: mult > 1.2 });
    if (def.hp <= 0) kill(b, def, att);
    return dmg;
  }
  function kill(b, def) {
    def.hp = 0;
    b.fx.push({ kind: "puff", x: def.x, y: def.y, t: 0, life: 0.6 });
    if (def.side === "enemy") {
      b.kills++;
      b.budget += ENEMIES[def.type].loot;
      b.fx.push({ kind: "num", x: def.x, y: def.y - 0.8, t: 0, life: 1, text: "+" + ENEMIES[def.type].loot, color: "#C5A059" });
      b.events.push({ kind: "kill", x: def.x, y: def.y, boss: def.boss });
    } else {
      b.lost++;
      b.events.push({ kind: "fall", x: def.x, y: def.y });
    }
  }
  function shoot(b, att, def, base, kind) {
    const d = dist(att, def);
    if (d > 1.5) b.fx.push({ kind, x0: att.x, y0: att.y, x1: def.x, y1: def.y, t: 0, life: Math.min(0.5, 0.12 + d * 0.06) });
    else b.fx.push({ kind: "slash", x: def.x, y: def.y, t: 0, life: 0.2 });
    return damage(b, att, def, base);
  }

  function inCone(a, e) {
    const ang = Math.atan2(e.y - a.y, e.x - a.x);
    let diff = Math.abs(ang - a.facing);
    if (diff > Math.PI) diff = 2 * Math.PI - diff;
    return diff <= 1.05;
  }
  function canHit(b, a, e) {
    const u = UNITS[a.type];
    if (u.noAir && e.fly) return false;
    if (u.fixed && !inCone(a, e)) return false;
    return true;
  }
  function nearestEnemy(b, a, maxD) {
    let best = null, bd = maxD;
    for (const e of b.ents) {
      if (e.side !== "enemy" || e.hp <= 0 || !canHit(b, a, e)) continue;
      const d = dist(a, e);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  function updateAlly(b, a) {
    const u = UNITS[a.type];
    a.cd -= DT;
    // the healer looks after the wounded first
    if (u.heal) {
      let w = a.healTarget ? b.ents.find((o) => o.id === a.healTarget && o.hp > 0 && o.hp < o.maxHp) : null;
      if (!w) { a.healTarget = null; w = allies(b).filter((o) => o.hp <= o.maxHp - 10 && dist(o, a) <= 2.2).sort((p, q) => p.hp / p.maxHp - q.hp / q.maxHp)[0]; }
      if (w) {
        if (dist(w, a) > 1.6) { stepToward(b, a, w.x, w.y, u.speed); return; }
        if (a.cd <= 0) {
          const amount = u.heal + b.bonus.heal;
          w.hp = Math.min(w.maxHp, w.hp + amount);
          a.cd = 0.9;
          b.fx.push({ kind: "num", x: w.x, y: w.y - 0.4, t: 0, life: 0.7, text: "+" + amount, color: "#9fe8ff" });
          b.fx.push({ kind: "heal", x: w.x, y: w.y, t: 0, life: 0.5 });
          b.events.push({ kind: "heal", x: w.x, y: w.y });
          if (w.hp >= w.maxHp) a.healTarget = null;
        }
        return;
      }
    }
    const reach = rangeOf(b, a);
    let target = a.target ? b.ents.find((e) => e.id === a.target && e.hp > 0) : null;
    if (a.order === "attack" && !target) { a.order = "hold"; a.ax = a.x; a.ay = a.y; a.target = null; }
    if (!target) {
      const sight = u.fixed ? reach : a.order === "advance" ? 99 : a.order === "retreat" ? reach : reach + 1.6;
      target = nearestEnemy(b, a, sight);
    }
    if (target && dist(a, target) <= reach && canHit(b, a, target)) {
      if (a.cd <= 0) {
        a.cd = u.cd;
        if (a.type === "trifrondeur") {
          const extra = enemies(b).filter((e) => e !== target && dist(a, e) <= reach && canHit(b, a, e)).slice(0, 2);
          [target, ...extra].forEach((e) => shoot(b, a, e, a.atk, "stone"));
        } else if (u.splash) {
          const around = enemies(b).filter((e) => e !== target && dist(e, target) <= u.splash);
          shoot(b, a, target, a.atk, "fire");
          around.forEach((e) => damage(b, a, e, a.atk * 0.5));
        } else {
          shoot(b, a, target, a.atk, u.rmax > 1 ? (u.fixed ? "stone" : "bolt") : "slash");
        }
      }
      return;
    }
    if (u.fixed) return;
    if (target && (a.order === "attack" || a.order === "advance" || dist(target, { x: a.ax, y: a.ay }) < reach + 2.6)) {
      stepToward(b, a, target.x, target.y, u.speed);
      return;
    }
    if (a.order === "advance") {
      const ty = Math.max(1.5, a.y - 1);
      stepToward(b, a, a.x, ty, u.speed);
      if (a.y < 2) { a.order = "hold"; a.ax = a.x; a.ay = a.y; }
      return;
    }
    if (dist(a, { x: a.ax, y: a.ay }) > 0.15) stepToward(b, a, a.ax, a.ay, u.speed);
  }

  function updateEnemy(b, e) {
    const s = ENEMIES[e.type];
    e.cd -= DT;
    // at the gate
    const dGate = Math.hypot(e.x - GATE.x, e.y - (GATE.y - 0.5));
    if (e.boss && dGate <= 0.9) { b.phase = "duel"; b.reason = "Grandcor atteint la porte du Sanctuaire."; b.events.push({ kind: "duel" }); return; }
    const chase = e.boss || e.type === "belier" ? s.range + 0.05 : s.range + 1.8;
    let target = null, bd = chase;
    for (const a of b.ents) {
      if (a.side !== "ally" || a.hp <= 0) continue;
      const d = dist(a, e);
      if (d < bd) { bd = d; target = a; }
    }
    if (target && bd <= s.range + 0.25) {
      if (e.cd <= 0) {
        e.cd = s.cd;
        if (e.boss) {
          // the Commander's horn sweeps everyone next to him
          b.ents.filter((a) => a.side === "ally" && a.hp > 0 && dist(a, e) <= 1.5).forEach((a) => shoot(b, e, a, e.atk, "slash"));
          b.events.push({ kind: "horn", x: e.x, y: e.y });
        } else shoot(b, e, target, e.atk, e.type === "pillard" ? "axe" : "slash");
      }
      return;
    }
    if (dGate <= 1.35 && !e.boss) {
      if (e.cd <= 0) {
        e.cd = s.cd;
        const hit = Math.round(e.atk * 0.4 * (s.gateHit || 1));
        b.gateHp -= hit;
        b.fx.push({ kind: "num", x: GATE.x, y: GATE.y - 0.8, t: 0, life: 0.7, text: "-" + hit, color: "#ff8070" });
        b.events.push({ kind: "gate", x: GATE.x, y: GATE.y });
      }
      return;
    }
    if (target && !e.boss) { stepToward(b, e, target.x, target.y, s.speed); return; }
    stepToward(b, e, GATE.x, GATE.y - 0.5, s.speed);
  }

  // ----- Cohesion (adaptation): a banner bearer with three different corps around him -----
  function updateCohesion(b) {
    const list = allies(b);
    list.forEach((a) => { a.cohesion = false; a.isolated = !UNITS[a.type].fixed && !list.some((o) => o !== a && dist(o, a) <= 2.5); });
    list.filter((a) => UNITS[a.type].banner).forEach((bearer) => {
      const near = list.filter((o) => o !== bearer && dist(o, bearer) <= 1.8);
      if (new Set(near.map((o) => o.type)).size >= 3) { bearer.cohesion = true; near.forEach((o) => { o.cohesion = true; }); }
    });
  }

  // ----- Enemy spawn: the Consortium answers what it sees (counter triangle) -----
  function chooseType(b) {
    const types = b.skirmish ? ACTS[b.act].types : ACTS[b.act].types.filter((t) => t !== "vouivre" || b.battle >= 5 || b.act >= 2);
    const d = DIFFICULTY[b.difficulty] || DIFFICULTY.normal;
    if (rng(b) < d.counterPick) {
      const count = {};
      allies(b).forEach((a) => { if (ENEMY_ANSWER[a.type]) count[a.type] = (count[a.type] || 0) + 1; });
      const top = Object.entries(count).sort((p, q) => q[1] - p[1])[0];
      if (top && types.includes(ENEMY_ANSWER[top[0]])) return ENEMY_ANSWER[top[0]];
    }
    return types[Math.floor(rng(b) * types.length)];
  }
  function spawn(b) {
    while (b.queue.length && b.queue[0].t <= b.t) {
      const s = b.queue.shift();
      const type = s.type || chooseType(b);
      const e = makeEnemy(b, type, s.lane);
      b.ents.push(e);
      b.spawned++;
      if (e.boss) { b.commander = e.id; b.events.push({ kind: "commander" }); }
    }
  }

  // ----- One tick -----
  function step(b) {
    if (b.phase !== "battle") return;
    b.t += DT;
    b.tick++;
    if (b.events.length > 200) b.events.splice(0, b.events.length - 50);   // nobody is listening (simulator)
    spawn(b);
    if (b.tick % 15 === 0) updateCohesion(b);
    for (const e of b.ents) {
      if (e.hp <= 0) continue;
      if (e.hit > 0) e.hit -= DT;
      if (e.side === "ally") updateAlly(b, e); else updateEnemy(b, e);
      if (b.phase !== "battle") return;
    }
    separate(b);
    // bombs
    for (const bomb of b.bombs) {
      bomb.fuse -= DT;
      if (bomb.fuse <= 0) {
        b.fx.push({ kind: "boom", x: bomb.x, y: bomb.y, t: 0, life: 0.6 });
        b.events.push({ kind: "bomb", x: bomb.x, y: bomb.y });
        const power = 110 + b.bonus.bomb;
        const src = { side: "ally", type: "sapeur", x: bomb.x, y: bomb.y };
        b.ents.filter((e) => e.hp > 0 && Math.hypot(e.x - bomb.x, e.y - bomb.y) <= 1.6).forEach((e) => {
          damage(b, src, e, e.side === "enemy" ? power : power * 0.25);
        });
      }
    }
    b.bombs = b.bombs.filter((x) => x.fuse > 0);
    for (const f of b.fx) f.t += DT;
    b.fx = b.fx.filter((f) => f.t < f.life);
    if (b.tick % 30 === 0) b.ents = b.ents.filter((e) => e.hp > 0);
    // placement line rises with the front
    const front = allies(b).filter((a) => !UNITS[a.type].fixed).reduce((m, a) => Math.min(m, Math.floor(a.y)), PLACE_LINE_START);
    b.placeLine = Math.max(PLACE_LINE_TOP, Math.min(PLACE_LINE_START, front));
    judge(b);
  }

  function judge(b) {
    const cmd = b.ents.find((e) => e.id === b.commander);
    if (b.commander && (!cmd || cmd.hp <= 0)) return end(b, "won", "Grandcor est tombé : le Consortium se replie.");
    if (!b.queue.length && !enemies(b).length) return end(b, "won", "Plus un ennemi sur la pente.");
    if (b.gateHp <= 0) { b.gateHp = 0; return end(b, "lost", "La porte du Sanctuaire est enfoncée."); }
    if (b.t >= BATTLE_LIMIT) {
      // clear rule for a battle without issue: at nightfall the stronger side keeps the mountain
      const mine = allies(b).reduce((s, a) => s + a.hp, 0) + b.gateHp;
      const theirs = enemies(b).reduce((s, e) => s + e.hp, 0) + b.queue.length * 150;
      return mine >= theirs ? end(b, "won", "La nuit tombe : le Consortium, affaibli, lève le camp.")
        : end(b, "lost", "La nuit tombe : le Consortium tient la pente, le Sanctuaire doit traiter.");
    }
  }
  function end(b, phase, reason) {
    b.phase = phase;
    b.reason = reason;
    b.survivors = allies(b).length;
    b.events.push({ kind: phase });
  }
  // the duel at the Keep decides the battle
  function duelResult(b, win) {
    b.duelDone = true;
    if (win) end(b, "won", "Grandcor vaincu en duel au Donjon : la bataille est sauvée.");
    else end(b, "lost", "Le condottiere est tombé au Donjon : le Sanctuaire est pillé.");
  }

  // ----- Player AIs (simulator, demo, automated checks) -----
  const ANSWER = { molosse: "assaillant", pillard: "bouclier", vouivre: "arbaletrier", belier: "fantassin", commandeur: "fantassin" };
  function freeCell(b, type, col, rows) {
    for (const r of rows) {
      for (const dc of [0, 1, -1, 2, -2]) {
        const c = col + dc;
        if (!canPlace(b, type, c, r)) return { c, r };
      }
    }
    return null;
  }
  function playerAI(b, style, single) {
    if (b.phase !== "battle") return;
    b.aiClock += DT;
    if (b.aiClock < 0.5) return;
    b.aiClock = 0;
    const st = b.aiState;
    st.n = st.n || 0;
    const lanes = [1, 4, 7];
    const front = [b.placeLine, b.placeLine + 1, b.placeLine + 2];
    if (style === "naive") {
      const type = single || "fantassin";
      const lane = lanes[st.n % 3];
      const cell = freeCell(b, type, lane, front);
      if (cell && !place(b, type, cell.c, cell.r)) st.n++;
      return;
    }
    // when Grandcor comes down past the ramparts, the thinking players send everyone at him
    const cmd = b.commander ? b.ents.find((e) => e.id === b.commander && e.hp > 0) : null;
    if (cmd && style !== "naive" && cmd.y > 7 && !st.charged) {
      st.charged = true;
      allies(b).filter((a) => !UNITS[a.type].fixed && !UNITS[a.type].heal).forEach((a) => order(b, a.id, "attack", cmd.id));
    }
    if (style === "equilibre") { balanced(b, st, lanes, front); return; }
    // optimal: answer each threat in its lane, keep a healer and a banner, bomb the crowds
    st.answered = st.answered || {};
    if (!st.opened) {
      // a first line in each passage before the first wave
      st.opened = true;
      lanes.forEach((l) => { const c = freeCell(b, "fantassin", l, front); if (c) place(b, "fantassin", c.c, c.r); });
      return;
    }
    const foes = enemies(b);
    const mine = allies(b);
    for (const s of mine.filter((a) => a.type === "sapeur")) {
      if (foes.filter((e) => dist(e, s) <= 1.6).length >= 2) order(b, s.id, "special");
    }
    const threat = foes.filter((e) => !st.answered[e.id] && e.y > 5).sort((p, q) => q.y - p.y)[0];
    if (threat) {
      const type = ANSWER[threat.type];
      const lane = Math.round(Math.max(0, Math.min(8, threat.x - 0.5)));
      // stand in front of the threat, on its way down to the gate
      const row = Math.max(b.placeLine, Math.min(11, Math.floor(threat.y) + 2));
      const cell = freeCell(b, type, threat.y > 8 ? 4 : lane, [row, row + 1, row - 1, 11, 10].filter((r) => r >= b.placeLine && r <= 12));
      if (cell && !place(b, type, cell.c, cell.r)) { st.answered[threat.id] = true; return; }
    }
    if (!mine.some((a) => a.type === "sapeur") && b.budget > 1300) {
      const cell = freeCell(b, "sapeur", 4, [10, 11]);
      if (cell) { place(b, "sapeur", cell.c, cell.r); return; }
    }
    balanced(b, st, lanes, front);
  }
  function balanced(b, st, lanes, front) {
    const cycle = ["fantassin", "bouclier", "assaillant", "arbaletrier", "hospitalier", "frondeur", "assaillant", "bouclier", "arbaletrier", "catapulte"];
    const type = cycle[st.n % cycle.length];
    const lane = lanes[st.n % 3];
    const rows = UNITS[type].fixed ? [11, 10, 12] : front;
    const cell = freeCell(b, type, lane, rows);
    if (!cell || !place(b, type, cell.c, cell.r)) st.n++;
  }

  // Plain copy for saving or for the checks
  function snapshot(b) { return JSON.parse(JSON.stringify(b)); }

  return { DT, create, step, place, canPlace, remove, order, specialName, playerAI, duelResult, snapshot, rangeOf, allies, enemies, dist };
})();

if (typeof module !== "undefined") module.exports = { Moteur };
