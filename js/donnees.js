"use strict";

/*
 * Data of Castrum Aquilae: board, units, enemies, counters, campaign, story texts.
 * No DOM here: this file is also loaded by outils/simuler.js under Node.
 */

const VERSION_JEU = "1.0.0";
const SAVE_KEY = "castrum_aquilae_save";

// ----- Board: 9 columns, 14 rows, enemies come from the top, the Sanctuary gate is at the bottom -----
// # rock, W rampart, E enemy passage, S sanctuary wall, G sanctuary gate, . open ground
const COLS = 9;
const ROWS = 14;
const MAP = [
  "#E##E##E#",
  ".........",
  ".#.....#.",
  ".........",
  "..#...#..",
  "W.WW.WW.W",
  ".........",
  ".........",
  "#.......#",
  ".........",
  ".........",
  ".........",
  "...#.#...",
  "SSSSGSSSS"
];
const GATE = { x: 4.5, y: 13.5 };
const ENTRANCES = [1, 4, 7];
const PLACE_LINE_START = 9;   // first row where recruits may be placed (rows 9 to 12)
const PLACE_LINE_TOP = 3;     // the line never rises above this row
const MAX_UNITS = 20;
const TIERS = [
  { name: "Esplanade haute", from: 0, to: 4 },
  { name: "Remparts", from: 5, to: 8 },
  { name: "Sanctuaire", from: 9, to: 13 }
];

function tileAt(c, r) {
  if (c < 0 || r < 0 || c >= COLS || r >= ROWS) return "#";
  return MAP[r][c];
}
function isBlocked(c, r) {
  const t = tileAt(c, r);
  return t === "#" || t === "W" || t === "S";
}

// ----- Allied units. Base stats are those of the original mini game (HP, attack, range, cost) -----
// speed in cells per second, cd = seconds between two attacks
const UNITS = {
  fantassin:   { name: "Fantassin", orig: "Fighter", role: "Équilibré, sans faiblesse", hp: 200, atk: 30, rmin: 1, rmax: 1, cost: 400, speed: 0.62, cd: 1.3 },
  assaillant:  { name: "Assaillant", orig: "Attacker", role: "Rapide, bat les Molosses", hp: 180, atk: 25, rmin: 1, rmax: 1, cost: 420, speed: 0.9, cd: 1.05 },
  bouclier:    { name: "Bouclier", orig: "Defender", role: "Lent et puissant, bat les Pillards", hp: 220, atk: 35, rmin: 1, rmax: 1, cost: 440, speed: 0.45, cd: 1.5 },
  arbaletrier: { name: "Arbalétrier", orig: "Shooter", role: "Tire de loin, bat les Vouivres", hp: 160, atk: 20, rmin: 1, rmax: 3, cost: 520, speed: 0.55, cd: 1.3 },
  hospitalier: { name: "Hospitalier", orig: "Repairer", role: "Soigne les blessés (+10 PV)", hp: 160, atk: 10, rmin: 1, rmax: 1, cost: 480, speed: 0.6, cd: 1.4, heal: 10 },
  sapeur:      { name: "Sapeur", orig: "Worker", role: "Pose des bombes (ordre spécial)", hp: 140, atk: 15, rmin: 1, rmax: 1, cost: 400, speed: 0.6, cd: 1.4, bomb: true },
  etendard:    { name: "Porte-Étendard", orig: "adaptation", role: "Cohésion : +15 % de défense autour de lui", hp: 170, atk: 15, rmin: 1, rmax: 1, cost: 450, speed: 0.55, cd: 1.4, banner: true },
  frondeur:    { name: "Frondeur", orig: "Stoner", role: "Fixe, lance des pierres, ne touche pas les volants", hp: 100, atk: 20, rmin: 1, rmax: 4, cost: 480, speed: 0, cd: 1.6, fixed: true, noAir: true },
  catapulte:   { name: "Catapulte", orig: "Catapult", role: "Fixe, longue portée", hp: 100, atk: 18, rmin: 1, rmax: 5, cost: 480, speed: 0, cd: 1.9, fixed: true },
  trifrondeur: { name: "Trifrondeur", orig: "Tristoner", role: "Fixe, trois pierres à la fois, ne touche pas les volants", hp: 150, atk: 35, rmin: 1, rmax: 5, cost: 1000, speed: 0, cd: 1.7, fixed: true, noAir: true, tech: "trifrondeur" },
  catafeu:     { name: "Catapulte à feu", orig: "Fire Catapult", role: "Fixe, feu qui éclabousse", hp: 120, atk: 25, rmin: 1, rmax: 6, cost: 600, speed: 0, cd: 2.0, fixed: true, splash: 1.1, tech: "catafeu" }
};
const UNIT_ORDER = ["fantassin", "assaillant", "bouclier", "arbaletrier", "hospitalier", "sapeur", "etendard", "frondeur", "catapulte", "trifrondeur", "catafeu"];

// Technologies bought at the Arsenal (Tristoner and Fire Catapult are locked in the original too)
const TECHS = {
  trifrondeur: { name: "Plans du Trifrondeur", cost: 1500, act: 1, text: "Engin fixe lourd : trois pierres à la fois, portée 5." },
  catafeu: { name: "Secret du feu de poix", cost: 2000, act: 2, text: "Catapulte à feu : portée 6, le feu éclabousse les voisins." }
};

// ----- Enemies of the Consortium -----
const ENEMIES = {
  pillard:    { name: "Pillard", orig: "Barbarian", role: "Lance des haches (attaque indirecte)", hp: 170, atk: 22, range: 2.2, speed: 0.5, cd: 1.5, loot: 60 },
  molosse:    { name: "Molosse", orig: "Beast", role: "Bête puissante et rapide", hp: 230, atk: 30, range: 1, speed: 0.68, cd: 1.3, loot: 70 },
  vouivre:    { name: "Vouivre", orig: "Wyvern", role: "Volante, hors d'atteinte des frondes", hp: 150, atk: 24, range: 1, speed: 0.6, cd: 1.3, fly: true, loot: 70 },
  belier:     { name: "Bélier de siège", orig: "machine", role: "Machine lente qui bat la porte", hp: 420, atk: 26, range: 1, speed: 0.32, cd: 1.8, gateHit: 3, loot: 120 },
  commandeur: { name: "Commandeur Grandcor", orig: "Commander", role: "Chef du Consortium : s'il atteint la porte, duel au Donjon", hp: 2000, atk: 48, range: 1.2, speed: 0.3, cd: 1.6, boss: true, loot: 300 }
};

// Counter triangle of the original: Attacker > Beast, Barbarian > Attacker; Defender > Barbarian,
// Wyvern > Defender; Shooter > Wyvern, Beast > Shooter. Fighter is neutral.
const COUNTERS = {
  assaillant: { beats: "molosse", loses: "pillard" },
  bouclier: { beats: "pillard", loses: "vouivre" },
  arbaletrier: { beats: "vouivre", loses: "molosse" }
};
const COUNTER_BONUS = 1.6;   // damage dealt by the winner of the pair
const COUNTER_MALUS = 0.6;   // damage dealt by the loser of the pair

// What the enemy sends against a given allied unit type
const ENEMY_ANSWER = { assaillant: "pillard", bouclier: "vouivre", arbaletrier: "molosse" };

const DIFFICULTY = {
  facile:    { label: "Facile", hp: 0.88, atk: 0.92, count: 0.95, budget: 1.1, boss: 0.8, counterPick: 0.25, duel: 1.1 },
  normal:    { label: "Normal", hp: 1, atk: 1, count: 1, budget: 1, boss: 1, counterPick: 0.55, duel: 1 },
  difficile: { label: "Difficile", hp: 1.08, atk: 1.06, count: 1.08, budget: 0.92, boss: 1.12, counterPick: 0.8, duel: 0.95 }
};

const DONATIONS = [0, 500, 1000, 2000, 3000, 5000];
const SURVIVOR_BONUS = 200;
const BATTLE_LIMIT = 240;          // seconds: at four minutes night falls and the battle is judged
const COMMANDER_HP = [2000, 4000, 8000];   // as Grand Horn in the original, at the end of each act

// ----- Campaign: 12 battles in three acts of four -----
const ACTS = [
  { name: "Acte I", title: "La Garde des Contreforts", types: ["pillard", "molosse"] },
  { name: "Acte II", title: "Le Blocus", types: ["pillard", "molosse", "vouivre"] },
  { name: "Acte III", title: "L'Assaut de l'Arx", types: ["pillard", "molosse", "vouivre", "belier"] }
];

const BATTLES = [
  { name: "Le Sentier des Chèvres", dispatch: "Des éclaireurs du Consortium montent par le sentier des chèvres. Le conseil de l'Arx attend de voir ce que vaut son condottiere." },
  { name: "Les Molosses de la Combe", dispatch: "Le Consortium lâche ses bêtes dans la combe. Les Assaillants, rapides, sont faits pour elles." },
  { name: "La Corne du Col", dispatch: "Une corne sonne au col : les Pillards lancent leurs haches de loin. Opposez-leur les Boucliers." },
  { name: "Le Capitaine des Contreforts", dispatch: "Le Commandeur Grandcor en personne mène l'assaut sur les contreforts. Tenez la porte, ou affrontez-le au Donjon." },
  { name: "Le Blocus des Vallées", dispatch: "Les routes sont coupées, les guildes paient la solde. Chaque écu compte désormais." },
  { name: "Les Ailes Noires", dispatch: "Des Vouivres tournent au-dessus du nid de l'Aigle. Les frondes ne les atteignent pas : armez les Arbalétriers." },
  { name: "La Forge-Source", dispatch: "Le Consortium veut la vieille forge-source de la montagne. Elle ne doit pas tomber entre ses mains." },
  { name: "Le Retour de Grandcor", dispatch: "Grandcor revient, deux fois plus fort, pour briser le blocus. Le nid de l'Aigle tremble." },
  { name: "Les Machines de Siège", dispatch: "Des béliers montent la pente à la tombée du jour. Ils frappent la porte trois fois plus fort." },
  { name: "La Nuit des Trois Passages", dispatch: "L'ennemi pousse par les trois passages à la fois. Répartissez vos forces." },
  { name: "La Veille du Reliquaire", dispatch: "Les moines ont descendu le reliquaire au Sanctuaire. La dernière nuit commence." },
  { name: "L'Assaut de l'Arx", dispatch: "Le Consortium jette tout ce qu'il possède contre l'Arx. Grandcor marche en tête, plus terrible que jamais." }
];

// Items found on the battlefield after each victory (one per battle, small effects)
const ITEMS = [
  { id: "plume", name: "Plume d'aiglon", text: "+100 écus au budget de bataille.", budget: 100 },
  { id: "huile", name: "Fiole d'huile sainte", text: "Les Hospitaliers soignent +4 PV de plus.", heal: 4 },
  { id: "carreaux", name: "Carreaux trempés", text: "Arbalétriers +2 d'attaque.", atk: { arbaletrier: 2 } },
  { id: "pierre", name: "Pierre de la forge-source", text: "+150 écus au budget de bataille.", budget: 150 },
  { id: "corne", name: "Corne brisée de Grandcor", text: "Fantassins +2 d'attaque.", atk: { fantassin: 2 } },
  { id: "chapelet", name: "Chapelet du guetteur", text: "La porte du Sanctuaire +60 de solidité.", gate: 60 },
  { id: "fers", name: "Fers de Molosse", text: "Assaillants +2 d'attaque.", atk: { assaillant: 2 } },
  { id: "ecu", name: "Écu de la corporation des drapiers", text: "+200 écus au budget de bataille.", budget: 200 },
  { id: "poix", name: "Tonneau de poix", text: "Bombes des Sapeurs +30 de dégâts.", bomb: 30 },
  { id: "etoile", name: "Étoile du berger", text: "Boucliers +2 d'attaque.", atk: { bouclier: 2 } },
  { id: "cierge", name: "Cierge de la veille", text: "La porte du Sanctuaire +80 de solidité.", gate: 80 },
  { id: "relique", name: "La Grande Relique", text: "Le reliquaire de l'Arx, sauvé. Fin de la campagne.", budget: 0 }
];

// ----- Characters (original, written for the hall) -----
const HERO = { name: "Aurelio Montefalco", title: "condottiere", text: "Condottiere au manteau d'azur, ancien capitaine des milices de la vallée. Parle peu, compte juste, ne recule pas." };
const COMPANIONS = [
  { name: "Sœur Ildegarde", trait: "Patiente", text: "Hospitalière du Sanctuaire. Elle panse les blessés sous les flèches et ne perd jamais son calme." },
  { name: "Mastro Pietro", trait: "Bourru", text: "Maître sapeur des carrières. Il dit que la poudre est une prière qui fait du bruit." },
  { name: "l'abbé Benoît", trait: "De passage", text: "Il monte au Sanctuaire entre deux actes, bénit les remparts et donne toujours un bon conseil." }
];
const MOTTO = "Sub umbra alarum tuarum";
const MOTTO_FR = "À l'ombre de tes ailes (Psaume 16)";

const INTRO = [
  "Sur le mont des Aigles, un vieux sanctuaire garde le nid de l'Aigle de saint Jean et le reliquaire de l'Arx.",
  "Le Consortium, puissance marchande sans terre ni clocher, veut annexer la montagne, raser ses corporations et vider sa forge-source.",
  "Le conseil de l'Arx a vidé le trésor des métiers pour engager un condottiere : Aurelio Montefalco. À lui de lever les mercenaires et de tenir le mont.",
  "Chaque corps a sa place : les Assaillants courent sus aux bêtes, les Boucliers brisent les Pillards, les Arbalétriers abattent les Vouivres. Que chacun tienne son rang."
];

const ABBOT = [
  { before: 4, text: "Mon fils, le Consortium apprend. S'il voit trop de Boucliers, il enverra ses Vouivres. Variez vos corps, comme un corps a des membres variés." },
  { before: 8, text: "Les béliers ne craignent pas les flèches, mais le nombre. Placez un Porte-Étendard au milieu de trois corps différents : ils tiendront comme un seul homme." }
];

const ENDING = [
  "Grandcor est tombé au pied du Sanctuaire. Le Consortium redescend la pente sans un regard en arrière.",
  "Dans le nid, l'œuf de l'Aigle se fend : un aiglon salue le matin. Le reliquaire est sauvé.",
  "Les corporations reprennent leurs métiers, la forge-source se rallume pour les cloches et les socs. Chacun à sa place, le mont vit.",
  "Le condottiere refuse la statue qu'on lui offre. Il demande une messe pour les mercenaires tombés, puis reprend la route."
];

if (typeof module !== "undefined") module.exports = {};
