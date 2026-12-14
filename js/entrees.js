"use strict";

/*
 * Inputs: keyboard (physical keys through e.code, so ZQSD on AZERTY and WASD on QWERTY are the same keys),
 * gamepad (every real pad merged, Steam Deck virtual pads set aside), mouse and touch on the board.
 * Menus are walked with the arrows or the pad's cross (spatial focus), Enter or A validates.
 */
const Entrees = (function () {
  let touchSeen = false;
  let padPrev = [];
  let padRepeat = { dir: "", t: 0 };
  let drag = null;

  const isTouch = () => touchSeen || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
  // Every real pad merged into one (a button pressed on any pad counts, the stick pushed furthest wins), so that two
  // people with two pads can both walk the menus. Steam Deck virtual pads stay set aside while a real one is plugged.
  function realPad() {
    if (!navigator.getGamepads) return null;
    const pads = Array.from(navigator.getGamepads()).filter((p) => p && p.connected);
    const physical = pads.filter((p) => !/virtual|steam virtual/i.test(p.id || ""));
    const used = physical.length ? physical : pads;
    if (!used.length) return null;
    const buttons = [];
    const axes = [0, 0];
    used.forEach((pad) => {
      pad.buttons.forEach((b, i) => { buttons[i] = { pressed: !!((buttons[i] && buttons[i].pressed) || (b && b.pressed)) }; });
      [0, 1].forEach((i) => { const v = pad.axes[i] || 0; if (Math.abs(v) > Math.abs(axes[i])) axes[i] = v; });
    });
    return { buttons, axes };
  }
  const hasPad = () => !!realPad();

  // ----- spatial focus for menus and the duel grid -----
  function focusables() {
    const scr = document.querySelector(".screen.on");
    if (!scr) return [];
    return Array.from(scr.querySelectorAll("button:not(:disabled), input:not(:disabled)")).filter((el) => el.offsetParent !== null);
  }
  function moveFocus(dx, dy) {
    const list = focusables();
    if (!list.length) return;
    const cur = document.activeElement;
    if (!list.includes(cur)) { list[0].focus(); return; }
    const a = cur.getBoundingClientRect();
    const ax = a.x + a.width / 2, ay = a.y + a.height / 2;
    let best = null, bs = Infinity;
    for (const el of list) {
      if (el === cur) continue;
      const r = el.getBoundingClientRect();
      const bx = r.x + r.width / 2, by = r.y + r.height / 2;
      const along = (bx - ax) * dx + (by - ay) * dy;
      if (along <= 2) continue;
      const across = Math.abs((bx - ax) * dy) + Math.abs((by - ay) * dx);
      const score = along + across * 2.5;
      if (score < bs) { bs = score; best = el; }
    }
    if (best) best.focus();
  }
  function back() {
    const b = document.querySelector(".screen.on [data-back]");
    if (b) b.click();
  }

  // ----- board cursor -----
  function moveCursor(dc, dr) {
    const cur = Rendu.view.cursor;
    cur.show = true;
    cur.c = Math.max(0, Math.min(COLS - 1, cur.c + dc));
    cur.r = Math.max(0, Math.min(12, cur.r + dr));
    hoverCell(cur.c + 0.5, cur.r + 0.5, null);
  }
  function cursorAct() {
    const cur = Rendu.view.cursor;
    if (!cur.show) { cur.show = true; return; }
    actAt(cur.c, cur.r, cur.c + 0.5, cur.r + 0.5);
  }
  function hoverCell(x, y, screen) {
    if (!G.battle) return;
    const who = entityAt(x, y);
    Rendu.view.hover = who;
    if (who && screen) showTip(who.side === "ally" ? unitInfo(who.type) + "<br>" + Math.max(0, Math.round(who.hp)) + " / " + who.maxHp + " PV" : unitInfo(who.boss ? "commandeur" : who.type, true) + "<br>" + Math.round(who.hp) + " PV", screen.x, screen.y);
    else hideTip();
  }

  // ----- keyboard -----
  const DIGITS = ["Digit1", "Digit2", "Digit3", "Digit4", "Digit5", "Digit6", "Digit7", "Digit8", "Digit9", "Digit0"];
  const NUMPAD = ["Numpad1", "Numpad2", "Numpad3", "Numpad4", "Numpad5", "Numpad6", "Numpad7", "Numpad8", "Numpad9", "Numpad0"];
  window.addEventListener("keydown", (e) => {
    Audio8.unlock();
    if (window.Salle && window.Salle.isOpen()) return;
    const code = e.code;
    if (code === "KeyF" && !e.repeat) { toggleFullscreen(); return; }
    if (code === "KeyP" && !e.repeat) { window.Salle && window.Salle.open(); return; }
    if (G.screen === "bataille" && G.battle) {
      const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1], KeyA: [-1, 0], KeyD: [1, 0], KeyW: [0, -1], KeyS: [0, 1] };
      if (dirs[code]) { e.preventDefault(); moveCursor(dirs[code][0], dirs[code][1]); return; }
      let k = DIGITS.indexOf(code);
      if (k < 0) k = NUMPAD.indexOf(code);
      if (k >= 0 && !e.repeat) { e.preventDefault(); armType(UNIT_ORDER[k]); return; }
      if (e.repeat) return;
      if (code === "KeyQ") { cycleType(-1); return; }   // A on an AZERTY keyboard
      if (code === "KeyE" || code === "Tab") { e.preventDefault(); cycleType(e.shiftKey ? -1 : 1); return; }
      if (code === "Enter" || code === "Space" || code === "NumpadEnter") {
        if (document.activeElement && document.activeElement.classList.contains("card")) { document.activeElement.blur(); }
        e.preventDefault(); cursorAct(); return;
      }
      if (code === "KeyR" || code === "Delete") {
        const cur = Rendu.view.cursor;
        const who = cur.show ? entityAt(cur.c + 0.5, cur.r + 0.5) : null;
        removeUnit(who && who.side === "ally" ? who.id : G.selected);
        return;
      }
      if (code === "KeyO") { cycleOrder(); return; }
      if (code === "KeyT") { doOrder("special"); return; }
      if (code === "KeyV") { doOrder("speed"); return; }
      if (code === "Backspace") { if (G.armed) armType(G.armed); else selectUnit(null); return; }
      return;
    }
    // menus and duel
    const dirs = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (dirs[code]) { e.preventDefault(); moveFocus(dirs[code][0], dirs[code][1]); return; }
    if (code === "Backspace") back();
    if (G.screen === "duel" && !e.repeat) {
      if (code === "KeyG") duelAct("guard");
      if (code === "KeyT") duelAct("special");
    }
  });
  // nothing stays held: the game reads key presses only, but drop drags and tips on blur
  window.addEventListener("blur", () => { drag = null; hideTip(); });

  // ----- mouse and touch on the board -----
  function boardPoint(ev) {
    const r = document.getElementById("board").getBoundingClientRect();
    const sx = ev.clientX - r.left, sy = ev.clientY - r.top;
    return { sx, sy, cell: Rendu.cellAt(sx, sy) };
  }
  function setup() {
    const board = document.getElementById("board");
    board.addEventListener("pointerdown", (ev) => {
      Audio8.unlock();
      if (ev.pointerType === "touch") { touchSeen = true; document.body.classList.remove("pad"); }
      if (ev.button === 2) return;
      const p = boardPoint(ev);
      drag = { id: ev.pointerId, x: p.sx, y: p.sy, moved: false, type: ev.pointerType };
      const cur = Rendu.view.cursor;
      cur.c = Math.max(0, Math.min(COLS - 1, p.cell.c)); cur.r = Math.max(0, Math.min(12, p.cell.r)); cur.show = true;
      board.setPointerCapture(ev.pointerId);
    });
    board.addEventListener("pointermove", (ev) => {
      const p = boardPoint(ev);
      const cur = Rendu.view.cursor;
      if (drag && drag.id === ev.pointerId) {
        if (Math.hypot(p.sx - drag.x, p.sy - drag.y) > 8) drag.moved = true;
        cur.c = Math.max(0, Math.min(COLS - 1, p.cell.c)); cur.r = Math.max(0, Math.min(12, p.cell.r));
      } else if (ev.pointerType === "mouse") {
        cur.c = Math.max(0, Math.min(COLS - 1, p.cell.c)); cur.r = Math.max(0, Math.min(12, p.cell.r)); cur.show = true;
        hoverCell(p.cell.x, p.cell.y, { x: p.sx, y: p.sy });
      }
    });
    board.addEventListener("pointerup", (ev) => {
      if (!drag || drag.id !== ev.pointerId) return;
      const p = boardPoint(ev);
      const d = drag;
      drag = null;
      // a drag only places (preview of the range while sliding); a tap does everything
      if (d.moved && !G.armed) return;
      if (p.cell.r < 0 || p.cell.r > 13 || p.cell.c < 0 || p.cell.c >= COLS) return;
      actAt(Math.min(12, p.cell.r) === p.cell.r ? p.cell.c : p.cell.c, Math.min(12, p.cell.r), p.cell.x, p.cell.y);
      if (d.type === "touch") Rendu.view.cursor.show = !!G.armed;
    });
    board.addEventListener("pointercancel", () => { drag = null; });
    board.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse") { hideTip(); Rendu.view.hover = null; } });
    board.addEventListener("contextmenu", (ev) => {
      ev.preventDefault();
      const p = boardPoint(ev);
      const who = entityAt(p.cell.x, p.cell.y);
      if (who && who.side === "ally") removeUnit(who.id);
      else if (G.armed) armType(G.armed);
      else selectUnit(null);
    });
    // card hover: role, counters and cost
    document.getElementById("cards").addEventListener("pointerover", (ev) => {
      const c = ev.target.closest(".card");
      if (c && ev.pointerType === "mouse" && !G.armed) setInfo(unitInfo(c.dataset.type));
    });
    window.addEventListener("touchstart", () => { touchSeen = true; document.body.classList.remove("pad"); }, { passive: true });
  }

  // ----- gamepad -----
  function poll(now) {
    const pad = realPad();
    if (!pad) { padPrev = []; return; }
    document.body.classList.add("pad");
    const btn = (i) => !!(pad.buttons[i] && pad.buttons[i].pressed);
    const pressed = (i) => btn(i) && !padPrev[i];
    const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
    let dir = "";
    if (btn(14) || ax < -0.5) dir = "l"; else if (btn(15) || ax > 0.5) dir = "r"; else if (btn(12) || ay < -0.5) dir = "u"; else if (btn(13) || ay > 0.5) dir = "d";
    const open = window.Salle && window.Salle.isOpen();
    let step = false;
    if (dir && (dir !== padRepeat.dir || now - padRepeat.t > (padRepeat.first ? 320 : 120))) {
      step = true;
      padRepeat.first = dir !== padRepeat.dir;
      padRepeat.dir = dir; padRepeat.t = now;
    }
    if (!dir) padRepeat.dir = "";
    if (!open) {
      Audio8.unlock();
      const d = { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1] }[dir];
      if (G.screen === "bataille" && G.battle && G.battle.phase === "battle") {
        if (step && d) moveCursor(d[0], d[1]);
        if (pressed(0)) cursorAct();
        if (pressed(1)) {
          const cur = Rendu.view.cursor;
          const who = entityAt(cur.c + 0.5, cur.r + 0.5);
          if (who && who.side === "ally") removeUnit(who.id); else if (G.selected) removeUnit(G.selected); else if (G.armed) armType(G.armed);
        }
        if (pressed(2)) cycleOrder();
        if (pressed(3) || pressed(5)) cycleType(1);
        if (pressed(4)) cycleType(-1);
        if (pressed(6)) doOrder("special");
        if (pressed(7)) doOrder("speed");
      } else if (G.screen !== "bataille") {
        if (step && d) moveFocus(d[0], d[1]);
        if (pressed(0) && document.activeElement && document.activeElement.click) document.activeElement.click();
        if (pressed(1)) back();
      }
    }
    padPrev = pad.buttons.map((b) => b.pressed);
  }

  return { setup, poll, hasPad, isTouch, moveFocus };
})();

function toggleFullscreen() {
  const el = document.documentElement;
  if (!document.fullscreenElement) {
    const p = el.requestFullscreen ? el.requestFullscreen() : null;
    if (p && p.catch) p.catch(() => {});
  } else if (document.exitFullscreen) document.exitFullscreen();
}
