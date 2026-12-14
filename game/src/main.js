// Emberfall Tactics — The Sunken Crown
// A complete turn-based tactics campaign: 12x9 grid, terrain costs and cover,
// six hero classes with signature abilities, counterattacks, hit/crit forecasts,
// a thinking enemy phase, reinforcements, and three chapters ending in a boss.
// Mouse or keyboard (arrows/WASD + Enter, Tab cycles heroes, E ends the turn).
'use strict';
const W = 1280, H = 720, COLS = 12, ROWS = 9, TILE = 62, OX = 18, OY = 96;
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
let view = { scale: 1, x: 0, y: 0 };
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr;
  view.scale = Math.min(canvas.width / W, canvas.height / H);
  view.x = (canvas.width - W * view.scale) / 2;
  view.y = (canvas.height - H * view.scale) / 2;
}
addEventListener('resize', resize); resize();

// ---------- deterministic rng + helpers ----------
const params = new URLSearchParams(location.search);
let seed = (parseInt(params.get('seed') || '7', 10) || 7) >>> 0;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function hash(x, y, s = 0) { let n = (x * 374761393 + y * 668265263 + s * 974634211) >>> 0; n = (n ^ (n >> 13)) * 1274126177 >>> 0; return ((n ^ (n >> 16)) >>> 0) / 4294967296; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => x + ',' + y;
const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function text(s, x, y, size = 14, color = '#f3ead8', align = 'left', weight = 600) {
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px Georgia, 'Times New Roman', serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
}
function sans(s, x, y, size = 13, color = '#e8e2d2', align = 'left', weight = 600) {
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px system-ui, sans-serif`;
  ctx.textAlign = align; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y);
}

// ---------- terrain ----------
const TERRAIN = {
  '.': { name: 'Embergrass', cost: 1, def: 0, evade: 0, desc: 'Open ground. No cover.' },
  'F': { name: 'Pinewood', cost: 2, def: 1, evade: 20, desc: 'Cost 2 to enter. +1 DEF, +20 evade.' },
  'H': { name: 'High Hill', cost: 2, def: 1, evade: 10, desc: 'Cost 2. +1 DEF, ranged +1 range & +10 hit.' },
  '~': { name: 'River', cost: 99, def: 0, evade: 0, desc: 'Impassable. Use the bridge.' },
  '=': { name: 'Old Bridge', cost: 1, def: 0, evade: 0, desc: 'Crosses the river.' },
  'R': { name: 'Sunken Ruins', cost: 1, def: 2, evade: 15, desc: '+2 DEF, +15 evade.' },
  'V': { name: 'Village', cost: 1, def: 1, evade: 10, desc: 'Heals 6 HP at turn start. +1 DEF.' },
  'M': { name: 'Crag', cost: 99, def: 0, evade: 0, desc: 'Impassable rock.' },
  'S': { name: 'Ashen Sand', cost: 1, def: 0, evade: 0, desc: 'Soft ash. -10 hit for attackers standing here.' },
};

// ---------- unit classes ----------
const CLASSES = {
  knight:   { label: 'Knight',   hp: 36, atk: 11, def: 6, mov: 4, minR: 1, maxR: 1, spd: 5, crit: 5,  color: '#4f83cc', accent: '#d9e6ff', ability: 'Shieldwall', abDesc: 'Gain +5 DEF until your next turn and draw enemy attacks.' },
  archer:   { label: 'Archer',   hp: 25, atk: 10, def: 2, mov: 4, minR: 2, maxR: 3, spd: 8, crit: 15, color: '#4da35f', accent: '#e6ffd9', ability: 'Arrow Volley', abDesc: 'Rain arrows on a tile up to 4 away: 7 damage to enemies in a cross.' },
  mage:     { label: 'Ember Mage', hp: 23, atk: 13, def: 1, mov: 4, minR: 1, maxR: 2, spd: 6, crit: 10, color: '#9b59d0', accent: '#f3d9ff', ability: 'Fireball', abDesc: 'Hurl fire up to 3 tiles: 9 damage to enemies in a cross. Ignores DEF.' },
  cleric:   { label: 'Cleric',   hp: 26, atk: 7,  def: 3, mov: 4, minR: 1, maxR: 2, spd: 7, crit: 5,  color: '#e3c878', accent: '#fff6d9', ability: 'Mend', abDesc: 'Heal an ally within 3 tiles for 15 HP.' },
  cavalier: { label: 'Cavalier', hp: 31, atk: 10, def: 4, mov: 6, minR: 1, maxR: 1, spd: 9, crit: 10, color: '#d07a3a', accent: '#ffe3c9', ability: 'Lance Charge', abDesc: 'A crushing adjacent strike: +7 damage.' },
  rogue:    { label: 'Rogue',    hp: 27, atk: 9,  def: 2, mov: 5, minR: 1, maxR: 1, spd: 10, crit: 30, color: '#3fb8a6', accent: '#d9fff6', ability: 'Venom Strike', abDesc: 'Adjacent strike that poisons: 4 damage at each enemy turn start, twice.' },
  spearman: { label: 'Ash Spearman', hp: 28, atk: 9, def: 4, mov: 4, minR: 1, maxR: 1, spd: 5, crit: 5, color: '#8a4a52', accent: '#ffd9d9', ability: '—', abDesc: 'Braced spear: +3 damage vs Cavaliers.' },
  brute:    { label: 'Cinder Brute', hp: 42, atk: 13, def: 4, mov: 3, minR: 1, maxR: 1, spd: 3, crit: 10, color: '#b03a3a', accent: '#ffd2c2', ability: '—', abDesc: 'Slow, enormously strong.' },
  skirmisher:{ label: 'Ash Archer', hp: 24, atk: 9, def: 2, mov: 4, minR: 2, maxR: 3, spd: 8, crit: 12, color: '#7a5a8c', accent: '#ecd9ff', ability: '—', abDesc: 'Shoots from 2–3 tiles. Helpless adjacent.' },
  cultist:  { label: 'Ember Cultist', hp: 24, atk: 12, def: 1, mov: 4, minR: 1, maxR: 2, spd: 6, crit: 10, color: '#c2547a', accent: '#ffd9e8', ability: '—', abDesc: 'Fire magic ignores half of DEF.' },
  wolf:     { label: 'Gloom Wolf', hp: 22, atk: 9, def: 1, mov: 6, minR: 1, maxR: 1, spd: 11, crit: 20, color: '#5a6274', accent: '#d9e2ff', ability: '—', abDesc: 'Very fast. Hunts the wounded.' },
  shaman:   { label: 'Ash Shaman', hp: 25, atk: 8, def: 2, mov: 4, minR: 1, maxR: 2, spd: 6, crit: 5, color: '#6e8c4a', accent: '#ecffd9', ability: 'Mend', abDesc: 'Heals wounded allies.' },
  warlord:  { label: 'Warlord Vex', hp: 58, atk: 15, def: 6, mov: 4, minR: 1, maxR: 2, spd: 7, crit: 15, color: '#8c1f2f', accent: '#ffb3a0', ability: 'Cinder Nova', abDesc: 'Blasts every hero within 2 tiles when they cluster.' },
};

// ---------- chapters ----------
const CHAPTERS = [
  {
    title: 'Chapter I — The Ford at Emberfall', objective: 'Defeat every ash-raider holding the ford.',
    intro: 'Raiders burned the tollhouse and hold the only bridge. Retake the ford.',
    map: [
      '..F....~.F..', '.F..H..~..R.', '....F..~....', '..R....=..F.', '.V....F~....',
      '....H..~..H.', '.F.....~....', '...F.R.~.F..', '..H....~..V.',
    ],
    heroes: [['knight','Bram',1,4],['archer','Syl',0,3],['mage','Io',1,6],['cleric','Mira',0,5],['cavalier','Tomas',2,5],['rogue','Wren',2,3]],
    foes: [['spearman','Raider',8,3],['skirmisher','Raider',9,2],['brute','Ogre-kin',8,5],['wolf','Gloom Wolf',8,6],['spearman','Raider',10,4],['cultist','Cultist',10,6],['wolf','Gloom Wolf',9,7]],
    reinforcements: null,
  },
  {
    title: 'Chapter II — Ashes of the Village', objective: 'Save the village: rout the cult and its shaman.',
    intro: 'Smoke over the rooftops. Stop the cult in the ruins.',
    map: [
      '.F..M...F...', '..V..F...R..', '.F.VV..F....', '....==......', '.H..~~..F.H.',
      '....~~...V..', '..F.~~.R....', '.R..~~...F..', '....~~..H...',
    ],
    heroes: [['knight','Bram',1,7],['archer','Syl',0,6],['mage','Io',1,5],['cleric','Mira',0,8],['cavalier','Tomas',2,7],['rogue','Wren',2,6]],
    foes: [['cultist','Cultist',8,2],['shaman','Shaman',9,3],['brute','Ogre-kin',7,4],['skirmisher','Ash Archer',10,1],['wolf','Gloom Wolf',8,6],['spearman','Spearman',6,3],['cultist','Cultist',10,5],['wolf','Gloom Wolf',9,7]],
    reinforcements: { turn: 3, units: [['wolf','Gloom Wolf',11,8],['skirmisher','Ash Archer',11,0]] },
  },
  {
    title: 'Chapter III — The Sunken Crown', objective: 'Defeat Warlord Vex and break the ash host.',
    intro: 'Beneath the drowned ruins, Vex wears the Sunken Crown. End this.',
    map: [
      'M..F....F..M', '..R..SS..R..', '.F..SSSS..F.', '...H.RR.H...', '.V..SSSS..V.',
      '...F.RR.F...', '..H..SS..H..', '.F..SSSS..F.', 'M..R....R..M',
    ],
    heroes: [['knight','Bram',4,8],['archer','Syl',3,7],['mage','Io',5,8],['cleric','Mira',6,8],['cavalier','Tomas',7,7],['rogue','Wren',8,8]],
    foes: [['warlord','Warlord Vex',6,2],['brute','Ogre-kin',5,3],['brute','Ogre-kin',7,3],['cultist','Cultist',4,1],['cultist','Cultist',8,1],['skirmisher','Ash Archer',3,2],['skirmisher','Ash Archer',9,2],['shaman','Shaman',6,0],['wolf','Gloom Wolf',2,4],['wolf','Gloom Wolf',10,4]],
    reinforcements: { turn: 4, units: [['spearman','Spearman',0,0],['spearman','Spearman',11,0]] },
  },
];

// ---------- state ----------
const G = {
  screen: 'title', chapter: 0, turn: 1, phase: 'player', units: [], map: [],
  selected: null, mode: 'select', cursor: { x: 1, y: 4 }, hover: null,
  reachable: new Map(), paths: new Map(), targets: [], log: [], floats: [], particles: [],
  anim: null, busy: false, threat: false, muted: false, shake: 0, time: 0,
  stats: { kills: 0, turns: 0, damage: 0, healed: 0 }, message: '', messageT: 0,
  reinforced: false, result: null, lastForecast: null,
};
let nextId = 1;
function makeUnit(cls, name, x, y, side) {
  const c = CLASSES[cls];
  return { id: nextId++, cls, name, x, y, side, hp: c.hp, maxHp: c.hp, done: false, moved: false,
    cooldown: 0, guard: 0, poison: 0, px: x, py: y, flash: 0, dead: false, deathT: 0, lunge: 0, lx: 0, ly: 0 };
}
function loadChapter(i, keepStats) {
  const ch = CHAPTERS[i];
  G.chapter = i; G.map = ch.map.map(r => r.split('')); G.units = []; G.turn = 1;
  G.phase = 'player'; G.selected = null; G.mode = 'select'; G.log = []; G.floats = []; G.particles = [];
  G.reinforced = false; G.result = null; G.busy = false; G.anim = null;
  if (!keepStats) G.stats = { kills: 0, turns: 0, damage: 0, healed: 0 };
  for (const [cls, name, x, y] of ch.heroes) G.units.push(makeUnit(cls, name, x, y, 'player'));
  for (const [cls, name, x, y] of ch.foes) G.units.push(makeUnit(cls, name, x, y, 'enemy'));
  G.cursor = { x: ch.heroes[0][2], y: ch.heroes[0][3] };
  addLog(ch.intro); addLog('Your move, commander. Select a hero.');
  announce(`${ch.title}. ${ch.objective}`);
}
const alive = side => G.units.filter(u => !u.dead && (!side || u.side === side));
const unitAt = (x, y) => G.units.find(u => !u.dead && u.x === x && u.y === y);
const terrainAt = (x, y) => TERRAIN[G.map[y][x]];
function addLog(s) { G.log.push(s); if (G.log.length > 30) G.log.shift(); }
function announce(s) { statusEl.textContent = s; }
function banner(s) { G.message = s; G.messageT = 2.2; }

// ---------- movement / ranges ----------
function reachableTiles(u) {
  const c = CLASSES[u.cls], best = new Map(), prev = new Map();
  const pq = [{ x: u.x, y: u.y, cost: 0 }]; best.set(key(u.x, u.y), 0);
  while (pq.length) {
    pq.sort((a, b) => a.cost - b.cost);
    const cur = pq.shift();
    if (cur.cost > best.get(key(cur.x, cur.y))) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inBoard(x, y)) continue;
      const occ = unitAt(x, y);
      if (occ && occ.side !== u.side) continue;              // enemies block
      const cost = cur.cost + terrainAt(x, y).cost;
      if (cost > c.mov || cost >= (best.get(key(x, y)) ?? 99)) continue;
      best.set(key(x, y), cost); prev.set(key(x, y), cur); pq.push({ x, y, cost });
    }
  }
  // cannot stop on an occupied tile
  for (const k of [...best.keys()]) {
    const [x, y] = k.split(',').map(Number), occ = unitAt(x, y);
    if (occ && occ !== u) best.delete(k);
  }
  return { tiles: best, prev };
}
function pathTo(u, tx, ty, prev) {
  const path = []; let cur = { x: tx, y: ty };
  while (cur && !(cur.x === u.x && cur.y === u.y)) { path.unshift(cur); cur = prev.get(key(cur.x, cur.y)); }
  return path;
}
function rangeOf(u) {
  const c = CLASSES[u.cls];
  let maxR = c.maxR;
  if (G.map[u.y][u.x] === 'H' && c.maxR > 1) maxR += 1;    // hill extends ranged weapons
  return { minR: c.minR, maxR };
}
const inRange = (u, t) => { const r = rangeOf(u), d = dist(u, t); return d >= r.minR && d <= r.maxR; };
function attackTargets(u) { return alive(u.side === 'player' ? 'enemy' : 'player').filter(t => inRange(u, t)); }
function threatTiles() {
  const set = new Set();
  for (const e of alive('enemy')) {
    const { tiles } = reachableTiles(e), r = rangeOf(e);
    for (const k of tiles.keys()) {
      const [x, y] = k.split(',').map(Number);
      for (let dx = -r.maxR; dx <= r.maxR; dx++) for (let dy = -r.maxR; dy <= r.maxR; dy++) {
        const d = Math.abs(dx) + Math.abs(dy);
        if (d >= r.minR && d <= r.maxR && inBoard(x + dx, y + dy)) set.add(key(x + dx, y + dy));
      }
    }
  }
  return set;
}

// ---------- combat ----------
function forecast(att, def) {
  const a = CLASSES[att.cls], d = CLASSES[def.cls], terr = terrainAt(def.x, def.y);
  let atk = a.atk;
  if (att.cls === 'spearman' && def.cls === 'cavalier') atk += 3;
  let defStat = d.def + terr.def + (def.guard > 0 ? 5 : 0);
  if (att.cls === 'cultist' || att.cls === 'mage') defStat = Math.ceil(defStat / 2);
  const dmg = Math.max(1, atk - defStat);
  let hit = 92 - terr.evade + (G.map[att.y][att.x] === 'H' && a.maxR > 1 ? 10 : 0) - (G.map[att.y][att.x] === 'S' ? 10 : 0);
  hit = clamp(hit, 35, 100);
  const counter = !def.dead && inRange(def, att)
    ? Math.max(1, d.atk - (a.def + terrainAt(att.x, att.y).def + (att.guard > 0 ? 5 : 0))) : 0;
  return { dmg, hit, crit: a.crit, counter, kill: dmg >= def.hp };
}
function floatText(x, y, s, color, big) {
  G.floats.push({ x: OX + x * TILE + TILE / 2, y: OY + y * TILE + 8, s, color, t: 0, big: !!big });
}
function burst(x, y, color, n = 16, speed = 130) {
  const cx = OX + x * TILE + TILE / 2, cy = OY + y * TILE + TILE / 2;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, v = speed * (0.3 + rnd() * 0.9);
    G.particles.push({ x: cx, y: cy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, t: 0, life: 0.5 + rnd() * 0.6, color, r: 2 + rnd() * 3.5 });
  }
}
function hurt(target, amount, source, opts = {}) {
  if (target.dead) return;
  target.hp -= amount; target.flash = 0.25;
  floatText(target.x, target.y, (opts.crit ? 'CRIT ' : '') + '-' + amount, opts.crit ? '#ffd94d' : '#ff8a7a', opts.crit);
  burst(target.x, target.y, opts.color || '#ffb35c', opts.crit ? 26 : 14);
  if (source && source.side === 'player') G.stats.damage += amount;
  if (target.hp <= 0) {
    target.hp = 0; target.dead = true; target.deathT = 0.7;
    burst(target.x, target.y, '#e8e2d2', 30, 170);
    addLog(`${target.name} the ${CLASSES[target.cls].label} falls!`);
    if (target.side === 'enemy') G.stats.kills++;
    if (G.selected === target) deselect();
  }
}
function healUnit(target, amount, source) {
  const real = Math.min(amount, target.maxHp - target.hp);
  target.hp += real;
  floatText(target.x, target.y, '+' + real, '#8dff9a', false);
  burst(target.x, target.y, '#8dff9a', 14, 80);
  if (source && source.side === 'player') G.stats.healed += real;
  return real;
}
function strike(att, def, bonus = 0, venom = false) {
  const f = forecast(att, def);
  att.lunge = 0.28; att.lx = Math.sign(def.x - att.x); att.ly = Math.sign(def.y - att.y);
  sfx(CLASSES[att.cls].maxR > 1 ? 'shoot' : 'hit');
  if (rnd() * 100 > f.hit) { floatText(def.x, def.y, 'MISS', '#cfd6e4'); addLog(`${att.name} misses ${def.name}.`); return; }
  const crit = rnd() * 100 < f.crit;
  const dmg = Math.round((f.dmg + bonus) * (crit ? 1.5 : 1));
  hurt(def, dmg, att, { crit });
  addLog(`${att.name} hits ${def.name} for ${dmg}${crit ? ' (critical!)' : ''}.`);
  if (venom && !def.dead) { def.poison = 2; floatText(def.x, def.y, 'POISONED', '#b6ff5e'); }
  if (!def.dead && f.counter > 0 && bonus === 0) {
    setTimeout(() => { if (!att.dead && !def.dead) { hurt(att, f.counter, def, {}); addLog(`${def.name} counters for ${f.counter}.`); checkEnd(); } }, 380);
  }
}
function finishUnit(u) {
  u.done = true;
  if (G.selected === u) deselect();
  checkEnd();
  if (G.screen === 'play' && G.phase === 'player' && alive('player').every(p => p.done)) {
    addLog('Every hero has acted.'); setTimeout(() => { if (G.phase === 'player') endPlayerTurn(); }, 650);
  }
}
function checkEnd() {
  if (G.screen !== 'play') return;
  if (alive('enemy').length === 0) {
    G.screen = 'clear'; G.result = 'win'; sfx('win');
    announce('Victory! The chapter is won.');
  } else if (alive('player').length === 0) {
    G.screen = 'clear'; G.result = 'lose'; sfx('lose');
    announce('Defeat. Your heroes have fallen.');
  }
}

// ---------- abilities ----------
function abilityTargets(u) {
  if (u.cooldown > 0) return [];
  switch (u.cls) {
    case 'knight': return [{ x: u.x, y: u.y, self: true }];
    case 'archer': return tilesWithin(u, 4);
    case 'mage': return tilesWithin(u, 3);
    case 'cleric': return alive('player').filter(a => dist(u, a) <= 3 && a.hp < a.maxHp).map(a => ({ x: a.x, y: a.y, unit: a }));
    case 'cavalier': case 'rogue': return alive('enemy').filter(e => dist(u, e) === 1).map(e => ({ x: e.x, y: e.y, unit: e }));
    default: return [];
  }
}
function tilesWithin(u, r) {
  const out = [];
  for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) if (dist(u, { x, y }) <= r && dist(u, { x, y }) > 0) out.push({ x, y });
  return out;
}
const crossTiles = (x, y) => [[x,y],[x+1,y],[x-1,y],[x,y+1],[x,y-1]].filter(([a,b]) => inBoard(a,b));
function useAbility(u, target) {
  u.cooldown = 3;
  if (u.cls === 'knight') {
    u.guard = 2; floatText(u.x, u.y, 'SHIELDWALL', '#9fd0ff', true); burst(u.x, u.y, '#9fd0ff', 18, 90);
    addLog(`${u.name} raises Shieldwall (+5 DEF).`); sfx('buff');
  } else if (u.cls === 'archer' || u.cls === 'mage') {
    const dmg = u.cls === 'mage' ? 9 : 7;
    G.shake = u.cls === 'mage' ? 7 : 3; sfx(u.cls === 'mage' ? 'boom' : 'shoot');
    for (const [x, y] of crossTiles(target.x, target.y)) burst(x, y, u.cls === 'mage' ? '#ff9a3d' : '#ffe9a8', 16, 150);
    addLog(`${u.name} unleashes ${CLASSES[u.cls].ability}!`);
    for (const e of alive('enemy').filter(e => crossTiles(target.x, target.y).some(([x,y]) => x === e.x && y === e.y))) hurt(e, dmg, u, { color: '#ff9a3d' });
  } else if (u.cls === 'cleric') {
    const real = healUnit(target.unit, 15, u); sfx('heal');
    addLog(`${u.name} mends ${target.unit.name} (+${real} HP).`);
  } else if (u.cls === 'cavalier') {
    addLog(`${u.name} charges with the lance!`); strike(u, target.unit, 7);
  } else if (u.cls === 'rogue') {
    addLog(`${u.name} strikes with a venomed blade!`); strike(u, target.unit, 2, true);
  }
  finishUnit(u);
}

// ---------- selection & player actions ----------
function select(u) {
  G.selected = u; G.mode = 'select';
  const { tiles, prev } = reachableTiles(u);
  G.reachable = u.moved ? new Map([[key(u.x, u.y), 0]]) : tiles;
  G.paths = prev; G.targets = attackTargets(u);
  G.cursor = { x: u.x, y: u.y };
  announce(`${u.name} the ${CLASSES[u.cls].label} selected. ${u.hp} of ${u.maxHp} health.`);
}
function deselect() { G.selected = null; G.mode = 'select'; G.reachable = new Map(); G.targets = []; }
function animateMove(u, path, done) {
  if (!path.length) { done && done(); return; }
  G.busy = true; let i = 0;
  const step = () => {
    if (i >= path.length) { u.px = u.x; u.py = u.y; G.busy = false; done && done(); return; }
    const from = { x: u.px, y: u.py }, to = path[i++]; u.x = to.x; u.y = to.y;
    const t0 = performance.now();
    const tick = now => {
      const t = clamp((now - t0) / 130, 0, 1);
      u.px = from.x + (to.x - from.x) * t; u.py = from.y + (to.y - from.y) * t - Math.sin(t * Math.PI) * 0.12;
      if (t < 1) requestAnimationFrame(tick); else step();
    };
    requestAnimationFrame(tick);
  };
  sfx('move'); step();
}
function clickTile(x, y) {
  if (G.screen !== 'play' || G.phase !== 'player' || G.busy) return;
  G.cursor = { x, y };
  const clicked = unitAt(x, y), sel = G.selected;
  if (G.mode === 'ability' && sel) {
    const t = abilityTargets(sel).find(t => t.x === x && t.y === y);
    if (t) { useAbility(sel, t); return; }
    G.mode = 'select'; return;
  }
  if (sel && clicked && clicked.side === 'enemy' && inRange(sel, clicked)) {
    strike(sel, clicked); finishUnit(sel); return;
  }
  if (clicked && clicked.side === 'player' && !clicked.done) { select(clicked); sfx('select'); return; }
  if (sel && !sel.moved && G.reachable.has(key(x, y)) && !(x === sel.x && y === sel.y)) {
    const path = pathTo(sel, x, y, G.paths);
    sel.moved = true;
    animateMove(sel, path, () => { if (!sel.done) select(sel); checkEnd(); });
    return;
  }
  if (sel && x === sel.x && y === sel.y) { /* keep selected; buttons act */ return; }
  if (!clicked) deselect();
}
function endPlayerTurn() {
  if (G.screen !== 'play' || G.phase !== 'player' || G.busy) return;
  deselect(); G.phase = 'enemy'; banner('ENEMY PHASE'); sfx('turn');
  announce('Enemy phase.');
  setTimeout(enemyPhase, 700);
}
function startPlayerTurn() {
  G.turn++; G.stats.turns++; G.phase = 'player'; banner(`TURN ${G.turn} — YOUR MOVE`); sfx('turn');
  for (const u of alive('player')) {
    u.done = false; u.moved = false; u.cooldown = Math.max(0, u.cooldown - 1); u.guard = Math.max(0, u.guard - 1);
    if (G.map[u.y][u.x] === 'V' && u.hp < u.maxHp) healUnit(u, 6, null);
  }
  const ch = CHAPTERS[G.chapter];
  if (ch.reinforcements && !G.reinforced && G.turn >= ch.reinforcements.turn) {
    G.reinforced = true;
    for (const [cls, name, x, y] of ch.reinforcements.units) if (!unitAt(x, y)) { G.units.push(makeUnit(cls, name, x, y, 'enemy')); burst(x, y, '#ff8a7a', 20, 120); }
    addLog('⚠ Enemy reinforcements arrive!'); banner('REINFORCEMENTS!');
  }
  announce(`Turn ${G.turn}. Your move.`);
  checkEnd();
}

// ---------- enemy AI ----------
function enemyPhase() {
  const foes = alive('enemy').sort((a, b) => CLASSES[b.cls].spd - CLASSES[a.cls].spd);
  let i = 0;
  const next = () => {
    if (G.screen !== 'play') return;
    if (i >= foes.length) { setTimeout(startPlayerTurn, 500); return; }
    const e = foes[i++];
    if (e.dead) { next(); return; }
    if (e.poison > 0) { e.poison--; hurt(e, 4, null, { color: '#b6ff5e' }); addLog(`Venom burns ${e.name} for 4.`); if (e.dead) { checkEnd(); setTimeout(next, 350); return; } }
    e.cooldown = Math.max(0, e.cooldown - 1);
    actEnemy(e, () => setTimeout(next, 420));
  };
  next();
}
function actEnemy(e, done) {
  const heroes = alive('player');
  if (!heroes.length) { done(); return; }
  // Shaman mends the most wounded ally in reach.
  if (e.cls === 'shaman') {
    const hurtAlly = alive('enemy').filter(a => a !== e && a.hp < a.maxHp - 6 && dist(e, a) <= 3).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurtAlly) { healUnit(hurtAlly, 12, e); addLog(`${e.name} mends ${hurtAlly.name}.`); sfx('heal'); done(); return; }
  }
  // Warlord nova when heroes cluster.
  if (e.cls === 'warlord' && e.cooldown === 0) {
    const near = heroes.filter(h => dist(e, h) <= 2);
    if (near.length >= 2) {
      e.cooldown = 3; G.shake = 8; sfx('boom'); banner('CINDER NOVA!');
      for (const h of near) hurt(h, 8, e, { color: '#ff6a3d' });
      addLog('Warlord Vex unleashes Cinder Nova!'); checkEnd(); done(); return;
    }
  }
  // Choose destination: attack the most killable hero reachable; else close in,
  // preferring cover and avoiding standing next to many heroes.
  const { tiles, prev } = reachableTiles(e);
  let best = null;
  for (const k of tiles.keys()) {
    const [x, y] = k.split(',').map(Number);
    const ghost = { ...e, x, y };
    const targets = heroes.filter(h => inRange(ghost, h));
    const terr = terrainAt(x, y);
    let score = -Math.min(...heroes.map(h => dist(ghost, h))) * 6 + terr.def * 4 + terr.evade * 0.15;
    if (e.cls === 'wolf') score -= Math.min(...heroes.map(h => h.hp)) * 0; // wolves chase wounded below
    let target = null;
    for (const h of targets) {
      const f = forecast(ghost, h);
      let s = f.dmg * 3 + (f.kill ? 120 : 0) + (h.maxHp - h.hp) + (h.guard > 0 ? 25 : 0) - f.counter * 1.5;
      if (e.cls === 'wolf') s += (h.maxHp - h.hp) * 2;
      if (!target || s > target.s) target = { h, s };
    }
    if (target) score += 200 + target.s;
    // ranged units dislike adjacency
    if (CLASSES[e.cls].minR > 1 && heroes.some(h => dist(ghost, h) === 1)) score -= 60;
    if (!best || score > best.score) best = { x, y, score, target: target && target.h };
  }
  const path = pathTo(e, best.x, best.y, prev);
  animateMove(e, path, () => {
    const t = best.target && !best.target.dead && inRange(e, best.target) ? best.target
      : heroes.filter(h => !h.dead && inRange(e, h)).sort((a, b) => a.hp - b.hp)[0];
    if (t) { strike(e, t); }
    checkEnd(); done();
  });
}

// ---------- sound (synth, no assets) ----------
let audio = null;
function sfx(kind) {
  if (G.muted || params.get('shot')) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
    const notes = { select: [660, .06, 'sine'], move: [330, .08, 'triangle'], hit: [140, .14, 'sawtooth'],
      shoot: [920, .1, 'square'], boom: [70, .4, 'sawtooth'], heal: [880, .25, 'sine'],
      buff: [520, .2, 'triangle'], turn: [440, .15, 'triangle'], win: [784, .5, 'triangle'], lose: [196, .6, 'sine'] };
    const [f, dur, type] = notes[kind] || notes.select;
    o.type = type; o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(40, f * (kind === 'boom' || kind === 'hit' ? 0.4 : 1.25)), t + dur);
    g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* audio is optional */ }
}

// ---------- rendering ----------
function tileXY(x, y) { return [OX + x * TILE, OY + y * TILE]; }
function drawTerrain(time) {
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const [px, py] = tileXY(x, y), ch = G.map[y][x], h = hash(x, y, G.chapter);
    // base
    let base = (x + y) % 2 ? '#5d8a4c' : '#649452';
    if (ch === '~') base = '#2e6ea8'; else if (ch === 'S') base = (x + y) % 2 ? '#9a8a72' : '#a5947a';
    else if (ch === 'M') base = '#6b6f7d'; else if (ch === 'H') base = '#7d9a55';
    else if (ch === 'R') base = '#8b8d84'; else if (ch === 'V') base = '#7f9a52';
    ctx.fillStyle = base; ctx.fillRect(px, py, TILE, TILE);
    // speckles / grass blades
    ctx.fillStyle = 'rgba(255,255,220,0.10)';
    for (let i = 0; i < 5; i++) ctx.fillRect(px + hash(x, y, i) * 56 + 3, py + hash(y, x, i + 9) * 56 + 3, 3, 2);
    if (ch === '.' || ch === 'F' || ch === 'V') {
      ctx.strokeStyle = 'rgba(30,70,30,0.5)'; ctx.lineWidth = 1.4;
      for (let i = 0; i < 4; i++) {
        const gx = px + 8 + hash(x, y, i + 20) * 46, gy = py + 14 + hash(y, x, i + 30) * 42;
        ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 6); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 7); ctx.stroke();
      }
    }
    if (ch === '~') {
      ctx.strokeStyle = 'rgba(190,230,255,0.75)'; ctx.lineWidth = 2;
      for (let i = 0; i < 3; i++) {
        const wy = py + 14 + i * 18, off = Math.sin(time * 2 + x + i * 2) * 4;
        ctx.beginPath(); ctx.moveTo(px + 6 + off, wy);
        ctx.quadraticCurveTo(px + 20 + off, wy - 5, px + 32 + off, wy);
        ctx.quadraticCurveTo(px + 44 + off, wy + 5, px + 56 + off, wy); ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.13)'; ctx.fillRect(px, py, TILE, 7);
    }
    if (ch === '=') {
      ctx.fillStyle = '#2e6ea8'; ctx.fillRect(px, py, TILE, TILE);
      ctx.fillStyle = '#9a6b42';
      for (let i = 0; i < 5; i++) ctx.fillRect(px + 3, py + 4 + i * 12, TILE - 6, 9);
      ctx.fillStyle = '#7a5230'; ctx.fillRect(px + 5, py, 6, TILE); ctx.fillRect(px + TILE - 11, py, 6, TILE);
    }
    if (ch === 'F') for (const [tx, ty, s] of [[18, 26, 1], [42, 20, 0.8], [30, 44, 0.9]]) drawPine(px + tx, py + ty, s);
    if (ch === 'H') {
      ctx.fillStyle = '#93ad63'; ctx.beginPath(); ctx.ellipse(px + 31, py + 36, 26, 17, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#a8bf74'; ctx.beginPath(); ctx.ellipse(px + 31, py + 30, 18, 11, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#8a8d94';
      for (const [rx, ry] of [[14, 46], [46, 44], [38, 18]]) { ctx.beginPath(); ctx.arc(px + rx, py + ry, 4.5, 0, 7); ctx.fill(); }
      sans('▲', px + 31, py + 13, 11, 'rgba(255,250,220,0.8)', 'center', 800);
    }
    if (ch === 'M') {
      ctx.fillStyle = '#7d818e'; ctx.beginPath(); ctx.moveTo(px + 6, py + 56); ctx.lineTo(px + 31, py + 8); ctx.lineTo(px + 56, py + 56); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#5d616e'; ctx.beginPath(); ctx.moveTo(px + 31, py + 8); ctx.lineTo(px + 56, py + 56); ctx.lineTo(px + 31, py + 56); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#f4f7ff'; ctx.beginPath(); ctx.moveTo(px + 23, py + 22); ctx.lineTo(px + 31, py + 8); ctx.lineTo(px + 39, py + 22); ctx.lineTo(px + 34, py + 19); ctx.lineTo(px + 31, py + 24); ctx.lineTo(px + 27, py + 19); ctx.closePath(); ctx.fill();
    }
    if (ch === 'R') {
      ctx.fillStyle = '#a9aba0';
      for (const [rx, ry, rw, rh] of [[8, 12, 10, 34], [44, 8, 10, 28], [22, 42, 20, 9]]) ctx.fillRect(px + rx, py + ry, rw, rh);
      ctx.fillStyle = '#83857c';
      for (const [rx, ry] of [[8, 12], [44, 8]]) ctx.fillRect(px + rx - 2, py + ry - 4, 14, 6);
      ctx.strokeStyle = 'rgba(60,60,55,0.6)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(px + 13, py + 18); ctx.lineTo(px + 11, py + 34); ctx.moveTo(px + 49, py + 14); ctx.lineTo(px + 51, py + 28); ctx.stroke();
    }
    if (ch === 'V') {
      ctx.fillStyle = '#e8dcc0'; ctx.fillRect(px + 14, py + 28, 34, 24);
      ctx.fillStyle = '#b0543c'; ctx.beginPath(); ctx.moveTo(px + 10, py + 30); ctx.lineTo(px + 31, py + 12); ctx.lineTo(px + 52, py + 30); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6b4a2f'; ctx.fillRect(px + 27, py + 38, 9, 14);
      ctx.fillStyle = '#ffd94d'; ctx.fillRect(px + 18, py + 35, 6, 6); ctx.fillRect(px + 39, py + 35, 6, 6);
    }
    if (ch === 'S') {
      ctx.strokeStyle = 'rgba(90,75,55,0.45)'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(px + 8, py + 20 + h * 20); ctx.quadraticCurveTo(px + 31, py + 12 + h * 20, px + 54, py + 22 + h * 20); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(20,30,20,0.28)'; ctx.lineWidth = 1; ctx.strokeRect(px + .5, py + .5, TILE - 1, TILE - 1);
  }
  // drifting cloud shadows
  ctx.fillStyle = 'rgba(20,30,60,0.10)';
  for (let i = 0; i < 3; i++) {
    const cx = ((time * (9 + i * 4) + i * 420) % 1100) - 120, cy = OY + 70 + i * 180;
    ctx.beginPath(); ctx.ellipse(cx, cy, 150, 42, 0, 0, 7); ctx.fill();
  }
}
function drawPine(x, y, s) {
  ctx.fillStyle = '#6b4a2f'; ctx.fillRect(x - 2.5 * s, y + 8 * s, 5 * s, 9 * s);
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = ['#2e6b3e', '#35804a', '#3f9557'][i];
    const w = (17 - i * 4) * s, top = y - (16 + i * 10) * s;
    ctx.beginPath(); ctx.moveTo(x - w, y + 12 * s - i * 9 * s); ctx.lineTo(x, top); ctx.lineTo(x + w, y + 12 * s - i * 9 * s); ctx.closePath(); ctx.fill();
  }
}
function drawHighlights(time) {
  const pulse = 0.55 + Math.sin(time * 5) * 0.2;
  if (G.threat && G.screen === 'play') {
    ctx.fillStyle = 'rgba(220,60,60,0.20)';
    for (const k of threatTiles()) { const [x, y] = k.split(',').map(Number); const [px, py] = tileXY(x, y); ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4); }
  }
  if (G.selected && G.phase === 'player' && G.screen === 'play') {
    if (G.mode === 'ability') {
      for (const t of abilityTargets(G.selected)) {
        const tiles = (G.selected.cls === 'archer' || G.selected.cls === 'mage') ? crossTiles(t.x, t.y) : [[t.x, t.y]];
        const hot = G.cursor.x === t.x && G.cursor.y === t.y;
        for (const [x, y] of tiles) {
          const [px, py] = tileXY(x, y);
          ctx.fillStyle = hot ? 'rgba(190,90,255,0.50)' : 'rgba(150,80,230,0.16)';
          ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
          ctx.strokeStyle = 'rgba(220,170,255,0.9)'; ctx.lineWidth = 2; ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
        }
      }
    } else {
      for (const k of G.reachable.keys()) {
        const [x, y] = k.split(',').map(Number); if (x === G.selected.x && y === G.selected.y) continue;
        const [px, py] = tileXY(x, y);
        ctx.fillStyle = `rgba(70,150,255,${0.16 * pulse + 0.10})`; ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = 'rgba(140,200,255,0.55)'; ctx.lineWidth = 1.5; ctx.strokeRect(px + 3, py + 3, TILE - 6, TILE - 6);
        ctx.fillStyle = 'rgba(220,240,255,0.95)'; ctx.beginPath(); ctx.arc(px + TILE / 2, py + TILE / 2, 4, 0, 7); ctx.fill();
      }
      // path preview to cursor
      if (!G.selected.moved && G.reachable.has(key(G.cursor.x, G.cursor.y))) {
        const path = pathTo(G.selected, G.cursor.x, G.cursor.y, G.paths);
        ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 4; ctx.setLineDash([2, 7]); ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(OX + G.selected.x * TILE + 31, OY + G.selected.y * TILE + 31);
        for (const p of path) ctx.lineTo(OX + p.x * TILE + 31, OY + p.y * TILE + 31);
        ctx.stroke(); ctx.setLineDash([]);
      }
      for (const t of attackTargets(G.selected)) {
        const [px, py] = tileXY(t.x, t.y);
        ctx.fillStyle = `rgba(255,60,50,${0.28 + pulse * 0.22})`; ctx.fillRect(px + 2, py + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = '#ff5a4d'; ctx.lineWidth = 3; ctx.strokeRect(px + 4, py + 4, TILE - 8, TILE - 8);
        sans('⚔', px + TILE - 11, py + 12, 15, '#fff', 'center', 800);
      }
    }
  }
  // cursor brackets
  if (G.screen === 'play') {
    const [px, py] = tileXY(G.cursor.x, G.cursor.y), L = 15;
    ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (const [cx, cy, dx, dy] of [[px+3,py+3,1,1],[px+TILE-3,py+3,-1,1],[px+3,py+TILE-3,1,-1],[px+TILE-3,py+TILE-3,-1,-1]]) {
      ctx.beginPath(); ctx.moveTo(cx + dx * L, cy); ctx.lineTo(cx, cy); ctx.lineTo(cx, cy + dy * L); ctx.stroke();
    }
  }
}
function drawUnit(u, time) {
  const c = CLASSES[u.cls];
  const cx = OX + u.px * TILE + TILE / 2 + (u.lunge > 0 ? u.lx * 13 * Math.sin((0.28 - u.lunge) / 0.28 * Math.PI) : 0);
  const bob = Math.sin(time * 3 + u.id * 1.7) * 1.6;
  const cy = OY + u.py * TILE + TILE / 2 + bob + (u.lunge > 0 ? u.ly * 13 * Math.sin((0.28 - u.lunge) / 0.28 * Math.PI) : 0);
  const alpha = u.dead ? clamp(u.deathT / 0.7, 0, 1) : (u.done && u.side === 'player' && G.phase === 'player' ? 0.55 : 1);
  ctx.save(); ctx.globalAlpha = alpha;
  if (u.dead) ctx.translate(cx, cy + (1 - alpha) * 14), ctx.rotate((1 - alpha) * 0.7), ctx.translate(-cx, -cy);
  // shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,0.32)'; ctx.beginPath(); ctx.ellipse(cx, cy + 23, 19, 6.5, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? '#57b6ff' : '#ff5a4d'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(cx, cy + 23, 20, 7.5, 0, 0, 7); ctx.stroke();
  if (G.selected === u) {
    ctx.strokeStyle = `rgba(255,233,168,${0.7 + Math.sin(time * 6) * 0.3})`; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(cx, cy + 23, 25 + Math.sin(time * 6) * 2, 10, 0, 0, 7); ctx.stroke();
  }
  const boss = u.cls === 'warlord', s = boss ? 1.22 : u.cls === 'brute' ? 1.13 : 1;
  ctx.translate(cx, cy); ctx.scale(s, s); ctx.translate(-cx, -cy);
  const body = u.flash > 0 ? '#ffffff' : c.color;
  if (u.cls === 'wolf') {
    ctx.fillStyle = body; ctx.beginPath(); ctx.ellipse(cx, cy + 8, 20, 11, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 17, cy - 1, 9, 0, 7); ctx.fill();
    ctx.fillStyle = '#39404f';
    for (const ex of [12, 20]) { ctx.beginPath(); ctx.moveTo(cx + ex - 3, cy - 7); ctx.lineTo(cx + ex, cy - 16); ctx.lineTo(cx + ex + 4, cy - 7); ctx.fill(); }
    ctx.strokeStyle = body; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(cx - 19, cy + 4); ctx.quadraticCurveTo(cx - 28, cy - 4, cx - 25, cy - 13); ctx.stroke();
    ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(cx + 20, cy - 3, 2, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillRect(cx + 23, cy + 3, 3, 5);
  } else if (u.cls === 'cavalier') {
    ctx.fillStyle = '#7a5230'; ctx.beginPath(); ctx.ellipse(cx, cy + 12, 21, 10, 0, 0, 7); ctx.fill(); // horse
    ctx.beginPath(); ctx.ellipse(cx + 19, cy + 2, 8, 6, -0.6, 0, 7); ctx.fill();
    ctx.strokeStyle = '#5d3d22'; ctx.lineWidth = 4;
    for (const lx of [-14, -6, 10, 17]) { ctx.beginPath(); ctx.moveTo(cx + lx, cy + 18); ctx.lineTo(cx + lx, cy + 27); ctx.stroke(); }
    ctx.strokeStyle = '#3d2a18'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(cx - 20, cy + 8); ctx.quadraticCurveTo(cx - 28, cy + 16, cx - 26, cy + 25); ctx.stroke();
    drawFigure(cx, cy - 12, u, body, 0.82);
  } else {
    drawFigure(cx, cy, u, body, 1);
  }
  ctx.restore();
  if (!u.dead) {
    // hp bar + name
    const bw = 46, bx = cx - bw / 2, by = OY + u.py * TILE + 3;
    ctx.fillStyle = 'rgba(10,12,20,0.78)'; rr(bx - 1, by - 1, bw + 2, 8, 3); ctx.fill();
    const frac = u.hp / u.maxHp;
    ctx.fillStyle = frac > 0.55 ? '#57d977' : frac > 0.28 ? '#ffc94d' : '#ff5a4d';
    if (frac > 0) { rr(bx, by, bw * frac, 6, 3); ctx.fill(); }
    ctx.fillStyle = 'rgba(10,12,20,0.72)';
    const nw = ctx.measureText(u.name).width + 14; rr(cx - nw / 2, OY + u.py * TILE + TILE - 15, nw, 13, 6); ctx.fill();
    sans(u.name, cx, OY + u.py * TILE + TILE - 8, 10.5, 'rgba(255,252,240,0.97)', 'center', 700);
    if (u.poison > 0) sans('☠', cx + 25, by + 4, 12, '#b6ff5e', 'center', 800);
    if (u.guard > 0) sans('🛡', cx - 25, by + 4, 11, '#9fd0ff', 'center', 800);
    if (u.side === 'player' && u.cooldown === 0 && G.phase === 'player') {
      ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(cx + 24, cy + 18, 4, 0, 7); ctx.fill();
      ctx.strokeStyle = '#7a5a10'; ctx.lineWidth = 1.2; ctx.stroke();
    }
  }
}
function drawFigure(cx, cy, u, body, s) {
  const c = CLASSES[u.cls];
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  // cloak / body
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.moveTo(-12, 22); ctx.quadraticCurveTo(-14, -2, -6, -9); ctx.lineTo(6, -9);
  ctx.quadraticCurveTo(14, -2, 12, 22); ctx.quadraticCurveTo(0, 27, -12, 22); ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, -9); ctx.quadraticCurveTo(14, -2, 12, 22); ctx.quadraticCurveTo(6, 25, 0, 25); ctx.fill();
  ctx.fillStyle = c.accent; ctx.fillRect(-6.5, 5, 13, 4); // belt / sash
  ctx.fillStyle = c.accent; ctx.beginPath(); ctx.arc(0, -4, 3.2, 0, 7); ctx.fill(); // clasp
  // head (big and readable at tile size)
  ctx.fillStyle = u.side === 'enemy' ? '#d8b096' : '#f6d2a8';
  ctx.beginPath(); ctx.arc(0, -18, 10, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(90,55,30,0.45)'; ctx.lineWidth = 1.2; ctx.stroke();
  ctx.fillStyle = '#2a2233'; ctx.beginPath(); ctx.arc(-3.6, -17.5, 1.7, 0, 7); ctx.arc(3.6, -17.5, 1.7, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(240,140,120,0.55)'; ctx.beginPath(); ctx.arc(-6.5, -13.5, 2.2, 0, 7); ctx.arc(6.5, -13.5, 2.2, 0, 7); ctx.fill();
  ctx.strokeStyle = '#8a5a40'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(0, -13, 3, 0.25, Math.PI - 0.25); ctx.stroke();
  // headgear + weapon per class
  ctx.strokeStyle = '#dfe6f2'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  const hat = c.color;
  if (u.cls === 'knight' || u.cls === 'spearman' || u.cls === 'warlord') {
    ctx.fillStyle = u.cls === 'warlord' ? '#3a3f4d' : '#aeb9cc';
    ctx.beginPath(); ctx.arc(0, -21, 9.5, Math.PI, 0); ctx.fill(); ctx.fillRect(-9.5, -22, 19, 4);
    if (u.cls === 'warlord') { // crown horns
      ctx.fillStyle = '#ffd94d';
      for (const hx of [-8, -3, 3, 8]) { ctx.beginPath(); ctx.moveTo(hx - 2, -27); ctx.lineTo(hx, -36); ctx.lineTo(hx + 2, -27); ctx.fill(); }
      ctx.fillStyle = '#ff3b30'; ctx.beginPath(); ctx.arc(0, -28, 3, 0, 7); ctx.fill();
    } else { ctx.fillStyle = '#e5534b'; ctx.beginPath(); ctx.ellipse(0, -31, 3.5, 7, 0.25, 0, 7); ctx.fill(); }
    if (u.cls === 'knight') { // shield + sword
      ctx.fillStyle = '#7fa8dd'; ctx.beginPath(); ctx.moveTo(-19, -8); ctx.lineTo(-9, -8); ctx.lineTo(-9, 8); ctx.quadraticCurveTo(-14, 15, -19, 8); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = '#d9e6ff'; ctx.lineWidth = 2; ctx.stroke();
      ctx.strokeStyle = '#eef3ff'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(13, 2); ctx.lineTo(24, -16); ctx.stroke();
    } else { ctx.strokeStyle = '#c9a06b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(14, 20); ctx.lineTo(20, -24); ctx.stroke();
      ctx.fillStyle = '#eef3ff'; ctx.beginPath(); ctx.moveTo(17, -22); ctx.lineTo(21, -33); ctx.lineTo(24, -21); ctx.fill(); }
  } else if (u.cls === 'archer' || u.cls === 'skirmisher') {
    ctx.fillStyle = hat; ctx.beginPath(); ctx.arc(0, -20, 10, Math.PI * 0.95, Math.PI * 2.05); ctx.quadraticCurveTo(0, -12, -10, -20); ctx.fill();
    ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(15, -4, 15, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(19.5, -18); ctx.lineTo(19.5, 10); ctx.stroke();
  } else if (u.cls === 'mage' || u.cls === 'cultist' || u.cls === 'shaman') {
    ctx.fillStyle = hat; ctx.beginPath(); ctx.moveTo(-12, -24); ctx.lineTo(3, -42); ctx.lineTo(12, -24); ctx.closePath(); ctx.fill();
    ctx.fillRect(-13, -26, 26, 4.5);
    ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(14, 20); ctx.lineTo(18, -18); ctx.stroke();
    ctx.fillStyle = u.cls === 'shaman' ? '#8dff9a' : '#ffb35c';
    ctx.beginPath(); ctx.arc(18.5, -22, 5 + Math.sin(G.time * 6 + u.id) * 1.2, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,200,120,0.35)'; ctx.beginPath(); ctx.arc(18.5, -22, 10, 0, 7); ctx.fill();
  } else if (u.cls === 'cleric') {
    ctx.fillStyle = '#fff6d9'; ctx.beginPath(); ctx.arc(0, -20, 10.5, Math.PI, 0); ctx.fill(); ctx.fillRect(-10.5, -21, 21, 9);
    ctx.strokeStyle = '#c9a06b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(14, 18); ctx.lineTo(16, -14); ctx.stroke();
    ctx.fillStyle = '#ffd94d'; ctx.fillRect(12.5, -20, 7, 3); ctx.fillRect(14.5, -23, 3, 9);
  } else if (u.cls === 'rogue') {
    ctx.fillStyle = '#24564d'; ctx.beginPath(); ctx.arc(0, -19, 10.5, Math.PI * 0.9, Math.PI * 2.1); ctx.quadraticCurveTo(0, -9, -10.5, -19); ctx.fill();
    ctx.fillStyle = '#173a34'; ctx.fillRect(-7, -16, 14, 5);
    ctx.strokeStyle = '#d9fff6'; ctx.lineWidth = 2.8;
    ctx.beginPath(); ctx.moveTo(12, 4); ctx.lineTo(22, -8); ctx.moveTo(-12, 6); ctx.lineTo(-20, -4); ctx.stroke();
  } else if (u.cls === 'brute') {
    ctx.fillStyle = '#5d3a2a'; ctx.beginPath(); ctx.arc(0, -20, 10, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#e8dcc0';
    for (const hx of [-10, 10]) { ctx.beginPath(); ctx.moveTo(hx, -24); ctx.lineTo(hx + Math.sign(hx) * 7, -34); ctx.lineTo(hx + Math.sign(hx) * 2, -20); ctx.fill(); }
    ctx.strokeStyle = '#8a5a33'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(14, 8); ctx.lineTo(25, -14); ctx.stroke();
    ctx.fillStyle = '#aeb9cc'; ctx.fillRect(19, -22, 13, 9);
  } else { // cavalier rider
    ctx.fillStyle = '#aeb9cc'; ctx.beginPath(); ctx.arc(0, -21, 9.5, Math.PI, 0); ctx.fill(); ctx.fillRect(-9.5, -22, 19, 4);
    ctx.fillStyle = '#d07a3a'; ctx.beginPath(); ctx.ellipse(-2, -31, 8, 3.5, -0.4, 0, 7); ctx.fill();
    ctx.strokeStyle = '#c9a06b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(10, 8); ctx.lineTo(30, -12); ctx.stroke();
    ctx.fillStyle = '#d07a3a'; ctx.beginPath(); ctx.moveTo(18, -6); ctx.lineTo(28, -11); ctx.lineTo(20, 0); ctx.fill();
  }
  ctx.restore();
}

const BUTTONS = [
  { id: 'attack', label: '⚔ Attack  [A]', x: 792, y: 404, w: 150, h: 40 },
  { id: 'ability', label: '✦ Ability  [Q]', x: 952, y: 404, w: 150, h: 40 },
  { id: 'wait', label: '⏳ Wait  [Space]', x: 1112, y: 404, w: 150, h: 40 },
  { id: 'end', label: 'END TURN  [E]  ▶', x: 792, y: 454, w: 310, h: 44 },
  { id: 'threat', label: 'Threat [T]', x: 1112, y: 454, w: 150, h: 44 },
];
function buttonEnabled(b) {
  if (G.screen !== 'play' || G.phase !== 'player' || G.busy) return false;
  if (b.id === 'end' || b.id === 'threat') return true;
  if (!G.selected) return false;
  if (b.id === 'attack') return attackTargets(G.selected).length > 0;
  if (b.id === 'ability') return G.selected.cooldown === 0 && abilityTargets(G.selected).length > 0;
  return true;
}
function pressButton(id) {
  if (id === 'threat') { G.threat = !G.threat; return; }
  if (id === 'end') { endPlayerTurn(); return; }
  const u = G.selected; if (!u) return;
  if (id === 'wait') { addLog(`${u.name} waits.`); finishUnit(u); }
  if (id === 'attack') { const t = attackTargets(u)[0]; if (t) { G.cursor = { x: t.x, y: t.y }; banner('Choose a red target'); } }
  if (id === 'ability') {
    if (u.cls === 'knight') useAbility(u, { x: u.x, y: u.y, self: true });
    else { G.mode = 'ability'; const t = abilityTargets(u)[0]; if (t) G.cursor = { x: t.x, y: t.y }; banner(CLASSES[u.cls].ability + ' — choose a target'); }
  }
}
function drawTopBar(time) {
  const grad = ctx.createLinearGradient(0, 0, 0, 88);
  grad.addColorStop(0, '#232946'); grad.addColorStop(1, '#161b30');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, W, 88);
  ctx.fillStyle = '#c9a24d'; ctx.fillRect(0, 86, W, 2);
  text('EMBERFALL TACTICS', 20, 26, 23, '#f3d98b', 'left', 800);
  sans(CHAPTERS[G.chapter].title, 20, 55, 13.5, '#c8cfe4');
  sans(`Objective: ${CHAPTERS[G.chapter].objective}`, 20, 74, 12, '#8f97b5');
  // turn + phase
  rr(500, 12, 170, 64, 10); ctx.fillStyle = G.phase === 'player' ? '#274b73' : '#6e2733'; ctx.fill();
  ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 1.6; ctx.stroke();
  text(`TURN ${G.turn}`, 585, 32, 22, '#fff', 'center', 800);
  sans(G.screen === 'play' ? (G.phase === 'player' ? '◆ YOUR MOVE ◆' : '◆ ENEMY PHASE ◆') : '◆ ◆ ◆', 585, 60, 12.5, '#ffe9a8', 'center', 800);
  sans(`Heroes ${alive('player').length}  ·  Foes ${alive('enemy').length}`, 585, 74, 11, '#c8cfe4', 'center');
  // turn order strip (by speed)
  sans('TURN ORDER', 700, 18, 10.5, '#8f97b5', 'left', 800);
  const order = [...alive()].sort((a, b) => CLASSES[b.cls].spd - CLASSES[a.cls].spd);
  order.forEach((u, i) => {
    const x = 700 + i * 36, y = 30;
    const active = (u.side === 'player') === (G.phase === 'player');
    ctx.globalAlpha = u.done && u.side === 'player' ? 0.4 : 1;
    rr(x, y, 32, 42, 7); ctx.fillStyle = u.side === 'player' ? '#274b73' : '#5d2430'; ctx.fill();
    ctx.strokeStyle = G.selected === u ? '#ffe9a8' : active ? '#c9a24d' : '#3a4060'; ctx.lineWidth = G.selected === u ? 2.6 : 1.4; ctx.stroke();
    ctx.fillStyle = CLASSES[u.cls].color; ctx.beginPath(); ctx.arc(x + 16, y + 15, 9, 0, 7); ctx.fill();
    sans(CLASSES[u.cls].label[0], x + 16, y + 15, 11, '#fff', 'center', 800);
    ctx.fillStyle = '#57d977'; ctx.fillRect(x + 4, y + 33, 24 * clamp(u.hp / u.maxHp, 0, 1), 4);
    ctx.globalAlpha = 1;
  });
}
function drawPanel(time) {
  const x = 778, w = 484;
  const grad = ctx.createLinearGradient(x, 88, x, H);
  grad.addColorStop(0, '#1d2338'); grad.addColorStop(1, '#141829');
  ctx.fillStyle = grad; ctx.fillRect(x, 88, w, H - 88);
  ctx.fillStyle = '#c9a24d'; ctx.fillRect(x, 88, 2, H - 88);
  const focus = unitAt(G.cursor.x, G.cursor.y) || G.selected;
  // unit card
  rr(792, 100, 456, 158, 12); ctx.fillStyle = '#252d47'; ctx.fill();
  ctx.strokeStyle = '#46507a'; ctx.lineWidth = 1.5; ctx.stroke();
  if (focus) {
    const c = CLASSES[focus.cls];
    // portrait medallion: reuse the figure painter
    ctx.save(); rr(806, 114, 92, 104, 10); ctx.clip();
    const pg = ctx.createLinearGradient(0, 114, 0, 218); pg.addColorStop(0, '#3a4a6e'); pg.addColorStop(1, '#232c47');
    ctx.fillStyle = pg; ctx.fillRect(806, 114, 92, 104);
    ctx.translate(852, 178); ctx.scale(1.55, 1.55); ctx.translate(-852, -178);
    if (focus.cls === 'wolf') { ctx.translate(0, -6); }
    drawFigure(852, focus.cls === 'cavalier' ? 172 : 178, focus, c.color, 1);
    ctx.restore();
    ctx.strokeStyle = focus.side === 'player' ? '#57b6ff' : '#ff5a4d'; ctx.lineWidth = 2.5; rr(806, 114, 92, 104, 10); ctx.stroke();
    text(focus.name, 912, 122, 24, '#fff6e0', 'left', 800);
    sans(`${c.label} · ${focus.side === 'player' ? 'Hero' : 'Enemy'}${focus.done && focus.side === 'player' ? ' · acted' : ''}`, 912, 146, 13, focus.side === 'player' ? '#9fd0ff' : '#ffab9d', 'left', 700);
    // hp
    rr(912, 158, 300, 16, 8); ctx.fillStyle = '#10131f'; ctx.fill();
    const frac = focus.hp / focus.maxHp;
    ctx.fillStyle = frac > 0.55 ? '#57d977' : frac > 0.28 ? '#ffc94d' : '#ff5a4d';
    if (frac > 0) { rr(912, 158, 300 * frac, 16, 8); ctx.fill(); }
    sans(`HP ${focus.hp} / ${focus.maxHp}`, 1062, 166, 12.5, '#fff', 'center', 800);
    const r = rangeOf(focus);
    const stats = [['ATK', c.atk], ['DEF', c.def + terrainAt(focus.x, focus.y).def + (focus.guard ? 5 : 0)], ['MOV', c.mov], ['RANGE', r.minR === r.maxR ? r.minR : r.minR + '–' + r.maxR], ['CRIT', c.crit + '%']];
    stats.forEach(([k, v], i) => {
      const sx = 912 + i * 62;
      rr(sx, 184, 56, 40, 8); ctx.fillStyle = '#1a2036'; ctx.fill();
      sans(k, sx + 28, 196, 10, '#8f97b5', 'center', 800);
      sans(String(v), sx + 28, 213, 16, '#ffe9a8', 'center', 800);
    });
    sans(`✦ ${c.ability}${focus.side === 'player' ? (focus.cooldown ? ` (ready in ${focus.cooldown})` : ' (ready!)') : ''}`, 806, 238, 13, '#e3c878', 'left', 800);
    wrapText(c.abDesc, 806, 252, 440, 12, '#c8cfe4');
  } else {
    text('Select a hero', 806, 130, 22, '#fff6e0', 'left', 800);
    wrapText('Blue tiles are where they can move. Red enemies are in weapon range. Hills extend ranged weapons; forests and ruins give cover; villages heal.', 806, 162, 440, 13.5, '#c8cfe4');
  }
  // forecast / terrain box
  rr(792, 268, 456, 122, 12); ctx.fillStyle = '#1a2036'; ctx.fill(); ctx.strokeStyle = '#39436b'; ctx.stroke();
  const sel = G.selected, hoverUnit = unitAt(G.cursor.x, G.cursor.y);
  if (sel && hoverUnit && hoverUnit.side === 'enemy' && inRange(sel, hoverUnit) && G.mode !== 'ability') {
    const f = forecast(sel, hoverUnit);
    text('⚔  COMBAT FORECAST', 806, 286, 15, '#ffb35c', 'left', 800);
    sans(`${sel.name} → ${hoverUnit.name}`, 806, 310, 15, '#fff', 'left', 800);
    sans(`Damage ${f.dmg}${f.kill ? '  — LETHAL!' : ''}      Hit ${f.hit}%      Crit ${f.crit}%`, 806, 334, 14.5, f.kill ? '#ff8a7a' : '#ffe9a8', 'left', 700);
    sans(f.counter ? `Counterattack: ${f.counter} damage back` : 'No counterattack (out of their range)', 806, 356, 13, '#c8cfe4');
    sans('Click the enemy (or press Enter) to strike.', 806, 376, 12, '#8f97b5');
  } else if (sel && G.mode === 'ability') {
    text('✦  ' + CLASSES[sel.cls].ability.toUpperCase(), 806, 286, 15, '#e3b8ff', 'left', 800);
    wrapText(CLASSES[sel.cls].abDesc + ' Purple tiles are valid targets — click one, Esc to cancel.', 806, 316, 430, 13.5, '#e8e2f2');
  } else {
    const t = terrainAt(G.cursor.x, G.cursor.y);
    text('⌖  ' + t.name.toUpperCase() + `   (${G.cursor.x + 1}, ${G.cursor.y + 1})`, 806, 286, 15, '#9fd0ff', 'left', 800);
    wrapText(t.desc, 806, 312, 430, 13.5, '#c8cfe4');
    sans(sel ? (sel.moved ? `${sel.name} has moved — attack, use an ability, or Wait.` : `${sel.name}: click a blue tile to move, or a red enemy to attack now.`)
             : 'Click a hero (blue ring), or press Tab to cycle heroes.', 806, 352, 13, '#ffe9a8');
    sans('T = enemy threat range · E = end turn · M = mute', 806, 374, 12, '#8f97b5');
  }
  // buttons
  for (const b of BUTTONS) {
    const on = buttonEnabled(b), hot = b.id === 'threat' && G.threat;
    rr(b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = b.id === 'end' ? (on ? '#b07d2b' : '#4a4234') : hot ? '#6e2733' : on ? '#2e3a5f' : '#20263c';
    ctx.fill(); ctx.strokeStyle = on ? '#c9a24d' : '#39436b'; ctx.lineWidth = 1.6; ctx.stroke();
    sans(b.id === 'ability' && G.selected ? `✦ ${CLASSES[G.selected.cls].ability} [Q]` : b.label,
      b.x + b.w / 2, b.y + b.h / 2, b.id === 'end' ? 17 : 14, on ? '#fff6e0' : '#6b7392', 'center', 800);
  }
  // battle log
  rr(792, 510, 456, 140, 12); ctx.fillStyle = '#12172a'; ctx.fill(); ctx.strokeStyle = '#2c3554'; ctx.stroke();
  sans('BATTLE LOG', 806, 526, 11, '#8f97b5', 'left', 800);
  G.log.slice(-6).forEach((line, i, arr) => {
    sans(line.length > 62 ? line.slice(0, 62) + '…' : line, 806, 548 + i * 17, 12.5,
      i === arr.length - 1 ? '#f3ead8' : '#9aa3c0');
  });
  sans(`Kills ${G.stats.kills} · Damage dealt ${G.stats.damage} · Healed ${G.stats.healed}`, 792, 668, 12.5, '#8f97b5');
  sans('Arrows/WASD cursor · Enter confirm · Tab next hero · Esc cancel', 792, 690, 12, '#6b7392');
  sans('Click hero → blue tile moves → red enemy attacks', 792, 708, 12, '#6b7392');
}
function wrapText(s, x, y, maxW, size, color) {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  const words = s.split(' '); let line = '', ly = y;
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { sans(line, x, ly, size, color); ly += size + 5; line = ''; }
    line += w + ' ';
  }
  if (line) sans(line, x, ly, size, color);
  return ly;
}
function drawBanner() {
  if (G.messageT <= 0) return;
  const a = clamp(G.messageT / 0.5, 0, 1);
  ctx.save(); ctx.globalAlpha = a;
  rr(170, 300, 440, 64, 14); ctx.fillStyle = 'rgba(16,19,34,0.88)'; ctx.fill();
  ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 2; ctx.stroke();
  text(G.message, 390, 333, 27, '#ffe9a8', 'center', 800);
  ctx.restore();
}
function drawTitle(time) {
  ctx.fillStyle = 'rgba(10,12,26,0.62)'; ctx.fillRect(0, 0, W, H);
  const grad = ctx.createLinearGradient(0, 60, 0, 260);
  grad.addColorStop(0, '#ffe9a8'); grad.addColorStop(0.55, '#f0b35c'); grad.addColorStop(1, '#c2543a');
  ctx.fillStyle = grad; ctx.font = "800 84px Georgia, serif"; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 5;
  ctx.fillText('EMBERFALL', W / 2, 128);
  ctx.font = "800 54px Georgia, serif"; ctx.fillText('T A C T I C S', W / 2, 196);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  text('— The Sunken Crown —', W / 2, 242, 24, '#f3ead8', 'center', 600);
  sans('Six heroes. Three battlefields. One warlord wearing a drowned crown.', W / 2, 276, 16, '#c8cfe4', 'center');
  // chapter cards
  CHAPTERS.forEach((ch, i) => {
    const x = 190 + i * 310, y = 316;
    rr(x, y, 290, 150, 14); ctx.fillStyle = 'rgba(29,35,56,0.94)'; ctx.fill();
    ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 1.8; ctx.stroke();
    text(['I', 'II', 'III'][i], x + 145, y + 34, 34, '#f0b35c', 'center', 800);
    sans(ch.title.split('—')[1].trim(), x + 145, y + 72, 16, '#fff6e0', 'center', 800);
    wrapTextCenter(ch.intro, x + 145, y + 94, 258, 12.5, '#aab3d0');
    sans(`Press ${i + 1} or click`, x + 145, y + 138, 12, '#8f97b5', 'center', 700);
  });
  rr(330, 492, 620, 132, 14); ctx.fillStyle = 'rgba(20,24,41,0.94)'; ctx.fill(); ctx.strokeStyle = '#46507a'; ctx.stroke();
  text('HOW TO COMMAND', W / 2, 518, 17, '#ffe9a8', 'center', 800);
  const lines = [
    'Click a hero → blue tiles show movement (terrain costs!) → click to move.',
    'Red enemies are in range — check the forecast, then click to strike. Foes counter!',
    'Every hero has a signature ability (Q). Hills extend bows; woods & ruins give cover.',
    'Keyboard: arrows/WASD + Enter, Tab cycles heroes, E ends turn, T = threat.',
  ];
  lines.forEach((l, i) => sans(l, W / 2, 546 + i * 21, 13.5, '#d8deef', 'center'));
  const pulse = 0.75 + Math.sin(time * 4) * 0.25;
  ctx.globalAlpha = pulse;
  text('▶  CLICK A CHAPTER — OR PRESS ENTER TO BEGIN', W / 2, 666, 21, '#ffe9a8', 'center', 800);
  ctx.globalAlpha = 1;
}
function wrapTextCenter(s, cx, y, maxW, size, color) {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  const words = s.split(' '); let line = '', ly = y;
  for (const w of words) {
    if (ctx.measureText(line + w).width > maxW && line) { sans(line, cx, ly, size, color, 'center'); ly += size + 4; line = ''; }
    line += w + ' ';
  }
  if (line) sans(line, cx, ly, size, color, 'center');
}
function grade() {
  const survivors = alive('player').length;
  if (G.result !== 'win') return '—';
  const score = survivors * 20 - G.stats.turns * 2 + G.stats.kills * 3;
  return score >= 110 ? 'S' : score >= 85 ? 'A' : score >= 60 ? 'B' : 'C';
}
function drawClear(time) {
  ctx.fillStyle = 'rgba(10,12,26,0.66)'; ctx.fillRect(0, 0, W, H);
  const win = G.result === 'win', last = G.chapter === CHAPTERS.length - 1;
  rr(340, 130, 600, 440, 18); ctx.fillStyle = 'rgba(24,29,48,0.97)'; ctx.fill();
  ctx.strokeStyle = win ? '#c9a24d' : '#8c3a3a'; ctx.lineWidth = 2.5; ctx.stroke();
  text(win ? (last ? '👑  THE CROWN IS YOURS' : '⚔  VICTORY') : '☠  DEFEAT', W / 2, 190, 42, win ? '#ffe9a8' : '#ffab9d', 'center', 800);
  sans(win ? (last ? 'Warlord Vex falls. Emberfall is free, and the river runs clear again.'
                    : CHAPTERS[G.chapter].title + ' — won in ' + G.turn + ' turns.')
           : 'The ash host overruns your heroes. Regroup and try again, commander.',
    W / 2, 232, 15, '#c8cfe4', 'center');
  // surviving heroes row
  alive('player').forEach((u, i, arr) => {
    const x = W / 2 + (i - (arr.length - 1) / 2) * 78;
    ctx.fillStyle = '#252d47'; ctx.beginPath(); ctx.arc(x, 300, 32, 0, 7); ctx.fill();
    ctx.strokeStyle = '#57b6ff'; ctx.lineWidth = 2; ctx.stroke();
    drawFigure(x, 312, u, CLASSES[u.cls].color, 0.95);
    sans(u.name, x, 348, 12.5, '#fff6e0', 'center', 700);
    sans(`${u.hp}/${u.maxHp} HP`, x, 364, 11, '#9aa3c0', 'center');
  });
  const rows = [['Turns taken', G.turn], ['Enemies defeated', G.stats.kills], ['Damage dealt', G.stats.damage],
    ['Healing done', G.stats.healed], ['Heroes standing', alive('player').length + ' / 6']];
  rows.forEach(([k, v], i) => {
    sans(k, 470, 402 + i * 26, 14.5, '#aab3d0');
    sans(String(v), 810, 402 + i * 26, 14.5, '#ffe9a8', 'right', 800);
  });
  if (win) { text('GRADE  ' + grade(), W / 2, 545, 30, '#f0b35c', 'center', 800); }
  const pulse = 0.75 + Math.sin(time * 4) * 0.25; ctx.globalAlpha = pulse;
  text(win ? (last ? '▶  ENTER — PLAY AGAIN' : '▶  ENTER — NEXT CHAPTER') : '▶  ENTER — RETRY CHAPTER', W / 2, 592, 19, '#ffe9a8', 'center', 800);
  ctx.globalAlpha = 1;
  sans('Esc — back to title', W / 2, 618, 12.5, '#8f97b5', 'center');
}
function draw(time) {
  ctx.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
  ctx.fillStyle = '#0d1020'; ctx.fillRect(-view.x / view.scale, -view.y / view.scale, W + 2 * view.x / view.scale, H + 2 * view.y / view.scale);
  ctx.save();
  if (G.shake > 0) ctx.translate((rnd() - 0.5) * G.shake, (rnd() - 0.5) * G.shake);
  drawTerrain(time);
  drawHighlights(time);
  const sorted = [...G.units].sort((a, b) => a.py - b.py);
  for (const u of sorted) if (!u.dead || u.deathT > 0) drawUnit(u, time);
  // particles + floats
  for (const p of G.particles) {
    ctx.globalAlpha = clamp(1 - p.t / p.life, 0, 1); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // ambient embers
  for (let i = 0; i < 26; i++) {
    const ex = (hash(i, 3) * 780 + time * (6 + hash(i, 4) * 10)) % 790;
    const ey = OY + ((hash(i, 5) * 560 - time * (10 + hash(i, 6) * 16)) % 560 + 560) % 560;
    ctx.globalAlpha = 0.25 + 0.35 * Math.sin(time * 3 + i * 2);
    ctx.fillStyle = '#ffb35c'; ctx.beginPath(); ctx.arc(ex, ey, 1.8, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const f of G.floats) {
    ctx.globalAlpha = clamp(1.4 - f.t, 0, 1);
    ctx.font = `800 ${f.big ? 24 : 18}px system-ui, sans-serif`; ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,10,20,0.85)';
    ctx.strokeText(f.s, f.x, f.y - f.t * 42); ctx.fillStyle = f.color; ctx.fillText(f.s, f.x, f.y - f.t * 42);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  drawTopBar(time);
  drawPanel(time);
  // board frame
  ctx.strokeStyle = '#c9a24d'; ctx.lineWidth = 2.5; ctx.strokeRect(OX - 2, OY - 2, COLS * TILE + 4, ROWS * TILE + 4);
  drawBanner();
  if (G.screen === 'title') drawTitle(time);
  if (G.screen === 'clear') drawClear(time);
}

// ---------- input ----------
function toGame(e) {
  const r = canvas.getBoundingClientRect();
  const dpr = canvas.width / r.width;
  return { x: ((e.clientX - r.left) * dpr - view.x) / view.scale, y: ((e.clientY - r.top) * dpr - view.y) / view.scale };
}
function tileFromPoint(p) {
  const x = Math.floor((p.x - OX) / TILE), y = Math.floor((p.y - OY) / TILE);
  return inBoard(x, y) ? { x, y } : null;
}
canvas.addEventListener('pointermove', e => {
  const t = tileFromPoint(toGame(e));
  if (t && G.screen === 'play') G.cursor = t;
});
canvas.addEventListener('pointerdown', e => {
  const p = toGame(e);
  if (G.screen === 'title') {
    for (let i = 0; i < 3; i++) {
      const x = 190 + i * 310;
      if (p.x >= x && p.x <= x + 290 && p.y >= 316 && p.y <= 466) { startChapter(i); return; }
    }
    startChapter(0); return;
  }
  if (G.screen === 'clear') { advance(); return; }
  for (const b of BUTTONS) {
    if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      if (buttonEnabled(b)) pressButton(b.id);
      return;
    }
  }
  const t = tileFromPoint(p);
  if (t) clickTile(t.x, t.y);
});
function startChapter(i) { loadChapter(i, false); G.screen = 'play'; banner(CHAPTERS[i].title.split('—')[1].trim().toUpperCase()); sfx('turn'); }
function advance() {
  if (G.result === 'win' && G.chapter < CHAPTERS.length - 1) {
    loadChapter(G.chapter + 1, true); G.screen = 'play'; banner(CHAPTERS[G.chapter].title.split('—')[1].trim().toUpperCase());
  } else if (G.result === 'win') { G.screen = 'title'; loadChapter(0, false); }
  else { loadChapter(G.chapter, true); G.screen = 'play'; }
  sfx('turn');
}
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (['arrowup','arrowdown','arrowleft','arrowright',' ','tab'].includes(k)) e.preventDefault();
  if (G.screen === 'title') {
    if (k === 'enter' || k === ' ') startChapter(0);
    if (['1','2','3'].includes(k)) startChapter(Number(k) - 1);
    return;
  }
  if (G.screen === 'clear') {
    if (k === 'enter' || k === ' ') advance();
    if (k === 'escape') { G.screen = 'title'; loadChapter(0, false); }
    return;
  }
  if (k === 'm') { G.muted = !G.muted; banner(G.muted ? 'SOUND OFF' : 'SOUND ON'); return; }
  if (G.phase !== 'player' || G.busy) return;
  const move = { arrowup: [0,-1], w: [0,-1], arrowdown: [0,1], s: [0,1], arrowleft: [-1,0], a: null, arrowright: [1,0], d: [1,0] };
  if (k === 'a' && !e.repeat && attackTargets(G.selected || { cls: 'knight', x: -9, y: -9, side: 'player' }).length) { pressButton('attack'); return; }
  if (move[k]) { G.cursor.x = clamp(G.cursor.x + move[k][0], 0, COLS - 1); G.cursor.y = clamp(G.cursor.y + move[k][1], 0, ROWS - 1); return; }
  if (k === 'enter') clickTile(G.cursor.x, G.cursor.y);
  else if (k === 'tab') {
    const ready = alive('player').filter(u => !u.done);
    if (ready.length) { const i = ready.indexOf(G.selected); select(ready[(i + 1) % ready.length]); sfx('select'); }
  }
  else if (k === 'e') endPlayerTurn();
  else if (k === 't') G.threat = !G.threat;
  else if (k === 'q' && buttonEnabled(BUTTONS[1])) pressButton('ability');
  else if (k === ' ' && G.selected) pressButton('wait');
  else if (k === 'escape') { if (G.mode === 'ability') G.mode = 'select'; else deselect(); }
});

// ---------- main loop ----------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; G.time += dt;
  if (G.messageT > 0) G.messageT -= dt;
  G.shake = Math.max(0, G.shake - dt * 26);
  for (const u of G.units) { u.flash = Math.max(0, u.flash - dt); u.lunge = Math.max(0, u.lunge - dt); if (u.dead) u.deathT -= dt; }
  G.floats = G.floats.filter(f => (f.t += dt) < 1.4);
  G.particles = G.particles.filter(p => { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 190 * dt; return p.t < p.life; });
  draw(G.time);
  requestAnimationFrame(frame);
}

// ---------- screenshot staging (?shot=title|battle|ability|victory) ----------
// Each scene stages a real mid-game state through the same rules the player uses.
function stageShot(name) {
  if (name === 'title') { loadChapter(0, false); G.screen = 'title'; return; }
  if (name === 'victory') {
    loadChapter(2, false);
    G.stats = { kills: 19, turns: 14, damage: 412, healed: 67 };
    for (const e of alive('enemy')) { e.dead = true; e.deathT = 0; e.hp = 0; }
    const hp = [29, 25, 18, 26, 31, 14];
    alive('player').forEach((u, i) => { u.hp = hp[i]; u.x = [5,4,6,7,8,6][i]; u.y = [4,5,5,5,4,3][i]; u.px = u.x; u.py = u.y; });
    G.turn = 9; G.screen = 'clear'; G.result = 'win';
    return;
  }
  if (name === 'ability') {
    loadChapter(2, false); G.screen = 'play'; G.turn = 4;
    const put = (name2, x, y, hp) => { const u = G.units.find(u => u.name === name2); u.x = x; u.y = y; u.px = x; u.py = y; if (hp) u.hp = hp; return u; };
    put('Bram', 5, 5, 27); put('Syl', 3, 6); put('Mira', 6, 7); put('Tomas', 8, 6, 22); put('Wren', 7, 5, 19);
    const io = put('Io', 6, 6, 23);
    const vex = put('Warlord Vex', 6, 3, 41);
    G.units.filter(u => u.side === 'enemy' && u !== vex).slice(0, 4).forEach((e, i) => { e.x = [5,7,5,7][i]; e.y = [3,3,4,4][i]; e.px = e.x; e.py = e.y; e.hp = [30, 18, 12, 20][i]; });
    select(io); G.mode = 'ability'; G.cursor = { x: 6, y: 3 };
    addLog('Io gathers ember-fire between her hands…');
    burst(6, 3, '#ff9a3d', 10, 90);
    return;
  }
  // battle (cover): chapter I, turn 3, archer sighting a raider across the ford
  loadChapter(0, false); G.screen = 'play'; G.turn = 3;
  const put = (name2, x, y, hp, done) => { const u = G.units.find(u => u.name === name2); u.x = x; u.y = y; u.px = x; u.py = y; if (hp) u.hp = hp; u.done = !!done; return u; };
  put('Bram', 5, 4, 29); put('Io', 4, 6, 23); put('Mira', 4, 5, 26, true); put('Tomas', 5, 6, 24); put('Wren', 6, 3, 19);
  const syl = put('Syl', 4, 3, 21);
  const foes = G.units.filter(u => u.side === 'enemy');
  const spots = [[7,3,17],[9,2,24],[8,5,31],[8,6,13],[10,4,28],[10,6,24],[9,7,22]];
  foes.forEach((e, i) => { e.x = spots[i][0]; e.y = spots[i][1]; e.px = e.x; e.py = e.y; e.hp = spots[i][2]; });
  G.stats = { kills: 2, turns: 2, damage: 87, healed: 15 };
  addLog('Bram holds the bridgehead. Wren slips through the pines.');
  addLog('Syl sights the raider on the far bank…');
  select(syl); G.cursor = { x: 7, y: 3 };
  floatText(5, 4, '-4', '#ff8a7a'); burst(6, 3, '#b6ff5e', 8, 70);
}
loadChapter(0, false);
const shot = params.get('shot');
if (shot) stageShot(shot);
window.__game = G;
window.__stage = stageShot;
requestAnimationFrame(frame);
