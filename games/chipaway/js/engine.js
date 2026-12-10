/*
 * Chipaway game engine — pure, deterministic puzzle logic with no rendering.
 * Shared by the browser game and the Node tools in /tools (solver, validator,
 * level builder), so whatever the validator proves solvable plays the same way
 * in the game.
 *
 * Rules
 *  - A sculpture is a stack of cubes on a grid.
 *  - Blasters lob their shots from above, so a cube can only be hit when
 *    nothing sits directly on top of it (it is the top of its column).
 *  - A blaster has one colour and a number of shots. In an active slot it
 *    fires once per tick at a reachable cube of its colour, choosing the
 *    highest one first, then the one furthest from the centre.
 *  - Ice cubes (uppercase letters in level data) take two hits.
 *  - A blaster with no shots left leaves its slot.
 *  - A locked slot opens once every cube of its colour is cleared.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChipEngine = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';


  function parseBlaster(spec) {
    const m = /^(\?)?([a-z])(\d+)$/.exec(String(spec).trim());
    if (!m) throw new Error('Bad blaster "' + spec + '": use a colour letter and shot count, e.g. "r12" or "?b8"');
    const shots = +m[3];
    if (shots < 1) throw new Error('Blaster "' + spec + '" needs at least one shot');
    return { c: m[2], shots, mystery: !!m[1] };
  }

  /** Turn plain level data (see README) into a structure the Game can use. */
  function parseLevel(def) {
    if (!def || !Array.isArray(def.layers) || !def.layers.length) throw new Error('Level needs "layers"');
    const layers = def.layers;
    const H = layers.length;
    let W = 0, D = 0;
    for (const L of layers) {
      D = Math.max(D, L.length);
      for (const row of L) W = Math.max(W, row.length);
    }
    const cubes = [];
    for (let y = 0; y < H; y++) {
      for (let z = 0; z < layers[y].length; z++) {
        const row = layers[y][z];
        for (let x = 0; x < row.length; x++) {
          const ch = row[x];
          if (ch === '.' || ch === ' ') continue;
          const lower = ch.toLowerCase();
          if (!/[a-z]/.test(lower)) throw new Error('Unknown cube "' + ch + '" in layer ' + y);
          cubes.push({ x, y, z, c: lower, hp: ch !== lower ? 2 : 1 });
        }
      }
    }
    const slots = def.slots || 5;
    const locks = (def.locks || []).map((l) => {
      if (!(l.slot >= 0 && l.slot < slots)) throw new Error('Lock slot ' + l.slot + ' is out of range');
      return { slot: l.slot, c: l.colour };
    });
    return {
      id: def.id,
      name: def.name || 'Untitled',
      intro: def.intro || null,
      W, H, D, cubes, slots, locks,
      lanes: (def.lanes || []).map((lane) => lane.map(parseBlaster)),
    };
  }

  class Game {
    constructor(level) {
      this.level = level;
      const { W, D, cubes } = level;
      const n = cubes.length;
      this.hp = new Uint8Array(n);
      this.exposed = new Uint8Array(n);
      this.remaining = {};
      this.byColour = {};
      // Each column (x, z) is a stack of cube indices from bottom to top.
      const cols = new Map();
      this.colOf = new Int32Array(n);
      this.posInCol = new Int32Array(n);
      cubes.forEach((cb, i) => {
        this.hp[i] = cb.hp;
        (this.byColour[cb.c] = this.byColour[cb.c] || []).push(i);
        this.remaining[cb.c] = (this.remaining[cb.c] || 0) + cb.hp;
        const key = cb.z * (W + 1) + cb.x;
        if (!cols.has(key)) cols.set(key, []);
        cols.get(key).push(i);
      });
      this.columns = [];
      for (const list of cols.values()) {
        list.sort((a, b) => cubes[a].y - cubes[b].y);
        const ci = this.columns.length;
        this.columns.push(list);
        list.forEach((i, j) => { this.colOf[i] = ci; this.posInCol[i] = j; });
        this.exposed[list[list.length - 1]] = 1;
      }
      const cx = (W - 1) / 2, cz = (D - 1) / 2;
      const r2 = (c) => (c.x - cx) ** 2 + (c.z - cz) ** 2;
      for (const c in this.byColour) {
        this.byColour[c].sort((a, b) => {
          const A = cubes[a], B = cubes[b];
          return (B.y - A.y) || (r2(B) - r2(A)) || (a - b);
        });
      }
      this.alive = n;
      this.laneIdx = level.lanes.map(() => 0);
      this.slots = new Array(level.slots).fill(null);
      this.locked = new Array(level.slots).fill(null);
      for (const l of level.locks) if (this.remaining[l.c] > 0) this.locked[l.slot] = l.c;
      this.nextId = 1;
    }

    /** Remove a cube (no rules applied; used by hit() and tools). The next cube down its column becomes reachable. */
    removeCube(i) {
      this.hp[i] = 0;
      this.exposed[i] = 0;
      this.alive--;
      const list = this.columns[this.colOf[i]];
      let top = -1;
      for (let j = list.length - 1; j >= 0; j--) if (this.hp[list[j]] > 0) { top = list[j]; break; }
      if (top >= 0) this.exposed[top] = 1;
    }

    hit(i) {
      const before = this.hp[i];
      this.hp[i] = before - 1;
      this.remaining[this.level.cubes[i].c]--;
      if (this.hp[i] === 0) { this.removeCube(i); return { kill: true, crack: false }; }
      return { kill: false, crack: before === 2 };
    }

    findTarget(c) {
      const list = this.byColour[c];
      if (!list) return -1;
      for (let j = 0; j < list.length; j++) {
        const i = list[j];
        if (this.hp[i] > 0 && this.exposed[i]) return i;
      }
      return -1;
    }

    front(lane) {
      const L = this.level.lanes[lane];
      return this.laneIdx[lane] < L.length ? L[this.laneIdx[lane]] : null;
    }

    freeSlot() {
      for (let s = 0; s < this.slots.length; s++) if (!this.slots[s] && !this.locked[s]) return s;
      return -1;
    }

    canDeploy(lane) { return !!this.front(lane) && this.freeSlot() >= 0; }

    canDeployAny() {
      if (this.freeSlot() < 0) return false;
      return this.level.lanes.some((_, l) => !!this.front(l));
    }

    deploy(lane) {
      const s = this.freeSlot();
      const b = this.front(lane);
      if (s < 0 || !b) return -1;
      this.laneIdx[lane]++;
      this.slots[s] = { id: this.nextId++, c: b.c, ammo: b.shots, shots: b.shots, lane };
      return s;
    }

    canFire(s) { const b = this.slots[s]; return !!b && this.findTarget(b.c) >= 0; }

    anyCanFire() {
      for (let s = 0; s < this.slots.length; s++) if (this.canFire(s)) return true;
      return false;
    }

    /** One volley: each active blaster, in slot order, fires one shot if it can. */
    tick() {
      const events = [];
      for (let s = 0; s < this.slots.length; s++) {
        const b = this.slots[s];
        if (!b) continue;
        const t = this.findTarget(b.c);
        if (t < 0) continue;
        const r = this.hit(t);
        b.ammo--;
        events.push({ type: 'shot', slot: s, id: b.id, c: b.c, cube: t, kill: r.kill, crack: r.crack, ammo: b.ammo });
        if (this.remaining[b.c] === 0 && r.kill) {
          events.push({ type: 'cleared', c: b.c });
          for (let s2 = 0; s2 < this.locked.length; s2++) {
            if (this.locked[s2] === b.c) { this.locked[s2] = null; events.push({ type: 'unlock', slot: s2 }); }
          }
        }
        if (b.ammo === 0) { this.slots[s] = null; events.push({ type: 'done', slot: s, id: b.id }); }
      }
      return events;
    }

    runToQuiescence() {
      let ticks = 0;
      while (this.anyCanFire()) { this.tick(); ticks++; }
      return ticks;
    }

    isWon() { return this.alive === 0; }
    isStuck() { return !this.isWon() && !this.anyCanFire() && !this.canDeployAny(); }

    snapshot() {
      return {
        hp: this.hp.slice(), exposed: this.exposed.slice(),
        laneIdx: this.laneIdx.slice(), slots: this.slots.map((b) => b && Object.assign({}, b)),
        locked: this.locked.slice(), remaining: Object.assign({}, this.remaining), alive: this.alive, nextId: this.nextId,
      };
    }

    restore(s) {
      this.hp.set(s.hp); this.exposed.set(s.exposed);
      this.laneIdx = s.laneIdx.slice();
      this.slots = s.slots.map((b) => b && Object.assign({}, b));
      this.locked = s.locked.slice();
      this.remaining = Object.assign({}, s.remaining);
      this.alive = s.alive;
      this.nextId = s.nextId;
    }

    /** Compact fingerprint of the puzzle state, for the solver's memo. */
    hash() {
      let h1 = 0x811c9dc5, h2 = 0x01000193 ^ 0x5bd1e995;
      const mix = (v) => {
        h1 = Math.imul(h1 ^ v, 0x01000193) >>> 0;
        h2 = Math.imul(h2 ^ (v + 0x9e37), 0x5bd1e995) >>> 0;
      };
      for (let i = 0; i < this.hp.length; i++) mix(this.hp[i]);
      for (const v of this.laneIdx) mix(v + 1000);
      for (const b of this.slots) mix(b ? b.c.charCodeAt(0) * 4096 + b.ammo : 7);
      return h1.toString(36) + ':' + h2.toString(36);
    }
  }

  /** Total hits needed per colour vs. total shots per colour. */
  function ammoBalance(level) {
    const need = {}, have = {};
    for (const c of level.cubes) need[c.c] = (need[c.c] || 0) + c.hp;
    for (const lane of level.lanes) for (const b of lane) have[b.c] = (have[b.c] || 0) + b.shots;
    const problems = [];
    for (const c of new Set(Object.keys(need).concat(Object.keys(have)))) {
      if ((need[c] || 0) !== (have[c] || 0)) problems.push(c + ': cubes need ' + (need[c] || 0) + ' shots, blasters carry ' + (have[c] || 0));
    }
    return problems;
  }

  /**
   * Depth-first search over deploy orders. Blasters are only deployed once
   * every active blaster has stopped firing, which a player can always do by
   * waiting, so any solution found is a real one.
   */
  function solve(level, opts) {
    const maxStates = (opts && opts.maxStates) || 400000;
    const g = new Game(level);
    const seen = new Set();
    const path = [];
    let states = 0, aborted = false;
    const lanes = level.lanes.map((_, i) => i);
    function dfs() {
      if (g.isWon()) return true;
      if (++states > maxStates) { aborted = true; return false; }
      const key = g.hash();
      if (seen.has(key)) return false;
      seen.add(key);
      if (g.freeSlot() < 0) return false;
      const open = lanes.filter((l) => g.front(l));
      const ready = (l) => (g.findTarget(g.front(l).c) >= 0 ? 1 : 0);
      open.sort((a, b) => ready(b) - ready(a));
      for (const lane of open) {
        const snap = g.snapshot();
        g.deploy(lane);
        g.runToQuiescence();
        path.push(lane);
        if (dfs()) return true;
        path.pop();
        g.restore(snap);
        if (aborted) return false;
      }
      return false;
    }
    const ok = dfs();
    return { solvable: ok, aborted: !ok && aborted, states, path: ok ? path.slice() : null };
  }

  /**
   * Plays a level with a simple policy and reports whether it was won.
   * 'greedy' prefers a blaster that can fire right away (like a hasty player);
   * 'random' picks any lane.
   */
  function playout(level, rng, policy) {
    const g = new Game(level);
    for (;;) {
      if (g.isWon()) return true;
      if (g.isStuck()) return false;
      const open = level.lanes.map((_, i) => i).filter((l) => g.front(l));
      let pool = open;
      if (policy !== 'random') {
        const ready = open.filter((l) => g.findTarget(g.front(l).c) >= 0);
        if (ready.length) pool = ready;
      }
      g.deploy(pool[Math.floor(rng() * pool.length)]);
      g.runToQuiescence();
    }
  }

  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  return { parseLevel, parseBlaster, Game, solve, playout, ammoBalance, mulberry32 };
});
