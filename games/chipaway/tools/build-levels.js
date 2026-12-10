#!/usr/bin/env node
/*
 * Builds js/levels.js from tools/sculptures.js.
 *
 * For each sculpture it tries seeded blaster queues until it finds one that
 *  - carries exactly the shots each colour needs,
 *  - the solver can finish, and
 *  - a hasty player (always deploying a blaster that can fire right away)
 *    wins about as often as that level's difficulty target.
 *
 *   node tools/build-levels.js            rebuild every level
 *   node tools/build-levels.js 12         rebuild level 12 only (keeps the rest)
 */
'use strict';
const fs = require('fs');
const path = require('path');
const E = require('../js/engine.js');
const { PALETTE } = require('../js/palette.js');
const { SCULPTURES, Vox } = require('./sculptures.js');

const OUT = path.join(__dirname, '..', 'js', 'levels.js');
const N = SCULPTURES.length;
const PLAYOUTS = 160;

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function params(i) {
  const t = i / (N - 1);
  return {
    lanes: i < 2 ? 2 : i < 12 ? 3 : 4,
    slots: i < 5 ? 5 : i < 24 ? 4 : 3,
    minShots: i < 4 ? 6 : 4,
    maxShots: i < 4 ? 16 : 20,
    noise: 0.6 + t * 4,
    laneJitter: 0.1 + t * 0.5,
    // Share of playthroughs by a player choosing lanes at random that still win.
    target: i < 3 ? 0.95 : Math.max(0.06, 0.85 - 0.8 * Math.pow((i - 3) / (N - 4), 0.7)),
    mystery: i >= 14 ? 0.25 + 0.25 * t : 0,
    lock: i === 19 ? 'k' : i > 19 && i < 24 && i % 3 === 1 ? 'auto' : null,
  };
}

function gauss(rng) {
  return Math.sqrt(-2 * Math.log(rng() + 1e-9)) * Math.cos(2 * Math.PI * rng());
}

/** Peel the sculpture one exposed layer at a time, ignoring colour. */
function peelWaves(level) {
  const g = new E.Game(level);
  const wave = new Array(level.cubes.length).fill(0);
  for (let w = 0; g.alive > 0; w++) {
    const list = [];
    for (let i = 0; i < level.cubes.length; i++) if (g.hp[i] > 0 && g.exposed[i]) list.push(i);
    for (const i of list) { wave[i] = w; g.removeCube(i); }
  }
  return wave;
}

function makeLanes(level, wave, p, rng) {
  const units = {};
  level.cubes.forEach((cb, i) => {
    for (let k = 0; k < cb.hp; k++) (units[cb.c] = units[cb.c] || []).push(wave[i] + k * 0.5);
  });
  const blasters = [];
  for (const c of Object.keys(units).sort()) {
    const u = units[c].sort((a, b) => a - b);
    for (let j = 0; j < u.length;) {
      let size = p.minShots + Math.floor(rng() * (p.maxShots - p.minShots + 1));
      const left = u.length - j;
      if (size >= left || left - size < p.minShots) size = left;
      const chunk = u.slice(j, j + size);
      const mean = chunk.reduce((a, b) => a + b, 0) / chunk.length;
      blasters.push({ c, shots: size, key: chunk[0] * 0.6 + mean * 0.4 + gauss(rng) * p.noise });
      j += size;
    }
  }
  blasters.sort((a, b) => a.key - b.key);
  const lanes = Array.from({ length: p.lanes }, () => []);
  for (const b of blasters) {
    let lane;
    if (rng() < p.laneJitter) lane = Math.floor(rng() * p.lanes);
    else {
      const min = Math.min(...lanes.map((l) => l.length));
      const open = lanes.map((l, i) => i).filter((i) => lanes[i].length === min);
      lane = open[Math.floor(rng() * open.length)];
    }
    lanes[lane].push(b);
  }
  return lanes
    .filter((l) => l.length)
    .map((l) => l.map((b, j) => (j > 0 && rng() < p.mystery ? '?' : '') + b.c + b.shots));
}

function pickLock(level, wave) {
  const last = {};
  level.cubes.forEach((cb, i) => { last[cb.c] = Math.max(last[cb.c] || 0, wave[i]); });
  const counts = {};
  for (const cb of level.cubes) counts[cb.c] = (counts[cb.c] || 0) + 1;
  return Object.keys(last).filter((c) => counts[c] >= 3).sort((a, b) => last[a] - last[b])[0] || null;
}

function evaluate(def) {
  const L = E.parseLevel(def);
  const problems = E.ammoBalance(L);
  if (problems.length) throw new Error(def.name + ': ' + problems.join('; '));
  const sol = E.solve(L, { maxStates: 120000 });
  if (!sol.solvable) return null;
  const rate = (policy) => {
    const rng = E.mulberry32(2024);
    let wins = 0;
    for (let k = 0; k < PLAYOUTS; k++) wins += E.playout(L, rng, policy) ? 1 : 0;
    return wins / PLAYOUTS;
  };
  return { random: rate('random'), greedy: rate('greedy'), states: sol.states, blasters: L.lanes.reduce((a, l) => a + l.length, 0) };
}

function buildLevel(i) {
  const sc = SCULPTURES[i];
  const V = new Vox();
  sc.build(V);
  const layers = V.toLayers();
  for (const L of layers) for (const row of L) for (const ch of row) {
    if (ch !== '.' && !PALETTE[ch.toLowerCase()]) throw new Error(sc.name + ': unknown colour ' + ch);
  }
  const p = params(i);
  const base = { id: slug(sc.name), name: sc.name };
  if (sc.intro) base.intro = sc.intro;
  const probe = E.parseLevel({ layers, lanes: [] });
  const wave = peelWaves(probe);
  const lockColour = p.lock === 'auto' ? pickLock(probe, wave) : p.lock;
  let best = null;
  for (let attempt = 0; attempt < 90; attempt++) {
    const rng = E.mulberry32((i + 1) * 7919 + attempt * 104729);
    const def = Object.assign({}, base, { slots: p.slots });
    if (lockColour) def.locks = [{ slot: p.slots - 1, colour: lockColour }];
    // Shuffle harder (or gentler) as attempts go on if the level keeps missing its target.
    const boost = !best ? 1 : best.r.random > p.target ? 1 + attempt / 30 : Math.max(0.15, 1 - attempt / 50);
    def.lanes = makeLanes(probe, wave, Object.assign({}, p, { noise: p.noise * boost }), rng);
    def.layers = layers;
    const r = evaluate(def);
    if (!r) continue;
    const score = Math.abs(r.random - p.target);
    if (!best || score < best.score) best = { def, r, score };
    if (score <= 0.06) break;
  }
  if (!best) throw new Error(sc.name + ': no solvable queue found; try fewer lanes or less noise');
  const cubes = probe.cubes.length;
  console.log(
    String(i + 1).padStart(2) + '  ' + sc.name.padEnd(16) + ' cubes ' + String(cubes).padStart(3) +
    '  blasters ' + String(best.r.blasters).padStart(2) + '  slots ' + p.slots + '  random wins ' + (best.r.random * 100).toFixed(0).padStart(3) +
    '% (target ' + (p.target * 100).toFixed(0) + '%)  hasty wins ' + (best.r.greedy * 100).toFixed(0).padStart(3) + '%' + (lockColour ? '  lock ' + lockColour : ''),
  );
  return best.def;
}

function format(levels) {
  const q = JSON.stringify;
  const body = levels.map((d) => {
    const lines = ['  {'];
    lines.push('    "id": ' + q(d.id) + ',');
    lines.push('    "name": ' + q(d.name) + ',');
    if (d.intro) lines.push('    "intro": ' + q(d.intro) + ',');
    lines.push('    "slots": ' + d.slots + ',');
    if (d.locks) lines.push('    "locks": ' + q(d.locks) + ',');
    lines.push('    "lanes": [');
    lines.push(d.lanes.map((l) => '      ' + q(l)).join(',\n'));
    lines.push('    ],');
    lines.push('    "layers": [');
    lines.push(d.layers.map((L) => '      ' + q(L)).join(',\n'));
    lines.push('    ]');
    lines.push('  }');
    return lines.join('\n');
  });
  return (
    '/*\n * Built-in levels. Generated by tools/build-levels.js from tools/sculptures.js;\n' +
    ' * edit those and rebuild rather than editing this file. Put your own levels in\n' +
    ' * js/custom-levels.js. The README explains the format.\n */\n' +
    '(function (root) {\n  const LEVELS = [\n' + body.join(',\n') + '\n  ];\n' +
    "  if (typeof module === 'object' && module.exports) module.exports = LEVELS;\n" +
    '  else root.CHIP_LEVELS = LEVELS;\n' +
    "})(typeof self !== 'undefined' ? self : this);\n"
  );
}

const only = process.argv[2] ? +process.argv[2] - 1 : null;
let levels = [];
if (only !== null && fs.existsSync(OUT)) {
  delete require.cache[require.resolve(OUT)];
  levels = require(OUT);
}
for (let i = 0; i < N; i++) {
  if (only !== null && i !== only && levels[i]) continue;
  levels[i] = buildLevel(i);
}
fs.writeFileSync(OUT, format(levels.slice(0, N)));
console.log('Wrote ' + path.relative(process.cwd(), OUT));
