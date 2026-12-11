"use strict";

// Campaign progress, kept in this browser (and carried by the save code of the pause menu)
function defaultSave() {
  return { next: 0, tresor: 3000, items: [], techs: {}, wins: 0, bestAct: 0, done: false, introSeen: false, repaired: false };
}
let saveData = loadSave();

function loadSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return defaultSave();
    return Object.assign(defaultSave(), JSON.parse(raw));
  } catch (e) {
    return defaultSave();
  }
}
function persistSave() {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(saveData)); } catch (e) { /* private mode */ }
}
function eraseSave() {
  saveData = defaultSave();
  try { localStorage.removeItem(SAVE_KEY); } catch (e) { /* private mode */ }
}
