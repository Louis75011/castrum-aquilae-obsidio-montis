"use strict";

/*
 * Synthesised music and sounds (WebAudio, no audio file). Three looping themes, original tunes written for
 * this game in the spirit of the early 8 and 16 bit role-playing games (pulse lead, triangle bass, noise drums,
 * arpeggios): no melody is borrowed from any other work.
 *   Theme of the Arx (title), March of the garrison (preparation), Assault of the Consortium (battle).
 * Sound starts at the first gesture (browser rule); socle.js silences the hidden tab.
 */
const volume = { music: 0.5, sfx: 0.6 };   // 0..1, set by the common pause menu

const Audio8 = (function () {
  let ctx = null, master = null, musicBus = null, sfxBus = null, pulse = null, noise = null;
  let theme = null, wanted = null, step = 0, nextTime = 0, timer = null;

  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  // note names to MIDI numbers: 'A4', 'F#5', 'Bb3'
  function n(name) {
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
    const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === "#" ? 1 : m[2] === "b" ? -1 : 0);
    return base + (Number(m[3]) + 1) * 12;
  }
  // a voice line written as "note:eighths note:eighths ..." ('-' is a rest)
  function line(text) {
    const out = [];
    let t = 0;
    text.trim().split(/\s+/).forEach((tok) => {
      const [name, len] = tok.split(":");
      const d = Number(len || 1);
      if (name !== "-") out.push({ at: t, note: n(name), len: d });
      t += d;
    });
    return { notes: out, length: t };
  }

  const THEMES = {
    // Theme of the Arx: slow, harp arpeggios, solemn (D major)
    arx: {
      bpm: 76,
      chords: ["D3", "B2", "G2", "A2", "D3", "F#2", "G2", "A2"],
      minor: [false, true, false, false, false, true, false, false],
      arp: true,
      lead: line("F#5:4 E5:2 D5:2 D5:6 C#5:2 B4:4 D5:2 G5:2 E5:8 F#5:4 A5:2 F#5:2 E5:4 C#5:4 D5:2 E5:2 B4:4 A4:8"),
      drums: ""
    },
    // March of the garrison: four beats, proud tune (C major)
    marche: {
      bpm: 112,
      chords: ["C3", "F2", "G2", "C3", "A2", "F2", "G2", "C3"],
      minor: [false, false, false, false, true, false, false, false],
      bassMarch: true,
      lead: line("G4:3 G4:1 C5:2 E5:2 F5:3 E5:1 D5:2 C5:2 D5:3 B4:1 G4:2 B4:2 C5:6 G4:2 A4:3 C5:1 E5:2 A5:2 A5:3 G5:1 F5:2 A5:2 G5:2 F5:2 E5:2 D5:2 C5:6 -:2"),
      drums: "k.s.k.s."
    },
    // Assault of the Consortium: faster, minor, insistent bass (A minor)
    assaut: {
      bpm: 150,
      chords: ["A2", "A2", "F2", "G2", "A2", "A2", "D2", "E2"],
      minor: [true, true, false, false, true, true, true, false],
      bassRun: true,
      lead: line("E5:2 A5:2 G5:1 E5:1 C5:2 D5:2 E5:4 -:2 F5:2 E5:1 D5:1 C5:2 A4:2 B4:2 D5:2 G5:4 A5:2 G5:1 E5:1 A5:2 B5:2 C6:4 B5:2 A5:2 F5:2 A5:2 D6:2 C6:2 B5:2 G#5:2 E5:4"),
      drums: "khskkhsh"
    }
  };

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 1; master.connect(ctx.destination);
      musicBus = ctx.createGain(); musicBus.gain.value = 0; musicBus.connect(master);
      sfxBus = ctx.createGain(); sfxBus.connect(master);
      // 25 % pulse wave, the classic lead
      const N = 32, re = new Float32Array(N), im = new Float32Array(N), d = 0.25;
      for (let k = 1; k < N; k++) { re[k] = Math.sin(2 * Math.PI * k * d) / (k * Math.PI); im[k] = (1 - Math.cos(2 * Math.PI * k * d)) / (k * Math.PI); }
      pulse = ctx.createPeriodicWave(re, im);
      noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      applyVolume();
    }
    if (ctx.state === "suspended") ctx.resume();
    return true;
  }
  function applyVolume() {
    if (!ctx) return;
    // discreet by default: the sliders of the menu scale these modest levels
    sfxBus.gain.setTargetAtTime(volume.sfx * 0.5, ctx.currentTime, 0.05);
    if (theme) musicBus.gain.setTargetAtTime(volume.music * 0.22, ctx.currentTime, 0.1);
  }

  function tone(bus, freq, start, dur, type, gain, slide) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    if (type === "pulse") o.setPeriodicWave(pulse); else o.type = type;
    o.frequency.setValueAtTime(freq, start);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, slide), start + dur);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(gain, start + 0.008);
    g.gain.setTargetAtTime(gain * 0.6, start + 0.02, dur * 0.4);
    g.gain.linearRampToValueAtTime(0.0001, start + dur);
    o.connect(g); g.connect(bus);
    o.start(start); o.stop(start + dur + 0.02);
  }
  function hiss(bus, start, dur, gain, freq, type = "highpass") {
    const s = ctx.createBufferSource();
    s.buffer = noise;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, start);
    g.gain.exponentialRampToValueAtTime(0.001, start + dur);
    s.connect(f); f.connect(g); g.connect(bus);
    s.start(start, Math.random() * 0.5); s.stop(start + dur + 0.02);
  }

  // schedule one eighth note of the current theme
  function schedule(th, i, t) {
    const e = 60 / th.bpm / 2;          // length of an eighth
    const bar = Math.floor(i / 8) % th.chords.length;
    const pos = i % 8;
    const root = n(th.chords[bar]);
    const third = th.minor[bar] ? 3 : 4;
    if (th.arp) {
      const pattern = [0, 7, 12, 12 + third, 19, 12 + third, 12, 7];
      tone(musicBus, midi(root + 12 + pattern[pos]), t, e * 1.6, "triangle", 0.16);
      if (pos === 0) tone(musicBus, midi(root), t, e * 8, "triangle", 0.22);
    }
    if (th.bassMarch && pos % 2 === 0) tone(musicBus, midi(root + (pos % 4 === 2 ? 7 : 0)), t, e * 1.6, "triangle", 0.3);
    if (th.bassMarch && pos % 2 === 1) tone(musicBus, midi(root + 12 + (pos === 3 || pos === 7 ? third : 7)), t, e * 0.8, "pulse", 0.05);
    if (th.bassRun) {
      const run = [0, 0, 12, 0, 10, 0, 7, 0];
      tone(musicBus, midi(root + run[pos]), t, e * 0.9, "triangle", 0.3);
      if (pos % 2 === 0) tone(musicBus, midi(root + 12 + [0, third, 7, third][pos / 2]), t, e * 0.7, "pulse", 0.04);
    }
    const local = i % th.lead.length;
    th.lead.notes.forEach((nt) => { if (nt.at === local) tone(musicBus, midi(nt.note), t, e * nt.len * 0.92, "pulse", 0.11); });
    const dr = th.drums[pos];
    if (dr === "k") tone(musicBus, 120, t, 0.12, "triangle", 0.45, 45);
    if (dr === "s") hiss(musicBus, t, 0.12, 0.22, 1800);
    if (dr === "h") hiss(musicBus, t, 0.04, 0.08, 7000);
  }
  function tick() {
    if (!ctx || !theme) return;
    const th = THEMES[theme];
    const e = 60 / th.bpm / 2;
    while (nextTime < ctx.currentTime + 0.25) {
      schedule(th, step, nextTime);
      step++;
      nextTime += e;
    }
  }

  // switch theme with a short fade
  function play(name) {
    wanted = name;
    if (!ctx) return;
    if (name === theme) return;
    const now = ctx.currentTime;
    musicBus.gain.cancelScheduledValues(now);
    musicBus.gain.setTargetAtTime(0, now, 0.25);
    clearTimeout(play.timer);
    play.timer = setTimeout(() => {
      theme = wanted;
      step = 0;
      nextTime = ctx.currentTime + 0.05;
      if (!timer) timer = setInterval(tick, 50);
      if (theme) musicBus.gain.setTargetAtTime(volume.music * 0.22, ctx.currentTime, 0.35);
    }, theme ? 700 : 30);
  }

  function unlock() {
    if (!ensure()) return;
    if (wanted && wanted !== theme) play(wanted);
  }

  const SFX = {
    place: () => { const t = ctx.currentTime; tone(sfxBus, 392, t, 0.07, "pulse", 0.2); tone(sfxBus, 587, t + 0.06, 0.1, "pulse", 0.2); },
    hit: () => { const t = ctx.currentTime; hiss(sfxBus, t, 0.06, 0.18, 2500); tone(sfxBus, 180, t, 0.07, "square", 0.08, 90); },
    strong: () => { const t = ctx.currentTime; hiss(sfxBus, t, 0.08, 0.25, 1500); tone(sfxBus, 260, t, 0.1, "square", 0.12, 120); },
    heal: () => { const t = ctx.currentTime; [76, 79, 83].forEach((m, k) => tone(sfxBus, midi(m), t + k * 0.05, 0.12, "triangle", 0.18)); },
    bomb: () => { const t = ctx.currentTime; hiss(sfxBus, t, 0.6, 0.5, 400, "lowpass"); tone(sfxBus, 90, t, 0.5, "triangle", 0.4, 30); },
    fuse: () => { const t = ctx.currentTime; hiss(sfxBus, t, 0.25, 0.06, 5000); },
    kill: () => { const t = ctx.currentTime; tone(sfxBus, 330, t, 0.12, "pulse", 0.12, 110); },
    gate: () => { const t = ctx.currentTime; tone(sfxBus, 70, t, 0.18, "triangle", 0.35, 40); hiss(sfxBus, t, 0.1, 0.15, 600, "lowpass"); },
    eagle: () => { const t = ctx.currentTime; tone(sfxBus, 1800, t, 0.35, "sine", 0.1, 1100); tone(sfxBus, 1600, t + 0.3, 0.4, "sine", 0.08, 900); },
    horn: () => { const t = ctx.currentTime; tone(sfxBus, 110, t, 0.6, "sawtooth", 0.12, 98); },
    select: () => { const t = ctx.currentTime; tone(sfxBus, 880, t, 0.04, "pulse", 0.1); },
    error: () => { const t = ctx.currentTime; tone(sfxBus, 160, t, 0.12, "square", 0.12); },
    remove: () => { const t = ctx.currentTime; tone(sfxBus, 520, t, 0.1, "pulse", 0.12, 260); }
  };
  function sfx(name) {
    if (!ctx || volume.sfx <= 0.01 || !SFX[name]) return;
    SFX[name]();
  }
  // short original stingers
  function jingle(kind) {
    if (!ctx) return;
    play(null);
    const t = ctx.currentTime + 0.05;
    const notes = kind === "victoire"
      ? [["C4", 0, 1], ["E4", 1, 1], ["G4", 2, 1], ["C5", 3, 1], ["E5", 4, 1], ["G5", 5, 1], ["C6", 6, 6], ["G5", 6, 6], ["E5", 6, 6]]
      : [["A4", 0, 2], ["F4", 2, 2], ["D4", 4, 2], ["E4", 6, 2], ["A3", 8, 6]];
    const e = kind === "victoire" ? 0.09 : 0.2;
    notes.forEach(([nm, at, len]) => tone(sfxBus, midi(n(nm)), t + at * e, len * e, kind === "victoire" ? "pulse" : "triangle", 0.2));
    if (kind === "victoire") tone(sfxBus, midi(n("C3")), t + 6 * e, 6 * e, "triangle", 0.3);
  }

  return { play, unlock, sfx, jingle, applyVolume, get theme() { return theme; } };
})();
