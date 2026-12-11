"use strict";

/*
 * Screens of Castrum Aquilae: title, story, preparation, arsenal, skirmish, battle panel, duel at the Keep,
 * result and ending. The battle itself is drawn by rendu.js and simulated by moteur.js.
 */
const G = {
  screen: "titre", mode: "campagne", battle: null, duel: null, speed: 1, paused: false, frozen: false,
  armed: null, selected: null, donation: 0, skirmishAct: 0, lastTap: { id: 0, t: 0 }, result: null, duelBusy: false
};
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
const fmt = (n) => Math.round(n).toLocaleString("fr-FR");
const difficulty = () => (window.Salle ? window.Salle.difficulty() : "normal");

// ----- screens -----
const THEME_OF = { titre: "arx", recit: "arx", fin: "arx", arsenal: "arx", prep: "marche", escarmouche: "marche", resultat: "marche", bataille: "assaut", duel: "assaut" };
function show(name) {
  G.screen = name;
  $$(".screen").forEach((s) => s.classList.toggle("on", s.dataset.screen === name));
  document.body.classList.toggle("on-title", name === "titre");
  document.body.classList.toggle("in-battle", name === "bataille");
  document.body.classList.toggle("in-duel", name === "duel");
  Audio8.play(THEME_OF[name] || null);
  hideTip();
  if (name === "bataille") { requestAnimationFrame(() => Rendu.resize()); }
  // focus for keyboard and pad
  requestAnimationFrame(() => {
    const scr = $("#s-" + name);
    const first = scr && (name === "duel" ? scr.querySelector("#duel-grid button.reach") : scr.querySelector("button.primary") || scr.querySelector(".btn-col button, .btn-row button"));
    if (first && name !== "bataille") first.focus({ preventScroll: true });
  });
}

// ----- title -----
function renderTitle() {
  $("#title-hero").src = Sprites.url("hero", 6);
  $("#motto").textContent = MOTTO;
  $("#motto-fr").textContent = MOTTO_FR;
  const s = saveData;
  $("#btn-campaign").textContent = s.done ? "Campagne achevée : rejouer" : s.next > 0 ? "Continuer la campagne" : "Nouvelle campagne";
  $("#title-progress").textContent = s.done ? "Le reliquaire est sauvé. Trésor : " + fmt(s.tresor) + " écus."
    : s.next > 0 ? ACTS[Math.floor(s.next / 4)].name + ", bataille " + (s.next + 1) + " sur 12. Trésor : " + fmt(s.tresor) + " écus." : "";
  $("#version").textContent = "Castrum Aquilae v" + VERSION_JEU;
}
function renderIntro() {
  $("#intro-text").innerHTML = INTRO.map((p) => "<p>" + p + "</p>").join("");
  const pics = ["hero", "hospitalier", "sapeur", "abbe"];
  $("#companions").innerHTML = [HERO].concat(COMPANIONS).map((c, i) =>
    '<div><img alt="" src="' + Sprites.url(pics[i], 3) + '"><b>' + c.name + "</b>" + (c.trait ? " (" + c.trait + ")" : ", " + c.title) + "<br>" + c.text + "</div>").join("");
}

// ----- preparation of a campaign battle -----
function fee() { return 300 + 100 * Math.floor(saveData.next / 4); }
function renderPrep() {
  const i = saveData.next;
  const act = Math.floor(i / 4);
  $("#prep-act").textContent = ACTS[act].name + " : " + ACTS[act].title + ", bataille " + (i + 1) + " sur 12";
  $("#prep-title").textContent = BATTLES[i].name;
  $("#prep-dispatch").textContent = BATTLES[i].dispatch;
  const abbot = ABBOT.find((a) => a.before === i);
  $("#prep-abbot").hidden = !abbot;
  if (abbot) { $("#abbot-text").textContent = abbot.text; $("#abbot-img").src = Sprites.url("abbe", 3); }
  const f = fee();
  const avail = Math.max(0, saveData.tresor - f);
  $("#prep-tresor").textContent = fmt(saveData.tresor) + " écus";
  $("#prep-fee").textContent = saveData.tresor >= f ? fmt(f) + " écus" : "avancée par le conseil de l'Arx";
  if (G.donation > avail) G.donation = 0;
  $("#donations").innerHTML = DONATIONS.map((d) => '<button type="button" data-don="' + d + '" aria-pressed="' + (d === G.donation) + '"' + (d > avail ? " disabled" : "") + ">" + (d ? fmt(d) : "Aucun") + "</button>").join("");
  $("#repair-row").hidden = act < 1;
  $("#repair").disabled = avail - G.donation < 400;
  if ($("#repair").disabled) $("#repair").checked = false;
  const b = Moteur.create({ battle: i, difficulty: difficulty(), donation: G.donation, items: saveData.items, techs: saveData.techs });
  $("#prep-budget").textContent = "Budget de la bataille : " + fmt(b.budget) + " écus (fonds des corporations, dons, objets). Chaque ennemi abattu rapporte son butin.";
}
function renderArsenal() {
  $("#arsenal-tresor").textContent = fmt(saveData.tresor) + " écus";
  const act = Math.floor(saveData.next / 4);
  $("#arsenal-list").innerHTML = UNIT_ORDER.map((k) => {
    const u = UNITS[k];
    const tech = u.tech ? TECHS[u.tech] : null;
    const owned = !tech || saveData.techs[u.tech];
    let btn = "";
    if (tech && !owned) {
      btn = act < tech.act ? "<button type=\"button\" disabled>" + ACTS[tech.act].name + "</button>"
        : '<button type="button" data-tech="' + u.tech + '"' + (saveData.tresor < tech.cost ? " disabled" : "") + ">Débloquer : " + fmt(tech.cost) + " écus</button>";
    }
    return '<div class="unit' + (owned ? "" : " locked") + '"><img alt="" src="' + Sprites.url(k, 3) + '"><b>' + u.name + "</b> (" + fmt(u.cost) + " écus)<br>" + u.role +
      "<br>PV " + u.hp + ", attaque " + u.atk + ", portée " + (u.rmax > 1 ? u.rmin + " à " + u.rmax : "1") + (tech && !owned ? "<br><i>" + tech.name + "</i>" + btn : "") + "</div>";
  }).join("") + Object.keys(ENEMIES).map((k) => {
    const e = ENEMIES[k];
    return '<div class="unit"><img alt="" src="' + Sprites.url(k, 3) + '"><b>' + e.name + "</b> (ennemi)<br>" + e.role + "</div>";
  }).join("");
}

// ----- battle -----
function buildCards() {
  const b = G.battle;
  $("#cards").innerHTML = UNIT_ORDER.map((k, i) => {
    const u = UNITS[k];
    const locked = u.tech && !b.techs[u.tech];
    const key = i < 9 ? String(i + 1) : i === 9 ? "0" : "";
    return '<button type="button" class="card' + (locked ? " locked" : "") + '" data-type="' + k + '" aria-label="' + u.name + ", " + u.cost + ' écus">' +
      '<img alt="" src="' + Sprites.url(k, 2) + '"><span><b>' + u.name + "</b><i>" + u.cost + "</i></span>" + (key ? "<kbd>" + key + "</kbd>" : "") + "</button>";
  }).join("");
}
function startBattle(opts) {
  const o = Object.assign({ battle: saveData.next, mode: "campagne", donation: 0, act: 0 }, opts);
  G.mode = o.mode;
  const techs = o.mode === "escarmouche" ? { trifrondeur: true, catafeu: true } : saveData.techs;
  G.battle = Moteur.create({
    battle: o.mode === "escarmouche" ? o.act * 4 + 2 : o.battle, difficulty: difficulty(), donation: o.donation,
    items: o.mode === "escarmouche" ? [] : saveData.items, techs, seed: (Date.now() & 0xffffff) + 1, skirmish: o.mode === "escarmouche"
  });
  if (o.repair) { G.battle.gateMax += 150; G.battle.gateHp += 150; }
  G.duel = null; G.armed = null; G.selected = null; G.speed = 1; G.frozen = false; G.result = null;
  Rendu.view.armed = null; Rendu.view.selected = null; Rendu.view.cursor = { c: 4, r: 10, show: false };
  buildCards();
  show("bataille");
  $("#hud-hero").src = Sprites.url("hero", 2);
  $("#btn-speed").textContent = "x1";
  banner(o.mode === "escarmouche" ? "Escarmouche : " + ACTS[o.act].title : BATTLES[o.battle].name, 2600);
  setInfo(null);
  panelCache = {};
  setTimeout(() => {
    if (G.screen !== "bataille" || !window.Salle) return;
    window.Salle.firstGuide("bataille", guideSteps("bataille"));
  }, 450);
}

let bannerTimer = 0;
function banner(text, ms) {
  const el = $("#banner");
  el.textContent = text;
  el.hidden = false;
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { el.hidden = true; }, ms || 2000);
}

let panelCache = {};
function updatePanel() {
  const b = G.battle;
  if (!b) return;
  const set = (k, v, fn) => { if (panelCache[k] !== v) { panelCache[k] = v; fn(v); } };
  set("budget", b.budget, (v) => { $("#hud-budget").textContent = fmt(v); });
  const n = Moteur.allies(b).length;
  set("units", n, (v) => { $("#hud-units").textContent = v + "/" + MAX_UNITS; });
  const sec = Math.floor(b.t);
  set("time", sec, (v) => { $("#hud-time").textContent = Math.floor(v / 60) + ":" + String(v % 60).padStart(2, "0"); });
  set("gate", Math.round((b.gateHp / b.gateMax) * 100), (v) => { $("#hud-gate").style.width = v + "%"; });
  const cmd = b.commander ? b.ents.find((e) => e.id === b.commander) : null;
  set("bossOn", !!cmd, (v) => { $("#hud-boss-wrap").hidden = !v; });
  if (cmd) set("boss", Math.round((Math.max(0, cmd.hp) / cmd.maxHp) * 100), (v) => { $("#hud-boss").style.width = v + "%"; });
  // cards: affordable or not
  const key = b.budget + ":" + n + ":" + G.armed;
  set("cards", key, () => {
    $$(".card").forEach((c) => {
      const u = UNITS[c.dataset.type];
      c.classList.toggle("poor", b.budget < u.cost || n >= MAX_UNITS);
      c.classList.toggle("armed", G.armed === c.dataset.type);
    });
  });
  const sel = G.selected ? b.ents.find((e) => e.id === G.selected && e.hp > 0) : null;
  if (G.selected && !sel) selectUnit(null);
  set("orders", (sel ? sel.type + sel.order : "none"), () => {
    const fixed = sel && UNITS[sel.type].fixed;
    ["advance", "hold", "retreat"].forEach((k) => {
      const btn = $('#orders [data-order="' + k + '"]');
      btn.disabled = !sel || fixed;
      btn.classList.toggle("on", !!sel && sel.order === k);
    });
    const sp = sel ? Moteur.specialName(sel.type) : "";
    $("#btn-special").textContent = sp || "Spécial";
    $("#btn-special").disabled = !sp;
    $('#orders [data-order="remove"]').disabled = !sel;
  });
}

function unitInfo(type, enemy) {
  if (enemy) {
    const e = ENEMIES[type];
    const answer = Object.keys(COUNTERS).find((k) => COUNTERS[k].beats === type);
    const fear = Object.keys(COUNTERS).find((k) => COUNTERS[k].loses === type);
    return "<b>" + e.name + "</b> : " + e.role + (answer ? '<br><span class="good">Contré par : ' + UNITS[answer].name + "</span>" : "") + (fear ? '<br><span class="bad">Bat : ' + UNITS[fear].name + "</span>" : "");
  }
  const u = UNITS[type];
  const ct = COUNTERS[type];
  return "<b>" + u.name + "</b> (" + u.cost + " écus) : " + u.role + "<br>PV " + u.hp + ", attaque " + u.atk + ", portée " + (u.rmax > 1 ? u.rmin + " à " + u.rmax : "1") +
    (ct ? '<br><span class="good">Bat : ' + ENEMIES[ct.beats].name + '</span>, <span class="bad">perd contre : ' + ENEMIES[ct.loses].name + "</span>" : u.fixed || u.heal || u.bomb || u.banner ? "" : "<br>Neutre face à tous");
}
function setInfo(html) {
  $("#info").innerHTML = html || (G.armed ? unitInfo(G.armed) : "Choisissez un corps, puis une case sous la ligne dorée. Touchez une unité pour lui donner un ordre.");
}
function showTip(html, x, y) {
  const tip = $("#tip");
  tip.innerHTML = html;
  tip.hidden = false;
  const wrap = $("#board-wrap").getBoundingClientRect();
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = Math.max(4, Math.min(wrap.width - w - 4, x + 14)) + "px";
  tip.style.top = Math.max(4, Math.min(wrap.height - h - 4, y + 14)) + "px";
}
function hideTip() { const t = $("#tip"); if (t) t.hidden = true; }

function armType(type) {
  const b = G.battle;
  if (!b || !UNITS[type]) return;
  const u = UNITS[type];
  if (u.tech && !b.techs[u.tech]) { Audio8.sfx("error"); setInfo("<b>" + u.name + "</b> : à débloquer à l'Arsenal (" + TECHS[u.tech].name + ")."); return; }
  G.armed = G.armed === type ? null : type;
  Rendu.view.armed = G.armed;
  if (G.armed) { selectUnit(null, true); Rendu.view.cursor.show = true; }
  Audio8.sfx("select");
  setInfo();
  panelCache.cards = null;
}
function cycleType(step) {
  const list = UNIT_ORDER.filter((k) => !UNITS[k].tech || G.battle.techs[UNITS[k].tech]);
  const i = list.indexOf(G.armed);
  armType(list[(i + step + list.length) % list.length] === G.armed ? null : list[(i + step + list.length) % list.length]);
}
function selectUnit(id, keepArmed) {
  G.selected = id;
  Rendu.view.selected = id;
  const b = G.battle;
  const e = id && b ? b.ents.find((x) => x.id === id) : null;
  Rendu.view.selectedType = e ? e.type : null;
  if (e && !keepArmed) { G.armed = null; Rendu.view.armed = null; }
  if (e) {
    const orders = { hold: "tenir", advance: "avancer", retreat: "repli", move: "se déplacer", attack: "attaquer" };
    setInfo(unitInfo(e.type) + "<br>Ordre : " + (UNITS[e.type].fixed ? "engin fixe" : orders[e.order]) + (e.cohesion ? ", en cohésion (+15 % de défense)" : ""));
  } else if (!keepArmed) setInfo();
  panelCache.orders = null;
}

// what a tap, a click, Enter or the pad's A does on a cell of the board
function entityAt(x, y) {
  const b = G.battle;
  let best = null, bd = 0.62;
  for (const e of b.ents) {
    if (e.hp <= 0) continue;
    const ey = e.fly ? e.y - 0.5 : e.y;
    const d = Math.hypot(e.x - x, ey - y);
    if (d < bd || (best && best.side === "enemy" && e.side === "ally" && d < 0.62)) { bd = d; best = e; }
  }
  return best;
}
function actAt(c, r, x, y) {
  const b = G.battle;
  if (!b || b.phase !== "battle") return;
  const who = entityAt(x, y);
  if (G.armed) {
    if (who && who.side === "ally") { selectUnit(who.id); Audio8.sfx("select"); return; }
    const why = Moteur.place(b, G.armed, c, r);
    if (why) { Audio8.sfx("error"); setInfo('<span class="bad">' + why + "</span><br>" + unitInfo(G.armed)); }
    else if (!(window.Salle && window.Salle.stat("pose_1"))) window.Salle && window.Salle.set("pose_1", 1);
    return;
  }
  if (who && who.side === "ally") {
    const now = performance.now();
    if (G.lastTap.id === who.id && now - G.lastTap.t < 380) { removeUnit(who.id); G.lastTap = { id: 0, t: 0 }; return; }
    G.lastTap = { id: who.id, t: now };
    selectUnit(G.selected === who.id ? null : who.id);
    Audio8.sfx("select");
    return;
  }
  const sel = G.selected ? b.ents.find((e) => e.id === G.selected && e.hp > 0) : null;
  if (sel && !UNITS[sel.type].fixed) {
    if (who && who.side === "enemy") { Moteur.order(b, sel.id, "attack", who.id); setInfo("<b>" + UNITS[sel.type].name + "</b> attaque : " + ENEMIES[who.type].name + "."); }
    else if (Moteur.order(b, sel.id, "move", { x: c + 0.5, y: r + 0.5 })) setInfo("<b>" + UNITS[sel.type].name + "</b> se déplace.");
    Audio8.sfx("select");
    panelCache.orders = null;
    return;
  }
  if (who && who.side === "enemy") setInfo(unitInfo(who.type, true));
}
function removeUnit(id) {
  if (!G.battle) return;
  if (Moteur.remove(G.battle, id)) { if (G.selected === id) selectUnit(null); setInfo("Unité renvoyée : la moitié de sa solde revient au fonds."); }
}
function doOrder(kind) {
  const b = G.battle;
  if (!b) return;
  if (kind === "speed") { G.speed = G.speed === 1 ? 2 : 1; $("#btn-speed").textContent = "x" + G.speed; return; }
  if (!G.selected) { setInfo("Choisissez d'abord une unité sur le plateau."); Audio8.sfx("error"); return; }
  if (kind === "remove") { removeUnit(G.selected); return; }
  if (Moteur.order(b, G.selected, kind)) Audio8.sfx("select"); else Audio8.sfx("error");
  selectUnit(G.selected, true);
}
function cycleOrder() {
  const b = G.battle;
  const sel = G.selected ? b.ents.find((e) => e.id === G.selected && e.hp > 0) : null;
  if (!sel) { doOrder("advance"); return; }
  if (UNITS[sel.type].fixed) { doOrder("special"); return; }
  const list = ["hold", "advance", "retreat"];
  doOrder(list[(list.indexOf(sel.order) + 1) % 3]);
}

// ----- end of battle, duel, results -----
function onBattleOver() {
  const b = G.battle;
  if (b.phase === "duel" && !G.duel) {
    banner("Grandcor est à la porte ! Duel au Donjon.", 1800);
    G.frozen = true;
    setTimeout(() => startDuel(), 1400);
    return;
  }
  if (b.phase !== "won" && b.phase !== "lost") return;
  if (G.result) return;
  G.result = b.phase;
  const won = b.phase === "won";
  Audio8.jingle(won ? "victoire" : "defaite");
  if (won) Audio8.sfx("eagle");
  const S = window.Salle;
  S.add("ennemis", b.kills);
  const lines = ["Ennemis abattus : " + b.kills + ", mercenaires tombés : " + b.lost + "."];
  const buttons = [];
  if (G.mode === "escarmouche") {
    if (won) S.add("escarmouches");
    buttons.push(["Rejouer", "skirmish-go", G.skirmishAct], ["Titre", "to-title"]);
  } else if (won) {
    const survivors = b.survivors || 0;
    const prime = survivors * SURVIVOR_BONUS;
    const tithe = 900 + 100 * b.act;
    saveData.tresor += prime + tithe;
    lines.push("Prime des survivants : " + survivors + " x " + SURVIVOR_BONUS + " = " + fmt(prime) + " écus.");
    lines.push("Dîme des corporations : " + fmt(tithe) + " écus. Trésor : " + fmt(saveData.tresor) + " écus.");
    const item = ITEMS[b.battle];
    if (item && !saveData.items.includes(item.id)) {
      saveData.items.push(item.id);
      lines.push('<span class="item">Objet trouvé sur le champ de bataille : ' + item.name + "</span> (" + item.text + ")");
    }
    saveData.wins++;
    S.add("victoires");
    S.best("acte_max", b.act + 1);
    S.best("tresor_max", saveData.tresor);
    saveData.bestAct = Math.max(saveData.bestAct, b.act + 1);
    saveData.next = b.battle + 1;
    saveData.repaired = false;
    if (saveData.next >= 12) { saveData.done = true; saveData.next = 0; S.add("campagnes"); }
    persistSave();
    buttons.push(saveData.done && b.battle === 11 ? ["Voir la fin", "ending"] : ["Continuer", "prep"]);
  } else {
    persistSave();
    lines.push("Le trésor engagé est perdu, mais la campagne continue : la bataille peut être reprise.");
    buttons.push(["Reprendre la bataille", "prep"], ["Titre", "to-title"]);
  }
  setTimeout(() => {
    $("#res-title").textContent = won ? "Victoire !" : "Défaite";
    $("#res-reason").textContent = b.reason;
    $("#res-lines").innerHTML = lines.map((l) => "<p>" + l + "</p>").join("");
    $("#res-buttons").innerHTML = buttons.map(([label, action, act]) => '<button type="button" class="' + (action === "prep" || action === "ending" ? "primary" : "") + '" data-action="' + action + '"' + (act !== undefined ? ' data-act="' + act + '"' : "") + ">" + label + "</button>").join("");
    show("resultat");
  }, 1500);
}

function startDuel() {
  const b = G.battle;
  const cmd = b.ents.find((e) => e.id === b.commander);
  G.duel = Duel.create({ difficulty: difficulty(), act: b.act, bossFraction: cmd ? cmd.hp / cmd.maxHp : 1, seed: (Date.now() & 0xffff) + 3 });
  renderDuel();
  show("duel");
  setTimeout(() => { if (G.screen === "duel" && window.Salle) window.Salle.firstGuide("duel", guideSteps("duel")); }, 400);
}
function renderDuel() {
  const s = G.duel;
  if (!s) return;
  const u = Duel.current(s);
  const reach = s.turn === "player" && s.stage === "move" ? Duel.reachable(s, u) : [];
  const grid = $("#duel-grid");
  const focusedIdx = Array.from(grid.children).indexOf(document.activeElement);
  let html = "";
  for (let y = 0; y < Duel.SIZE; y++) for (let x = 0; x < Duel.SIZE; x++) {
    const who = s.units.find((v) => v.hp > 0 && v.x === x && v.y === y);
    const boss = s.boss.x === x && s.boss.y === y;
    const cls = [];
    if (reach.some((c) => c.x === x && c.y === y)) cls.push("reach");
    if (boss && Duel.canStrike(s)) cls.push("target");
    if (who === u && s.turn === "player") cls.push("active");
    let inner = "", label = "Case " + (x + 1) + ", " + (y + 1);
    if (who) {
      inner = '<img alt="" src="' + Sprites.url(who.id === "hero" ? "hero" : "garde", 4) + '"><span class="hp"><em style="width:' + Math.round((who.hp / who.maxHp) * 100) + '%"></em></span>';
      label += " : " + who.name + ", " + who.hp + " PV";
    } else if (boss) {
      inner = '<img alt="" src="' + Sprites.url("commandeur", 4) + '" style="transform:scaleX(-1)"><span class="hp boss"><em style="width:' + Math.round((s.boss.hp / s.boss.maxHp) * 100) + '%"></em></span>';
      label += " : Grandcor, " + s.boss.hp + " PV";
    }
    html += '<button type="button" data-x="' + x + '" data-y="' + y + '" class="' + cls.join(" ") + '" aria-label="' + label + '">' + inner + "</button>";
  }
  grid.innerHTML = html;
  if (focusedIdx >= 0 && grid.children[focusedIdx]) grid.children[focusedIdx].focus({ preventScroll: true });
  $("#duel-units").innerHTML = s.units.map((v) => '<div class="' + (v === u && s.turn === "player" ? "cur" : "") + '"><span>' + v.name + (v.guard ? " (garde)" : "") + "</span><span>" + v.hp + " / " + v.maxHp + " PV</span></div>").join("") +
    '<div><span>Commandeur Grandcor</span><span>' + s.boss.hp + " / " + s.boss.maxHp + " PV</span></div>";
  const acting = s.turn === "player" && s.stage === "act" && !s.result;
  $('[data-duel="strike"]').disabled = !acting || !Duel.canStrike(s);
  $('[data-duel="guard"]').disabled = !acting;
  $("#duel-special").disabled = !acting || !Duel.canStrike(s) || !u.special;
  $("#duel-help").textContent = s.result ? (s.result === "win" ? "Grandcor est vaincu !" : "Le condottiere est tombé.")
    : s.turn === "boss" ? "Tour de Grandcor..." : s.stage === "move" ? u.name + " : choisissez une case dorée (ou sa propre case pour rester)." : u.name + " : frapper, se mettre en garde" + (u.special ? ", ou la Taille de l'Aigle (une fois)" : "") + ".";
  $("#duel-log").innerHTML = s.log.slice(-6).map((l) => "<li>" + l + "</li>").join("");
}
function duelCell(x, y) {
  const s = G.duel;
  if (!s || s.result || s.turn !== "player" || G.duelBusy) return;
  if (s.stage === "move") { if (Duel.moveTo(s, x, y)) { Audio8.sfx("select"); afterDuelMove(); } else Audio8.sfx("error"); renderDuel(); return; }
  if (s.boss.x === x && s.boss.y === y && Duel.canStrike(s)) duelAct("strike");
}
// after moving: if nothing can be done but guard, keep the choice to the player (buttons)
function afterDuelMove() {
  const s = G.duel;
  renderDuel();
  const target = Duel.canStrike(s) ? $("#duel-grid .target") : $('[data-duel="guard"]');
  if (target) target.focus({ preventScroll: true });
}
function duelAct(kind) {
  const s = G.duel;
  if (!s || G.duelBusy) return;
  if (!Duel.act(s, kind)) { Audio8.sfx("error"); return; }
  Audio8.sfx(kind === "guard" ? "select" : kind === "special" ? "strong" : "hit");
  renderDuel();
  if (s.result) return finishDuel();
  if (s.turn === "boss") {
    G.duelBusy = true;
    setTimeout(() => {
      if (!G.duel) return;
      Duel.bossTurn(s);
      Audio8.sfx("horn");
      G.duelBusy = false;
      renderDuel();
      const first = $("#duel-grid .reach");
      if (first) first.focus({ preventScroll: true });
      if (s.result) finishDuel();
    }, G.frozen === "test" ? 0 : 750);
  } else {
    const first = $("#duel-grid .reach");
    if (first) first.focus({ preventScroll: true });
  }
}
function finishDuel() {
  const s = G.duel;
  const win = s.result === "win";
  if (win) window.Salle.add("duels_gagnes");
  setTimeout(() => {
    Moteur.duelResult(G.battle, win);
    G.frozen = false;
    show("bataille");
    onBattleOver();
  }, 1200);
}

function renderEnding() {
  $("#end-text").innerHTML = ENDING.map((p) => "<p>" + p + "</p>").join("");
  $("#end-motto").textContent = MOTTO + " : " + MOTTO_FR.toLowerCase();
  $("#end-stats").textContent = "Batailles gagnées : " + saveData.wins + ". Trésor : " + fmt(saveData.tresor) + " écus. Objets : " + saveData.items.length + " sur 12.";
}

// ----- guide bubbles (socle.js) -----
function boardRect(rowFrom, rowTo) {
  const c = $("#board").getBoundingClientRect();
  const a = Rendu.proj(0, rowFrom), z = Rendu.proj(COLS, rowTo);
  return { x: c.x + a.x, y: c.y + a.y, w: z.x - a.x, h: z.y - a.y };
}
function guideSteps(where) {
  const pad = Entrees.hasPad();
  const touch = Entrees.isTouch() && !pad;
  const key = (k, p, t) => (pad ? p : touch ? t : k);
  where = where || G.screen;
  if (where === "bataille") {
    return [
      { title: "Engager des mercenaires", text: key("Choisissez un corps avec 1 à 9 (ou A et E pour parcourir), ou d'un clic sur sa carte.", "Gâchettes LB et RB, ou Y, pour choisir un corps.", "Touchez la carte d'un corps.") + " Le coût est retiré du fonds de la bataille.", at: "#cards" },
      { title: "La ligne de placement", text: key("Flèches ou ZQSD pour la case, puis Entrée.", "Croix pour la case, puis A.", "Glissez le doigt sur le plateau, relâchez pour poser.") + " On pose sous la ligne dorée ; elle remonte quand vos troupes avancent.", at: () => boardRect(G.battle ? G.battle.placeLine : 9, 13) },
      { title: "Donner des ordres", text: "Choisissez une unité sur le plateau, puis Avancer, Tenir, Repli, ou une case, ou un ennemi à attaquer. " + key("R la renvoie.", "B la renvoie.", "Un double toucher la renvoie.") + " Les engins fixes se tournent avec Spécial.", at: "#orders" },
      { title: "Le triangle et le trésor", text: "Assaillant bat Molosse, Bouclier bat Pillard, Arbalétrier bat Vouivre. Chaque ennemi abattu rapporte son butin. Si Grandcor atteint la porte : duel au Donjon.", at: "#hud" }
    ];
  }
  if (where === "duel") {
    return [
      { title: "Duel au Donjon", text: "Grandcor a atteint la porte. Chacun à son tour, le condottiere et ses deux gardes se déplacent (cases dorées) puis agissent.", at: "#duel-grid" },
      { title: "Frapper ou tenir", text: "À côté de Grandcor, frappez. Sinon, la Garde réduit les coups. Toutes les trois rondes, sa corne frappe les huit cases autour de lui.", at: "#duel-actions" },
      { title: "La Taille de l'Aigle", text: "Une fois par duel, le condottiere porte un coup plus que double. Si le condottiere tombe, le Sanctuaire est pillé.", at: "#duel-special" }
    ];
  }
  if (where === "prep") {
    return [
      { title: "La dépêche", text: "Chaque bataille s'ouvre par une dépêche : elle dit quel ennemi attendre.", at: "#prep-dispatch" },
      { title: "Les dons", text: "Votre trésor paie la solde minimale, puis vos dons gonflent le budget de la bataille, comme les dons au fort dans l'original.", at: "#donations" },
      { title: "L'Arsenal", text: "Débloquez le Trifrondeur (acte II) et la Catapulte à feu (acte III), et revoyez les forces de chaque corps.", at: '[data-action="arsenal"]' }
    ];
  }
  return [
    { title: "Tenir le mont", text: "Campagne en 12 batailles, trois actes. Engagez des mercenaires, placez-les, et empêchez le Commandeur Grandcor d'atteindre le Sanctuaire.", at: "#btn-campaign" },
    { title: "Escarmouche", text: "Une bataille libre contre l'IA, sans toucher à la campagne.", at: '[data-action="skirmish"]' },
    { title: "Pause et réglages", text: key("Échap ou P", "Start", "Le bouton en haut à gauche") + " ouvre le menu : volumes, difficulté (fonds de départ, vigueur et nombre des ennemis, ruse de Grandcor), records, code de sauvegarde." }
  ];
}
