"use strict";

/*
 * Drawing of Castrum Aquilae: pixel-art sprites drawn by code (16x16 grids cached in off-screen canvases),
 * board seen with a slight tilt, soft parallax of sky and mountains, golden light, depth blur on the far
 * layers. The static layers are rebuilt only on resize, so a frame costs a few drawImage calls.
 */
const PALETTE = { navy: "#0B192C", gold: "#C5A059", stone: "#D8D2C5", pine: "#1E3F20", carmine: "#8B1E1E" };

const Sprites = (function () {
  const cache = new Map();
  const S = 16;

  function grid(draw) {
    const c = document.createElement("canvas");
    c.width = S; c.height = S;
    const g = c.getContext("2d");
    const p = (x, y, w, h, col) => { g.fillStyle = col; g.fillRect(x, y, w, h); };
    draw(p);
    return c;
  }
  // a soldier: tunic colour, helmet colour, then the weapon drawn on top
  function soldier(p, tunic, helm, trim, skin = "#e7b98f") {
    p(5, 14, 2, 2, "#2a2018"); p(9, 14, 2, 2, "#2a2018");          // boots
    p(5, 11, 2, 3, "#3b3550"); p(9, 11, 2, 3, "#3b3550");          // legs
    p(4, 6, 8, 6, "#111"); p(5, 6, 6, 6, tunic);                   // body
    p(5, 10, 6, 1, trim);                                          // belt
    p(7, 6, 2, 4, trim);                                           // cross on the tunic
    p(5, 2, 6, 5, "#111"); p(6, 3, 4, 4, skin);                    // head
    p(5, 1, 6, 3, helm); p(6, 0, 4, 1, helm);                      // helmet
    p(7, 4, 1, 1, "#111"); p(9, 4, 1, 1, "#111");                  // eyes
    p(3, 7, 2, 4, tunic); p(11, 7, 2, 4, tunic);                   // arms
    p(3, 11, 2, 1, skin); p(11, 11, 2, 1, skin);                   // hands
  }
  const ALLY = { tunic: "#2c4f8f", trim: PALETTE.gold };
  const FOE = { tunic: PALETTE.carmine, trim: "#3a3a3a" };

  const DRAW = {
    fantassin: (p) => { soldier(p, ALLY.tunic, "#9aa3ad", ALLY.trim); p(12, 3, 1, 9, "#e5e5e5"); p(11, 9, 3, 1, ALLY.trim); },
    assaillant: (p) => { soldier(p, "#3d6fb8", "#c9d1d9", ALLY.trim); p(13, 1, 1, 11, "#8a6a3a"); p(12, 0, 3, 2, "#e5e5e5"); p(5, 0, 1, 2, "#d84040"); },
    bouclier: (p) => { soldier(p, ALLY.tunic, "#7d8792", ALLY.trim); p(1, 5, 5, 8, "#111"); p(2, 6, 3, 6, ALLY.trim); p(3, 7, 1, 4, "#fff"); p(2, 8, 3, 1, "#fff"); p(12, 4, 1, 8, "#ccc"); },
    arbaletrier: (p) => { soldier(p, "#2f6b5a", "#6f5a3a", ALLY.trim); p(10, 7, 6, 1, "#6b4a2a"); p(12, 5, 1, 5, "#3a2a1a"); p(14, 6, 2, 3, "#ddd"); },
    hospitalier: (p) => { soldier(p, "#e8e4da", "#e8e4da", "#b02a2a"); p(7, 6, 2, 5, "#b02a2a"); p(6, 7, 4, 2, "#b02a2a"); p(12, 8, 3, 3, "#a07a3a"); p(13, 7, 1, 1, "#a07a3a"); },
    sapeur: (p) => { soldier(p, "#6a5a3a", "#5a4a2a", "#c08030"); p(12, 9, 4, 4, "#222"); p(13, 8, 1, 1, "#f0c040"); p(14, 7, 1, 1, "#ff6020"); },
    etendard: (p) => { soldier(p, ALLY.tunic, "#c9d1d9", ALLY.trim); p(13, 0, 1, 14, "#6b4a2a"); p(9, 0, 4, 5, ALLY.trim); p(10, 1, 2, 3, PALETTE.navy); p(10, 1, 1, 1, "#fff"); },
    frondeur: (p) => { p(2, 11, 12, 3, "#5a3e22"); p(3, 14, 2, 2, "#2a1a10"); p(11, 14, 2, 2, "#2a1a10"); p(7, 3, 2, 9, "#7a5530"); p(5, 2, 6, 2, "#7a5530"); p(5, 1, 2, 2, "#999"); p(4, 10, 8, 1, ALLY.trim); },
    catapulte: (p) => { p(1, 11, 14, 3, "#5a3e22"); p(2, 14, 3, 2, "#2a1a10"); p(11, 14, 3, 2, "#2a1a10"); p(4, 4, 2, 8, "#7a5530"); p(5, 3, 9, 2, "#7a5530"); p(12, 1, 3, 3, "#6a4a2a"); p(13, 1, 1, 1, "#aaa"); p(3, 10, 10, 1, ALLY.trim); },
    trifrondeur: (p) => { p(1, 10, 14, 4, "#4a3018"); p(2, 14, 3, 2, "#2a1a10"); p(11, 14, 3, 2, "#2a1a10"); p(3, 3, 2, 8, "#7a5530"); p(7, 2, 2, 9, "#7a5530"); p(11, 3, 2, 8, "#7a5530"); p(3, 1, 2, 2, "#aaa"); p(7, 0, 2, 2, "#aaa"); p(11, 1, 2, 2, "#aaa"); p(1, 9, 14, 1, ALLY.trim); },
    catafeu: (p) => { p(1, 11, 14, 3, "#3a2414"); p(2, 14, 3, 2, "#2a1a10"); p(11, 14, 3, 2, "#2a1a10"); p(4, 4, 2, 8, "#6a4520"); p(5, 3, 9, 2, "#6a4520"); p(11, 0, 4, 3, "#ff8a20"); p(12, 0, 2, 2, "#ffd040"); p(3, 10, 10, 1, ALLY.trim); },
    pillard: (p) => { soldier(p, FOE.tunic, "#5a4a3a", FOE.trim, "#d9a070"); p(3, 0, 2, 3, "#e8e0c8"); p(11, 0, 2, 3, "#e8e0c8"); p(12, 4, 1, 8, "#6b4a2a"); p(11, 3, 4, 3, "#aaa"); },
    molosse: (p) => { p(2, 7, 11, 5, "#111"); p(3, 8, 9, 3, "#6a3a2a"); p(11, 5, 4, 4, "#111"); p(12, 6, 3, 2, "#7a4a32"); p(14, 7, 1, 1, "#ff3020"); p(3, 12, 2, 3, "#3a2418"); p(10, 12, 2, 3, "#3a2418"); p(1, 6, 2, 2, "#6a3a2a"); p(4, 8, 6, 1, PALETTE.carmine); },
    vouivre: (p) => { p(5, 6, 7, 5, "#111"); p(6, 7, 5, 3, "#5a2a4a"); p(0, 3, 6, 4, "#3a1a30"); p(10, 3, 6, 4, "#3a1a30"); p(1, 4, 4, 2, "#7a3a6a"); p(11, 4, 4, 2, "#7a3a6a"); p(7, 3, 3, 3, "#5a2a4a"); p(8, 4, 1, 1, "#ffd000"); p(7, 11, 3, 3, "#5a2a4a"); p(8, 14, 1, 2, "#5a2a4a"); },
    belier: (p) => { p(1, 5, 14, 2, "#111"); p(2, 3, 12, 3, "#7a1a1a"); p(1, 7, 14, 5, "#5a3e22"); p(0, 9, 3, 2, "#9a9a9a"); p(2, 12, 3, 3, "#222"); p(7, 12, 3, 3, "#222"); p(12, 12, 3, 3, "#222"); p(3, 13, 1, 1, "#888"); p(8, 13, 1, 1, "#888"); },
    commandeur: (p) => { soldier(p, "#5a0e0e", "#2a2a2a", "#d0a040", "#c08060"); p(2, 0, 3, 2, "#e8e0c8"); p(1, 0, 1, 1, "#e8e0c8"); p(11, 0, 3, 2, "#e8e0c8"); p(14, 0, 1, 1, "#e8e0c8"); p(2, 6, 2, 8, "#8B1E1E"); p(12, 6, 2, 8, "#8B1E1E"); p(13, 2, 2, 11, "#bbb"); p(12, 4, 4, 1, "#d0a040"); },
    hero: (p) => { soldier(p, "#20407a", "#c9d1d9", PALETTE.gold); p(5, 0, 6, 1, PALETTE.gold); p(7, 0, 2, 1, "#3d6fb8"); p(2, 6, 2, 9, "#1c3a78"); p(12, 1, 1, 11, "#f0f0f0"); p(11, 9, 3, 1, PALETTE.gold); },
    abbe: (p) => { p(4, 5, 8, 10, "#111"); p(5, 6, 6, 9, "#5a3a22"); p(5, 2, 6, 5, "#111"); p(6, 3, 4, 4, "#e7b98f"); p(5, 1, 6, 2, "#4a2e18"); p(7, 4, 1, 1, "#111"); p(9, 4, 1, 1, "#111"); p(7, 8, 2, 5, PALETTE.gold); p(6, 9, 4, 1, PALETTE.gold); p(12, 2, 1, 13, "#8a6a3a"); p(11, 2, 3, 1, "#8a6a3a"); p(5, 14, 6, 1, "#3a2414"); },
    garde: (p) => { soldier(p, ALLY.tunic, "#9aa3ad", ALLY.trim); p(13, 0, 1, 13, "#7a5530"); p(12, 0, 3, 2, "#ddd"); }
  };

  function get(type, flash) {
    const key = type + (flash ? "!" : "");
    if (cache.has(key)) return cache.get(key);
    let c = grid(DRAW[type] || DRAW.fantassin);
    if (flash) {
      const w = document.createElement("canvas");
      w.width = S; w.height = S;
      const g = w.getContext("2d");
      g.drawImage(c, 0, 0);
      g.globalCompositeOperation = "source-atop";
      g.fillStyle = "#fff";
      g.fillRect(0, 0, S, S);
      c = w;
    }
    cache.set(key, c);
    return c;
  }
  // larger picture for the page (cards, duel, portraits)
  function url(type, scale = 4) {
    const key = "url:" + type + ":" + scale;
    if (cache.has(key)) return cache.get(key);
    const c = document.createElement("canvas");
    c.width = S * scale; c.height = S * scale;
    const g = c.getContext("2d");
    g.imageSmoothingEnabled = false;
    g.drawImage(get(type), 0, 0, c.width, c.height);
    const u = c.toDataURL();
    cache.set(key, u);
    return u;
  }
  return { get, url, S };
})();

const Rendu = (function () {
  let canvas, ctx, W = 0, H = 0, dpr = 1;
  let cs = 40, ox = 0, oy = 0, cx = 0;
  let layerSky = null, layerFar = null, layerNear = null, layerBoard = null;
  const view = { cursor: { c: 4, r: 10, show: false }, armed: null, selected: null, hover: null, frozen: false };

  function setup(el) {
    canvas = el;
    ctx = canvas.getContext("2d");
    resize();
  }
  function resize() {
    if (!canvas) return;
    const rect = canvas.parentElement.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = Math.max(100, Math.floor(rect.width));
    H = Math.max(100, Math.floor(rect.height));
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    canvas.style.width = W + "px";
    canvas.style.height = H + "px";
    cs = Math.floor(Math.min(W / (COLS + 0.4), (H - 6) / (ROWS + 0.9)));
    cx = W / 2;
    oy = Math.floor((H - cs * ROWS) / 2 + cs * 0.3);   // room above for the pines of the first row
    ox = cx - (COLS * cs) / 2;
    buildLayers();
  }
  // slight tilt: the far rows are a little narrower
  const fac = (y) => 0.9 + 0.1 * (y / ROWS);
  function proj(x, y) { return { x: cx + (x - COLS / 2) * cs * fac(y), y: oy + y * cs, s: fac(y) }; }
  function unproj(sx, sy) {
    const y = (sy - oy) / cs;
    return { x: (sx - cx) / (cs * fac(y)) + COLS / 2, y };
  }
  function cellAt(sx, sy) {
    const p = unproj(sx, sy);
    return { c: Math.floor(p.x), r: Math.floor(p.y), x: p.x, y: p.y };
  }

  function off(w, h) {
    const c = document.createElement("canvas");
    c.width = Math.ceil(w * dpr); c.height = Math.ceil(h * dpr);
    const g = c.getContext("2d");
    g.scale(dpr, dpr);
    return { c, g };
  }
  function hash(a, b) { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

  function buildLayers() {
    // sky
    let L = off(W, H);
    let g = L.g;
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, "#0d1d38"); sky.addColorStop(0.45, "#33416b"); sky.addColorStop(0.7, "#b98a5a"); sky.addColorStop(1, "#0B192C");
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 60; i++) { g.fillStyle = "rgba(255,240,210," + (0.2 + hash(i, 1) * 0.5) + ")"; g.fillRect(hash(i, 2) * W, hash(i, 3) * H * 0.4, 1.5, 1.5); }
    layerSky = L.c;
    // far and near mountains (blurred a little: depth of field)
    const mount = (seed, base, amp, col, blur) => {
      const M = off(W + 40, H);
      const m = M.g;
      if (blur) m.filter = "blur(" + blur + "px)";
      m.fillStyle = col;
      m.beginPath(); m.moveTo(0, H);
      for (let x = 0; x <= W + 40; x += 12) m.lineTo(x, base - Math.abs(Math.sin(x * 0.011 + seed) * amp) - hash(x, seed) * amp * 0.25);
      m.lineTo(W + 40, H); m.closePath(); m.fill();
      // snow caps
      m.fillStyle = "rgba(230,235,245,.35)";
      for (let x = 0; x <= W + 40; x += 12) { const y = base - Math.abs(Math.sin(x * 0.011 + seed) * amp); if (y < base - amp * 0.8) m.fillRect(x, y, 12, 4); }
      return M.c;
    };
    layerFar = mount(1.3, H * 0.42, H * 0.22, "#2a3558", 2);
    layerNear = mount(4.1, H * 0.6, H * 0.2, "#1b2a3a", 1);
    // board
    L = off(W, H);
    g = L.g;
    // body of the mountain under the board
    const tl = proj(-0.3, -0.2), tr = proj(COLS + 0.3, -0.2), br = proj(COLS + 0.3, ROWS + 0.2), bl = proj(-0.3, ROWS + 0.2);
    g.fillStyle = "rgba(0,0,0,.45)";
    g.beginPath(); g.moveTo(tl.x + 6, tl.y + 10); g.lineTo(tr.x + 6, tr.y + 10); g.lineTo(br.x + 6, br.y + 12); g.lineTo(bl.x + 6, bl.y + 12); g.closePath(); g.fill();
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) drawTile(g, c, r);
    // tier labels
    g.font = "600 " + Math.max(10, Math.round(cs * 0.26)) + "px system-ui, sans-serif";
    g.fillStyle = "rgba(255,248,230,.55)";
    g.textAlign = "left";
    TIERS.forEach((t) => { const p = proj(0.08, t.from + 0.32); if (t.from) g.fillText(t.name, p.x, p.y); });
    // golden light from the upper left
    const light = g.createRadialGradient(W * 0.2, 0, 10, W * 0.2, 0, Math.max(W, H));
    light.addColorStop(0, "rgba(255,210,140,.18)"); light.addColorStop(1, "rgba(255,210,140,0)");
    g.fillStyle = light; g.fillRect(0, 0, W, H);
    layerBoard = L.c;
  }

  function quad(g, c, r, inset = 0) {
    const a = proj(c + inset, r + inset), b = proj(c + 1 - inset, r + inset), d = proj(c + 1 - inset, r + 1 - inset), e = proj(c + inset, r + 1 - inset);
    g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(d.x, d.y); g.lineTo(e.x, e.y); g.closePath();
  }
  function drawTile(g, c, r) {
    const t = tileAt(c, r);
    const n = hash(c, r);
    const tier = r <= 4 ? 0 : r <= 8 ? 1 : 2;
    const ground = [["#2b5a2e", "#24502a"], ["#6f6a5a", "#67624f"], ["#8f897a", "#857f70"]][tier][(c + r) % 2];
    quad(g, c, r); g.fillStyle = ground; g.fill();
    // texture specks
    const p = proj(c, r);
    const w = cs * fac(r);
    for (let k = 0; k < 5; k++) {
      g.fillStyle = tier === 0 ? "rgba(140,200,120,.25)" : "rgba(255,250,235,.18)";
      g.fillRect(p.x + hash(c * 7 + k, r) * w * 0.9, p.y + hash(c, r * 5 + k) * cs * 0.9, Math.max(1, cs / 14), Math.max(1, cs / 14));
    }
    if (tier >= 1 && t === ".") { g.strokeStyle = "rgba(0,0,0,.12)"; g.lineWidth = 1; quad(g, c, r, 0.02); g.stroke(); }
    const mid = proj(c + 0.5, r + 0.5);
    if (t === "#") {
      if (tier === 0 && (n > 0.45 || r === 0)) {
        // pine
        g.fillStyle = "rgba(0,0,0,.3)"; g.beginPath(); g.ellipse(mid.x + 3, mid.y + cs * 0.32, cs * 0.3, cs * 0.1, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = PALETTE.pine;
        for (let k = 0; k < 3; k++) { g.beginPath(); g.moveTo(mid.x, mid.y - cs * (0.5 - k * 0.15)); g.lineTo(mid.x - cs * (0.18 + k * 0.08), mid.y + cs * (k * 0.12)); g.lineTo(mid.x + cs * (0.18 + k * 0.08), mid.y + cs * (k * 0.12)); g.closePath(); g.fill(); }
        g.fillStyle = "#4a3018"; g.fillRect(mid.x - cs * 0.04, mid.y + cs * 0.24, cs * 0.08, cs * 0.12);
      } else {
        g.fillStyle = "#4a4a50"; g.beginPath(); g.ellipse(mid.x, mid.y + cs * 0.05, cs * 0.4, cs * 0.32, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = "#6c6c74"; g.beginPath(); g.ellipse(mid.x - cs * 0.08, mid.y - cs * 0.04, cs * 0.26, cs * 0.18, 0, 0, Math.PI * 2); g.fill();
        if (c === 6 && r === 4) {
          // the old forge-source of the mountain, with its pale green glow
          const glow = g.createRadialGradient(mid.x, mid.y, 1, mid.x, mid.y, cs * 0.6);
          glow.addColorStop(0, "rgba(150,255,190,.75)"); glow.addColorStop(1, "rgba(150,255,190,0)");
          g.fillStyle = glow; g.fillRect(mid.x - cs, mid.y - cs, cs * 2, cs * 2);
        }
      }
    } else if (t === "W") {
      g.fillStyle = "#9a9384"; quad(g, c, r, 0); g.fill();
      g.fillStyle = PALETTE.stone; quad(g, c, r - 0.25, 0.04); g.fill();
      g.fillStyle = "rgba(0,0,0,.25)";
      for (let k = 0; k < 3; k++) { const q = proj(c + 0.1 + k * 0.33, r - 0.25); g.fillRect(q.x, q.y, cs * 0.18, cs * 0.2); }
      g.strokeStyle = "rgba(60,50,40,.5)"; g.lineWidth = 1;
      const q1 = proj(c, r + 0.35), q2 = proj(c + 1, r + 0.35);
      g.beginPath(); g.moveTo(q1.x, q1.y); g.lineTo(q2.x, q2.y); g.stroke();
    } else if (t === "S" || t === "G") {
      g.fillStyle = t === "G" ? "#5a3a1e" : "#cfc8b8"; quad(g, c, r - 0.35); g.fill();
      g.fillStyle = t === "G" ? PALETTE.gold : "#b9b2a2"; quad(g, c, r - 0.35, 0.1); if (t === "S") g.fill();
      if (t === "G") {
        const a = proj(c + 0.2, r - 0.2), b = proj(c + 0.8, r + 0.9);
        g.fillStyle = "#3a2410"; g.fillRect(a.x, a.y, b.x - a.x, b.y - a.y);
        g.strokeStyle = PALETTE.gold; g.lineWidth = 2; g.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
        g.fillStyle = PALETTE.gold; g.fillRect((a.x + b.x) / 2 - 1, a.y + 3, 2, (b.y - a.y) * 0.5); g.fillRect((a.x + b.x) / 2 - 5, a.y + 8, 10, 2);
      }
      if (t === "S" && (c === 2 || c === 6)) {
        // little bell towers, the eagle's nest on the left one
        g.fillStyle = "#e4ddcc"; g.fillRect(mid.x - cs * 0.2, mid.y - cs * 1.0, cs * 0.4, cs * 0.6);
        g.fillStyle = "#7a2a1a"; g.beginPath(); g.moveTo(mid.x - cs * 0.28, mid.y - cs * 1.0); g.lineTo(mid.x, mid.y - cs * 1.35); g.lineTo(mid.x + cs * 0.28, mid.y - cs * 1.0); g.fill();
        if (c === 2) { g.fillStyle = "#6a4a2a"; g.beginPath(); g.ellipse(mid.x, mid.y - cs * 1.36, cs * 0.22, cs * 0.08, 0, 0, Math.PI * 2); g.fill(); }
      }
    } else if (t === "E") {
      g.fillStyle = "#5a4a32"; quad(g, c, r, 0.08); g.fill();
      g.fillStyle = "rgba(0,0,0,.35)"; quad(g, c, r, 0.25); g.fill();
      g.fillStyle = PALETTE.carmine; g.fillRect(mid.x - 1, mid.y - cs * 0.45, 2, cs * 0.4);
      g.fillRect(mid.x + 1, mid.y - cs * 0.45, cs * 0.22, cs * 0.14);
    }
  }

  // ----- one frame -----
  function frame(b, time) {
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const drift = Math.sin(time * 0.00012) * 12;
    ctx.drawImage(layerSky, 0, 0, W, H);
    ctx.drawImage(layerFar, -20 + drift * 0.4, 0, W + 40, H);
    ctx.drawImage(layerNear, -20 + drift, 0, W + 40, H);
    ctx.drawImage(layerBoard, 0, 0, W, H);
    if (!b) return;
    drawZone(b);
    // shadows first, then ground units by row, then flyers
    const list = b.ents.filter((e) => e.hp > 0).sort((p, q) => (p.fly - q.fly) || p.y - q.y);
    for (const e of list) shadow(e);
    for (const bomb of b.bombs) drawBomb(bomb, time);
    for (const e of list) drawEnt(b, e, time);
    drawFx(b);
    drawCursor(b);
    // eagle of saint John circling above the nest
    const ea = time * 0.0006;
    const nest = proj(2.5, 12.2);
    const ex = nest.x + Math.cos(ea) * cs * 1.6, ey = nest.y - cs * 1.6 + Math.sin(ea * 2) * cs * 0.3;
    ctx.fillStyle = "#2a1e12";
    ctx.beginPath(); ctx.moveTo(ex - cs * 0.35, ey - Math.abs(Math.sin(time * 0.006)) * cs * 0.12); ctx.lineTo(ex, ey + cs * 0.06); ctx.lineTo(ex + cs * 0.35, ey - Math.abs(Math.sin(time * 0.006)) * cs * 0.12); ctx.lineTo(ex, ey - cs * 0.04); ctx.fill();
    ctx.fillStyle = "#f0e6d0"; ctx.fillRect(ex - 1.5, ey - 3, 3, 3);
  }

  function drawZone(b) {
    const show = view.armed || view.cursor.show;
    // placement line
    const a = proj(0, b.placeLine), z = proj(COLS, b.placeLine);
    ctx.save();
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = show ? PALETTE.gold : "rgba(197,160,89,.55)";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(z.x, z.y); ctx.stroke();
    ctx.restore();
    if (view.armed) {
      ctx.fillStyle = "rgba(197,160,89,.12)";
      for (let r = b.placeLine; r <= 12; r++) for (let c = 0; c < COLS; c++) if (!isBlocked(c, r)) { quad(ctx, c, r, 0.04); ctx.fill(); }
    }
  }
  function shadow(e) {
    const p = proj(e.x, e.y);
    ctx.fillStyle = "rgba(0,0,0,.35)";
    ctx.beginPath(); ctx.ellipse(p.x + 2, p.y + cs * 0.3, cs * 0.3 * (e.boss ? 1.5 : 1), cs * 0.1, 0, 0, Math.PI * 2); ctx.fill();
  }
  function drawEnt(b, e, time) {
    const p = proj(e.x, e.y);
    const size = cs * p.s * (e.boss ? 1.45 : e.type === "belier" ? 1.15 : 0.95);
    const lift = e.fly ? cs * 0.55 + Math.sin(time * 0.006 + e.id) * cs * 0.08 : Math.abs(Math.sin(e.anim || 0)) * cs * 0.06;
    const x = p.x - size / 2, y = p.y + cs * 0.32 - size - lift;
    if (e.cohesion) {
      ctx.strokeStyle = "rgba(240,200,110,.8)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + cs * 0.3, cs * 0.42, cs * 0.16, 0, 0, Math.PI * 2); ctx.stroke();
    }
    if (view.selected === e.id) {
      ctx.strokeStyle = "#fff6cf"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(p.x, p.y + cs * 0.3, cs * 0.46, cs * 0.18, 0, 0, Math.PI * 2); ctx.stroke();
      ring(e.x, e.y, Moteur.rangeOf(b, e), "rgba(255,246,207,.55)");
    }
    ctx.imageSmoothingEnabled = false;
    const img = Sprites.get(e.boss ? "commandeur" : e.type, e.hit > 0.08);
    if (e.side === "enemy" || (e.facing !== undefined && UNITS[e.type] && UNITS[e.type].fixed && e.facing < -Math.PI * 0.6)) {
      ctx.save(); ctx.translate(x + size, y); ctx.scale(-1, 1); ctx.drawImage(img, 0, 0, size, size); ctx.restore();
    } else ctx.drawImage(img, x, y, size, size);
    // facing of the fixed engines
    if (e.side === "ally" && UNITS[e.type].fixed) {
      ctx.strokeStyle = "rgba(197,160,89,.9)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + Math.cos(e.facing) * cs * 0.45, p.y + Math.sin(e.facing) * cs * 0.45); ctx.stroke();
    }
    // life bar
    if (e.hp < e.maxHp || e.boss || view.selected === e.id) {
      const bw = e.boss ? cs * 1.3 : cs * 0.7;
      ctx.fillStyle = "rgba(0,0,0,.7)"; ctx.fillRect(p.x - bw / 2 - 1, y - 6, bw + 2, 5);
      ctx.fillStyle = e.side === "ally" ? "#6fd36a" : e.boss ? "#ff5040" : "#e07050";
      ctx.fillRect(p.x - bw / 2, y - 5, bw * Math.max(0, e.hp / e.maxHp), 3);
    }
    if (view.hover && view.hover.id === e.id && view.armed === null && b) counterArrow(e, p, y);
  }
  // green or red arrow: is the selected or hovered pair a good match?
  function counterArrow(e, p, y) {
    const sel = view.selectedType;
    if (!sel || e.side !== "enemy") return;
    const ct = COUNTERS[sel];
    if (!ct) return;
    const good = ct.beats === e.type, bad = ct.loses === e.type;
    if (!good && !bad) return;
    ctx.fillStyle = good ? "#6fe06a" : "#ff6050";
    ctx.beginPath();
    const ay = y - 14;
    if (good) { ctx.moveTo(p.x, ay - 8); ctx.lineTo(p.x - 6, ay); ctx.lineTo(p.x + 6, ay); }
    else { ctx.moveTo(p.x, ay); ctx.lineTo(p.x - 6, ay - 8); ctx.lineTo(p.x + 6, ay - 8); }
    ctx.fill();
  }
  function ring(x, y, rad, col) {
    const p = proj(x, y);
    ctx.strokeStyle = col; ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.ellipse(p.x, p.y, rad * cs * p.s, rad * cs * 0.92, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
  }
  function drawBomb(bomb, time) {
    const p = proj(bomb.x, bomb.y);
    ctx.fillStyle = "#151515"; ctx.beginPath(); ctx.arc(p.x, p.y, cs * 0.16, 0, Math.PI * 2); ctx.fill();
    if (Math.floor(time / 120) % 2) { ctx.fillStyle = "#ffcc40"; ctx.fillRect(p.x + cs * 0.1, p.y - cs * 0.22, 3, 3); }
  }
  function drawFx(b) {
    for (const f of b.fx) {
      const k = f.t / f.life;
      if (f.kind === "num") {
        const p = proj(f.x, f.y);
        ctx.font = "700 " + Math.max(12, Math.round(cs * 0.3)) + "px system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = "#000"; ctx.fillText(f.text, p.x + 1, p.y - k * cs * 0.5 + 1);
        ctx.fillStyle = f.color; ctx.fillText(f.text, p.x, p.y - k * cs * 0.5);
        ctx.globalAlpha = 1;
      } else if (f.kind === "puff" || f.kind === "boom" || f.kind === "heal") {
        const p = proj(f.x, f.y);
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = f.kind === "boom" ? "#ffb040" : f.kind === "heal" ? "#9fe8ff" : "#ddd";
        ctx.beginPath(); ctx.arc(p.x, p.y, cs * (0.2 + k * (f.kind === "boom" ? 1.4 : 0.5)), 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      } else if (f.kind === "slash") {
        const p = proj(f.x, f.y);
        ctx.strokeStyle = "rgba(255,255,255," + (1 - k) + ")"; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(p.x - cs * 0.25, p.y - cs * 0.3); ctx.lineTo(p.x + cs * 0.25, p.y); ctx.stroke();
      } else {
        const x = f.x0 + (f.x1 - f.x0) * k, y = f.y0 + (f.y1 - f.y0) * k;
        const p = proj(x, y);
        const arc = f.kind === "stone" || f.kind === "fire" || f.kind === "axe" ? Math.sin(k * Math.PI) * cs * 0.8 : 0;
        ctx.fillStyle = f.kind === "fire" ? "#ff8a20" : f.kind === "bolt" ? "#f0e6c0" : f.kind === "axe" ? "#c0c0c0" : "#9a9a9a";
        ctx.beginPath(); ctx.arc(p.x, p.y - arc - cs * 0.3, f.kind === "bolt" ? 2 : 3.5, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  function drawCursor(b) {
    const cur = view.cursor;
    if (!cur.show) return;
    const ok = view.armed ? !Moteur.canPlace(b, view.armed, cur.c, cur.r) : true;
    ctx.strokeStyle = ok ? "#fff6cf" : "#ff6050";
    ctx.lineWidth = 2.5;
    quad(ctx, cur.c, cur.r, 0.04); ctx.stroke();
    if (view.armed) {
      const u = UNITS[view.armed];
      ctx.globalAlpha = 0.55;
      const p = proj(cur.c + 0.5, cur.r + 0.5);
      const size = cs * p.s * 0.95;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(Sprites.get(view.armed), p.x - size / 2, p.y + cs * 0.32 - size, size, size);
      ctx.globalAlpha = 1;
      let r = u.rmax === 1 ? 1.25 : u.rmax + 0.25;
      if (u.rmax > 1 && cur.r >= 5 && cur.r < 9) r += 1;
      ring(cur.c + 0.5, cur.r + 0.5, r, "rgba(197,160,89,.8)");
    }
  }

  return { setup, resize, frame, cellAt, proj, view, get cs() { return cs; }, get size() { return { W, H }; } };
})();
