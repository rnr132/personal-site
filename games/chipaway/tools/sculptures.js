/*
 * Source models for the built-in levels. Each one is drawn with a few voxel
 * helpers (box, ellipsoid, cylinder, paint), then tools/build-levels.js turns it
 * into plain layer data and works out a blaster queue for it.
 *
 * Colour letters are listed in js/palette.js. An uppercase letter is an ice
 * cube, which needs two hits.
 */
'use strict';

class Vox {
  constructor() { this.m = new Map(); }
  key(x, y, z) { return x + ',' + y + ',' + z; }
  set(x, y, z, c) {
    x = Math.round(x); y = Math.round(y); z = Math.round(z);
    if (y < 0 || c == null) return this;
    this.m.set(this.key(x, y, z), c);
    return this;
  }
  del(x, y, z) { this.m.delete(this.key(x, y, z)); return this; }
  get(x, y, z) { return this.m.get(this.key(x, y, z)); }
  has(x, y, z) { return this.m.has(this.key(x, y, z)); }
  col(c, x, y, z) { return typeof c === 'function' ? c(x, y, z) : c; }
  box(x0, x1, y0, y1, z0, z1, c) {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.set(x, y, z, this.col(c, x, y, z));
    return this;
  }
  ell(cx, cy, cz, rx, ry, rz, c) {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++)
      for (let z = Math.floor(cz - rz); z <= Math.ceil(cz + rz); z++)
        for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
          const d = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 + ((z - cz) / rz) ** 2;
          if (d <= 1) this.set(x, y, z, this.col(c, x, y, z));
        }
    return this;
  }
  cyl(cx, cz, y0, y1, r, c) {
    for (let y = y0; y <= y1; y++) {
      const R = typeof r === 'function' ? r(y) : r;
      for (let z = Math.floor(cz - R); z <= Math.ceil(cz + R); z++)
        for (let x = Math.floor(cx - R); x <= Math.ceil(cx + R); x++)
          if ((x - cx) ** 2 + (z - cz) ** 2 <= R * R) this.set(x, y, z, this.col(c, x, y, z));
    }
    return this;
  }
  /** A cube is on the surface if a side or its top touches empty space. */
  isSurface(x, y, z) {
    const N = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    return N.some(([dx, dy, dz]) => y + dy >= 0 && !this.has(x + dx, y + dy, z + dz));
  }
  /** Recolour cubes; fn(x, y, z, colour, surface) returns a new letter, null to delete, or undefined to keep. */
  paint(fn) {
    const changes = [];
    for (const [k, c] of this.m) {
      const [x, y, z] = k.split(',').map(Number);
      const nc = fn(x, y, z, c, this.isSurface(x, y, z));
      if (nc !== undefined && nc !== c) changes.push([k, nc]);
    }
    for (const [k, nc] of changes) nc === null ? this.m.delete(k) : this.m.set(k, nc);
    return this;
  }
  toLayers() {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y1 = 0;
    for (const k of this.m.keys()) {
      const [x, y, z] = k.split(',').map(Number);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); y1 = Math.max(y1, y);
    }
    const layers = [];
    for (let y = 0; y <= y1; y++) {
      const rows = [];
      for (let z = z0; z <= z1; z++) {
        let row = '';
        for (let x = x0; x <= x1; x++) row += this.get(x, y, z) || '.';
        rows.push(row);
      }
      layers.push(rows);
    }
    return layers;
  }
}

/** Stable pseudo-random value in [0, 1) for a cell. */
function h(x, y, z, seed = 0) {
  let n = Math.imul(x * 374761393 + y * 668265263 + z * 2147483647 + seed * 974634899, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
const ang = (x, z) => Math.atan2(z, x) + Math.PI; // 0..2π
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const SCULPTURES = [
  {
    name: 'Gift box', intro: 'basics',
    build(V) {
      V.box(-2, 2, 0, 2, -2, 2, (x, y, z) => (x === 0 || z === 0 ? 'y' : 'r'));
      for (const [x, z] of [[-1, 0], [1, 0], [0, -1], [0, 1], [0, 0]]) V.set(x, 3, z, 'y');
      V.set(-1, 4, 0, 'y').set(1, 4, 0, 'y');
    },
  },
  {
    name: 'Toadstool',
    build(V) {
      V.cyl(0, 0, 0, 3, 1.3, 'w');
      V.ell(0, 3.5, 0, 4.2, 3.2, 4.2, (x, y) => (y >= 4 ? 'r' : null));
      const spots = [[0, 6, 0], [2, 5, 2], [-3, 5, 1], [1, 5, -3], [-2, 5, -2], [3, 4, -1], [-1, 4, 3], [3, 5, 1]];
      V.paint((x, y, z, c, s) => {
        if (c !== 'r') return;
        if (y === 4 && !s) return 'n';
        if (s && y === 4 && !V.has(x, 3, z) && x * x + z * z < 9) return 'n';
        if (s && spots.some((p) => dist(p, [x, y, z]) < 1.25)) return 'w';
      });
    },
  },
  {
    name: 'Duckling',
    build(V) {
      V.ell(0, 1.5, 0, 2.5, 1.8, 3.2, 'y');
      V.set(0, 3, -3, 'y').set(0, 4, -3, 'y');
      V.ell(0, 4.5, 1.5, 2, 2, 2, 'y');
      for (const x of [-1, 0, 1]) V.set(x, 4, 4, 'o');
      V.set(0, 4, 5, 'o');
      V.set(-1, 5, 3, 'd').set(1, 5, 3, 'd');
      V.set(-1, 0, 3, 'o').set(1, 0, 3, 'o');
    },
  },
  {
    name: 'Cupcake',
    build(V) {
      V.cyl(0, 0, 0, 2, (y) => 2.4 + y * 0.35, 'n');
      V.ell(0, 3, 0, 3.4, 2.7, 3.4, (x, y) => (y >= 3 ? 'n' : null));
      V.set(0, 6, 0, 'r').set(0, 7, 0, 'r');
      V.paint((x, y, z, c, s) => {
        if (!s || c !== 'n') return;
        if (y <= 2) return Math.floor((ang(x, z) / (2 * Math.PI)) * 10) % 2 ? 'k' : 'w';
        const r = h(x, y, z, 4);
        return r < 0.1 ? 'y' : r < 0.2 ? 't' : 'k';
      });
    },
  },
  {
    name: 'Snowman',
    build(V) {
      V.ell(0, 2, 0, 2.7, 2.7, 2.7, 'w');
      V.ell(0, 5.5, 0, 1.95, 1.95, 1.95, 'w');
      V.ell(0, 8.2, 0, 1.7, 1.7, 1.7, 'w');
      V.cyl(0, 0, 7, 7, 1.7, 'r');
      V.set(1, 6, 2, 'r').set(1, 5, 2, 'r');
      V.cyl(0, 0, 10, 10, 2.1, 'd');
      V.cyl(0, 0, 11, 12, 1.3, 'd');
      V.set(0, 8, 2, 'o').set(0, 8, 3, 'o');
      V.set(-1, 9, 1, 'd').set(1, 9, 1, 'd');
      V.set(0, 5, 1, 'd').set(0, 4, 1, 'd');
      for (const sx of [-1, 1]) V.set(2 * sx, 6, 0, 'n').set(3 * sx, 7, 0, 'n').set(3 * sx, 8, 0, 'n');
    },
  },
  {
    name: 'Potted cactus',
    build(V) {
      V.cyl(0, 0, 0, 2, 2.3, (x, y) => 'o');
      V.paint((x, y, z, c, s) => (!s || (y === 2 && x * x + z * z <= 2) ? 'n' : undefined));
      V.cyl(0, 0, 3, 9, 1.1, 'g');
      for (const p of [[-2, 5], [-3, 5], [-3, 6], [-3, 7], [2, 6], [3, 6], [3, 7], [3, 8]]) V.set(p[0], p[1], 0, 'g');
      for (const [x, z] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) V.set(x, 10, z, 'k');
      V.set(0, 10, 0, 'y');
    },
  },
  {
    name: 'Lighthouse',
    build(V) {
      V.ell(0, 0, 0, 4.3, 1.7, 4.3, 'd');
      V.cyl(0, 0, 2, 11, (y) => 2.3 - (y - 2) * 0.07, (x, y) => (Math.floor((y - 2) / 2) % 2 ? 'w' : 'r'));
      V.paint((x, y, z, c, s) => (y >= 2 && y <= 11 && !s ? null : undefined));
      V.set(0, 2, 2, 'n').set(0, 3, 2, 'n');
      V.set(2, 7, 0, 'b').set(-2, 9, 0, 'b').set(0, 5, -2, 'b');
      V.cyl(0, 0, 12, 12, 2.3, 'd');
      V.cyl(0, 0, 13, 14, 1.2, 'y');
      V.cyl(0, 0, 15, 15, 1.2, 'r');
      V.set(0, 16, 0, 'r');
    },
  },
  {
    name: 'Apple',
    build(V) {
      V.ell(0, 3, 0, 3.4, 3.2, 3.4, 'w');
      V.paint((x, y, z, c, s) => (s ? 'r' : x === 0 && z === 0 && y >= 2 && y <= 4 ? 'n' : undefined));
      V.set(0, 7, 0, 'n').set(0, 8, 0, 'n');
      V.set(1, 7, 0, 'g').set(2, 7, 0, 'g').set(1, 7, 1, 'g').set(2, 8, 0, 'g');
    },
  },
  {
    name: 'Frosty pine', intro: 'ice',
    build(V) {
      V.cyl(0, 0, 0, 1, 0.6, 'n');
      const tiers = [[2, 3.7], [5, 2.9], [8, 2.1]];
      for (const [y0, r] of tiers) for (let i = 0; i < 3; i++) V.cyl(0, 0, y0 + i, y0 + i, r - i * 0.9, 'g');
      V.set(0, 11, 0, 'y');
      V.paint((x, y, z, c, s) => {
        if (c !== 'g') return;
        if (!V.has(x, y + 1, z) && (y === 10 || h(x, y, z, 3) < 0.4)) return 'w';
        if (s && (y === 2 || y === 5 || y === 8)) return 'G';
        if (s && h(x, y, z, 9) < 0.12) return 'r';
      });
    },
  },
  {
    name: 'Hot air balloon',
    build(V) {
      V.box(-1, 1, 0, 1, -1, 1, 'n');
      for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) V.set(x, 2, z, 'd').set(x, 3, z, 'd');
      V.ell(0, 8, 0, 3.7, 4.2, 3.7, (x, y, z) => (y >= 4 ? (y >= 11 ? 'b' : Math.floor((ang(x, z) / (2 * Math.PI)) * 8) % 2 ? 'r' : 'y') : null));
      V.paint((x, y, z, c, s) => (!s && y >= 5 ? null : undefined));
    },
  },
  {
    name: 'Rocket',
    build(V) {
      V.box(-3, 3, 0, 0, -3, 3, 'd');
      V.cyl(0, 0, 1, 9, 2.3, 'w');
      V.paint((x, y, z, c, s) => (y >= 1 && y <= 9 && !s ? 'y' : undefined));
      V.cyl(0, 0, 10, 10, 1.8, 'r'); V.cyl(0, 0, 11, 11, 1.1, 'r'); V.set(0, 12, 0, 'r');
      for (const [x, y] of [[0, 6], [0, 7], [-1, 6], [-1, 7]]) V.set(x, y, 2, 'b');
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        V.set(3 * dx, 1, 3 * dz, 'r').set(3 * dx, 2, 3 * dz, 'r').set(3 * dx, 3, 3 * dz, 'r').set(4 * dx, 1, 4 * dz, 'r');
      }
      V.cyl(0, 0, 9, 9, 2.3, 'r');
    },
  },
  {
    name: 'Clownfish',
    build(V) {
      V.box(-1, 1, 0, 0, -1, 1, 'k'); V.set(0, 1, 0, 'k');
      V.ell(0, 4, 0, 4, 2.4, 1.7, (x) => (x === 2 || x === -1 ? 'w' : 'o'));
      for (let y = 2; y <= 6; y++) V.set(-5, y, 0, 'o');
      for (const y of [1, 2, 6, 7]) V.set(-6, y, 0, 'd');
      for (let y = 3; y <= 5; y++) V.set(-4, y, 0, 'w');
      V.set(0, 7, 0, 'o').set(-1, 7, 0, 'o').set(-2, 7, 0, 'o').set(-2, 6, 0, 'o');
      V.set(3, 5, 1, 'd').set(3, 5, -1, 'd');
      V.set(1, 3, 2, 'o').set(1, 3, -2, 'o');
    },
  },
  {
    name: 'Ice cream',
    build(V) {
      V.cyl(0, 0, 0, 5, (y) => 0.6 + y * 0.45, (x, y, z) => ((x + y + z) % 2 === 0 ? 'n' : 'o'));
      V.ell(0, 7, 0, 2.7, 2.4, 2.7, 'k');
      V.ell(0, 10.2, 0, 2.2, 2, 2.2, 'w');
      V.paint((x, y, z, c, s) => (c === 'w' && s && y >= 11 && h(x, y, z, 2) < 0.45 ? 'n' : undefined));
      V.set(0, 13, 0, 'r');
    },
  },
  {
    name: 'Cottage',
    build(V) {
      V.box(-4, 4, 0, 0, -4, 4, 'g');
      V.box(-3, 3, 1, 4, -2, 2, 'w');
      V.paint((x, y, z, c) => (y >= 1 && y <= 4 && Math.abs(x) <= 2 && Math.abs(z) <= 1 ? null : undefined));
      V.set(0, 1, 2, 'n').set(0, 2, 2, 'n');
      for (const x of [-2, 2]) V.set(x, 3, 2, 'b').set(x, 3, -2, 'b');
      for (let y = 5; y <= 8; y++) V.box(-4, 4, y, y, -(8 - y), 8 - y, 'r');
      V.paint((x, y, z, c, s) => (c === 'r' && !s && Math.abs(x) <= 3 ? null : undefined));
      for (let y = 7; y <= 9; y++) V.set(2, y, -1, 'd');
    },
  },
  {
    name: 'Penguin', intro: 'mystery',
    build(V) {
      V.ell(0, 4, 0, 2.6, 4.2, 2.3, 'd');
      V.paint((x, y, z, c, s) => (s && z >= 1 && Math.abs(x) <= 1 && y <= 6 && y >= 1 ? 'w' : undefined));
      V.set(-1, 6, 2, 'w').set(1, 6, 2, 'w');
      V.set(0, 5, 3, 'o');
      V.set(-1, 0, 2, 'o').set(1, 0, 2, 'o');
      for (const sx of [-1, 1]) V.set(3 * sx, 3, 0, 'd').set(3 * sx, 4, 0, 'd');
    },
  },
  {
    name: 'Jack-o-lantern',
    build(V) {
      V.ell(0, 3, 0, 4.2, 3.1, 4.2, 'o');
      V.paint((x, y, z, c, s) => (s ? undefined : 'y'));
      const face = [[-2, 4], [-1, 4], [-2, 5], [2, 4], [1, 4], [2, 5], [-2, 2], [-1, 1], [0, 1], [1, 1], [2, 2], [0, 2]];
      V.paint((x, y, z, c, s) => (s && z >= 2 && face.some(([fx, fy]) => fx === x && fy === y) ? 'd' : undefined));
      V.set(0, 7, 0, 'g').set(0, 8, 0, 'g').set(1, 7, 0, 'g');
    },
  },
  {
    name: 'Robot',
    build(V) {
      V.box(-1, 1, 0, 1, -1, 1, 'd');
      V.box(-3, 3, 2, 7, -2, 2, 'b');
      V.box(-2, 2, 3, 6, -1, 1, 'y');
      V.set(-2, 5, 2, 'y').set(-1, 5, 2, 'y').set(1, 5, 2, 'y').set(2, 5, 2, 'y');
      for (let x = -2; x <= 2; x++) V.set(x, 3, 2, x % 2 ? 'd' : 'w');
      for (const sx of [-1, 1]) V.set(4 * sx, 4, 0, 't').set(4 * sx, 5, 0, 't').set(4 * sx, 4, 1, 't').set(4 * sx, 5, -1, 't');
      V.set(0, 8, 0, 'd').set(0, 9, 0, 'd').set(0, 10, 0, 'r');
    },
  },
  {
    name: 'Sailboat',
    build(V) {
      V.box(-5, 5, 0, 0, -3, 3, (x, y, z) => (h(x, y, z, 3) < 0.18 ? 'w' : 'b'));
      V.box(-3, 3, 1, 1, -1, 1, 'r');
      V.box(-4, 4, 2, 2, -1, 1, (x, y, z) => (Math.abs(x) < 4 && z === 0 ? 'n' : 'r'));
      for (let y = 3; y <= 12; y++) V.set(0, y, 0, 'n');
      for (let y = 4; y <= 11; y++) for (let x = 1; x <= 1 + Math.floor((11 - y) * 0.6); x++) V.set(x, y, 0, 'w');
      for (let y = 4; y <= 9; y++) for (let x = -1; x >= -1 - Math.floor((9 - y) * 0.45); x--) V.set(x, y, 0, 'w');
      V.set(1, 12, 0, 'r').set(2, 12, 0, 'r');
    },
  },
  {
    name: 'Windmill',
    build(V) {
      V.box(-4, 4, 0, 0, -4, 4, 'g');
      V.cyl(0, 0, 1, 9, (y) => 2.6 - y * 0.12, 'w');
      V.set(0, 1, 2, 'n').set(0, 2, 2, 'n').set(1, 5, 2, 'b').set(-1, 3, -2, 'b');
      V.cyl(0, 0, 10, 10, 1.9, 'r'); V.cyl(0, 0, 11, 11, 1, 'r');
      V.set(0, 8, 2, 'd').set(0, 8, 3, 'd');
      for (let i = 1; i <= 4; i++) {
        const c = i === 4 ? 'r' : i % 2 ? 'w' : 'n';
        V.set(i, 8, 3, c).set(-i, 8, 3, c).set(0, 8 + i, 3, c).set(0, 8 - i, 3, c);
      }
    },
  },
  {
    name: 'Frog', intro: 'lock',
    build(V) {
      V.cyl(0, 0, 0, 0, 4.3, 't');
      V.del(0, 0, 4).del(0, 0, 3).del(1, 0, 4).del(-1, 0, 4);
      V.ell(0, 2.4, 0, 2.7, 1.8, 2.5, (x, y) => (y >= 1 ? 'g' : null));
      V.paint((x, y, z, c, s) => (c === 'g' && s && z >= 2 && y <= 2 ? 'y' : undefined));
      for (const sx of [-1, 1]) {
        V.set(sx, 4, 0, 'w').set(sx, 4, 1, 'w').set(sx, 5, 0, 'w').set(sx, 4, 2, 'd');
        V.set(3 * sx, 1, -1, 'g').set(3 * sx, 1, 0, 'g').set(2 * sx, 1, 2, 'g');
      }
      V.set(0, 2, 3, 'k').set(0, 2, 4, 'k');
    },
  },
  {
    name: 'Strawberry',
    build(V) {
      const R = [1.1, 2.1, 2.8, 3.2, 3.4, 3.4, 3.1, 2.5];
      V.cyl(0, 0, 0, 7, (y) => R[y], 'k');
      V.paint((x, y, z, c, s) => (s ? (h(x, y, z, 7) < 0.16 ? 'y' : 'r') : x === 0 && z === 0 ? 'w' : undefined));
      for (const [x, z] of [[1, 0], [2, 0], [-1, 0], [-2, 0], [0, 1], [0, 2], [0, -1], [0, -2], [1, 1], [-1, -1], [1, -1], [-1, 1], [0, 0]]) V.set(x, 8, z, 'g');
      V.set(0, 9, 0, 'g');
    },
  },
  {
    name: 'Cocoa mug',
    build(V) {
      V.cyl(0, 0, 0, 6, 3.2, 'b');
      V.paint((x, y, z, c) => (y >= 1 && x * x + z * z <= 4.5 ? (y === 6 ? null : 'n') : undefined));
      V.paint((x, y, z, c, s) => (c === 'b' && s && y === 3 ? 'w' : undefined));
      for (const [x, z] of [[0, 0], [1, -1], [-1, 1]]) V.set(x, 6, z, 'w');
      for (const [x, y] of [[4, 2], [5, 2], [5, 3], [5, 4], [4, 5], [5, 5]]) V.set(x, y, 0, 'b');
    },
  },
  {
    name: 'Castle tower',
    build(V) {
      V.box(-4, 4, 0, 0, -4, 4, 'g');
      V.cyl(0, 0, 1, 9, 3, 'w');
      V.paint((x, y, z, c, s) => (c === 'w' && !s ? 'n' : undefined));
      for (const y of [4, 5, 7]) V.set(0, y, 3, 'd').set(0, y, -3, 'd').set(3, y, 0, 'd').set(-3, y, 0, 'd');
      V.set(0, 1, 3, 'n').set(0, 2, 3, 'n');
      V.cyl(0, 0, 10, 10, 3, (x, y, z) => (Math.floor((ang(x, z) / (2 * Math.PI)) * 12) % 2 ? 'w' : null));
      V.cyl(0, 0, 10, 10, 2.4, 'p'); V.cyl(0, 0, 11, 11, 1.8, 'p'); V.cyl(0, 0, 12, 12, 1.2, 'p'); V.set(0, 13, 0, 'p');
      V.set(0, 14, 0, 'd').set(0, 15, 0, 'd').set(1, 15, 0, 'y').set(2, 15, 0, 'y').set(1, 14, 0, 'y');
    },
  },
  {
    name: 'Ringed planet',
    build(V) {
      V.box(-1, 1, 0, 0, -1, 1, 'd'); V.set(0, 1, 0, 'd').set(0, 2, 0, 'd');
      V.ell(0, 6, 0, 3.6, 3.6, 3.6, (x, y, z) => (dist([x, y, z], [0, 6, 0]) < 1.8 ? 'r' : 'o'));
      V.paint((x, y, z, c, s) => (s && c === 'o' ? (h(x >> 1, y >> 1, z >> 1, 5) < 0.4 ? 'g' : 'b') : undefined));
      for (let z = -6; z <= 6; z++) for (let x = -6; x <= 6; x++) {
        const r = Math.hypot(x, z);
        if (r >= 4.6 && r <= 6.1) V.set(x, 6 + Math.round(x * 0.3), z, r > 5.4 ? 'y' : 'O');
      }
    },
  },
  {
    name: 'Owl',
    build(V) {
      V.box(-5, 5, 0, 1, -1, 0, 'd');
      V.ell(0, 5.4, 0, 2.8, 3.5, 2.4, (x, y) => (y >= 2 ? 'n' : null));
      V.paint((x, y, z, c, s) => (s && z >= 1 && y <= 4 && Math.abs(x) <= 1 ? 'w' : undefined));
      V.paint((x, y, z, c, s) => {
        if (!s || z < 1) return;
        for (const ex of [-1.4, 1.4]) {
          const d = Math.hypot(x - ex, y - 6.4);
          if (d < 0.8) return 'd';
          if (d < 1.6) return 'y';
        }
      });
      V.set(0, 5, 3, 'o');
      V.set(-2, 9, 0, 'n').set(2, 9, 0, 'n');
      V.set(-1, 2, 2, 'o').set(1, 2, 2, 'o');
    },
  },
  {
    name: 'Beehive',
    build(V) {
      const R = [3.4, 3.8, 3.8, 3.6, 3.2, 2.8, 2.2, 1.5, 0.8];
      V.cyl(0, 0, 0, 8, (y) => R[y], (x, y) => (y % 2 ? 'o' : 'y'));
      V.paint((x, y, z, c, s) => (s ? undefined : 'O'));
      V.set(-1, 1, 3, 'd').set(0, 1, 3, 'd').set(1, 1, 3, 'd').set(0, 2, 3, 'd');
      for (const [x, y, z] of [[5, 6, 2], [-5, 4, -1], [3, 9, -3]]) V.set(x, y, z, 'y').set(x + 1, y, z, 'd');
    },
  },
  {
    name: 'Bonsai',
    build(V) {
      V.box(-4, 4, 0, 1, -2, 2, 'b');
      V.paint((x, y, z) => (y === 1 && Math.abs(x) <= 3 && Math.abs(z) <= 1 ? 'n' : undefined));
      for (const [x, y] of [[0, 2], [0, 3], [1, 4], [1, 5], [0, 6], [-1, 7], [1, 6], [2, 7]]) V.set(x, y, 0, 'n');
      const leaf = (x, y, z) => (h(x, y, z, 11) < 0.22 ? 'k' : 'g');
      V.ell(-2, 8, 0, 2.6, 1.4, 2.1, leaf);
      V.ell(2.5, 7.5, 0, 2, 1.2, 1.8, leaf);
      V.ell(0, 10, 0, 1.9, 1.2, 1.6, leaf);
      V.paint((x, y, z, c, s) => (c === 'g' && !s ? 'G' : undefined));
    },
  },
  {
    name: 'Roadster',
    build(V) {
      V.box(-4, 4, 1, 2, -2, 2, 'r');
      V.box(-2, 1, 3, 4, -2, 2, 'r');
      V.paint((x, y, z, c, s) => {
        if (!s) return 'n';
        if (y >= 3 && y <= 3 && (Math.abs(z) === 2 || x === 1 || x === -2)) return 'b';
        if (y === 4 && c === 'r') return 'w';
      });
      V.set(4, 2, 1, 'y').set(4, 2, -1, 'y').set(-4, 2, 1, 'o').set(-4, 2, -1, 'o');
      for (const x of [-3, -2, 2, 3]) for (const z of [-3, 3]) V.set(x, 0, z, 'd').set(x, 1, z, 'd');
    },
  },
  {
    name: 'Whale',
    build(V) {
      V.box(-6, 6, 0, 0, -3, 3, (x, y, z) => (h(x, y, z, 6) < 0.2 ? 'w' : 't'));
      V.ell(0, 3.5, 0, 5, 2.6, 2.6, 'b');
      V.paint((x, y, z, c, s) => (c === 'b' && s && y <= 2 ? 'w' : undefined));
      V.set(3, 4, 2, 'd').set(3, 4, -2, 'd');
      V.set(-6, 4, 0, 'b').set(-7, 5, 0, 'b').set(-7, 5, 1, 'b').set(-7, 5, -1, 'b').set(-8, 6, 2, 'b').set(-8, 6, -2, 'b');
      for (let y = 6; y <= 8; y++) V.set(2, y, 0, 'W');
      V.set(1, 9, 0, 'w').set(3, 9, 0, 'w').set(2, 9, 1, 'w').set(2, 9, -1, 'w');
    },
  },
  {
    name: 'Paper lantern',
    build(V) {
      V.cyl(0, 0, 0, 1, 1.6, 'd');
      V.ell(0, 5.6, 0, 3.5, 4.2, 3.5, (x, y) => (y >= 2 ? 'r' : null));
      V.paint((x, y, z, c, s) => (c !== 'r' ? undefined : !s ? 'o' : y === 3 || y === 8 ? 'y' : Math.floor((ang(x, z) / (2 * Math.PI)) * 12) % 3 === 0 ? 'R' : undefined));
      V.cyl(0, 0, 10, 10, 1.6, 'd');
      V.set(0, 11, 0, 'd');
    },
  },
  {
    name: 'Birthday cake',
    build(V) {
      V.cyl(0, 0, 0, 0, 5.3, 'w');
      V.cyl(0, 0, 1, 6, 4.3, (x, y) => (y <= 2 ? 'n' : y === 3 ? 'w' : y <= 5 ? 'k' : 'w'));
      V.paint((x, y, z, c, s) => (y >= 1 && y <= 5 && s && y > 0 ? 'k' : undefined));
      V.paint((x, y, z, c, s) => (y === 6 ? 'w' : undefined));
      V.paint((x, y, z, c, s) => (y === 1 && s && c === 'k' && h(x, y, z, 8) < 0.5 ? 'K' : undefined));
      const candles = [[2, 0, 'b'], [-2, 0, 't'], [0, 2, 'p'], [0, -2, 'y']];
      for (const [x, z, c] of candles) V.set(x, 7, z, c).set(x, 8, z, c).set(x, 9, z, 'o');
    },
  },
  {
    name: 'Rainbow totem',
    build(V) {
      const cols = ['p', 'b', 't', 'g', 'y', 'o', 'r'];
      cols.forEach((c, i) => {
        const y0 = i * 2;
        const inner = cols[(i + 1) % cols.length];
        V.box(-2, 2, y0, y0 + 1, -2, 2, (x, y, z) => (Math.abs(x) <= 1 && Math.abs(z) <= 1 ? inner : i % 2 && (Math.abs(x) + Math.abs(z)) === 4 ? c.toUpperCase() : c));
        const side = i % 2 ? 1 : -1;
        V.set(-1, y0 + 1, 2 * side, 'd').set(1, y0 + 1, 2 * side, 'd').set(0, y0, 2 * side, 'w');
      });
      for (const sx of [-1, 1]) V.set(3 * sx, 12, 0, 'k').set(4 * sx, 13, 0, 'k').set(3 * sx, 13, 0, 'k');
      V.set(0, 14, 0, 'y').set(0, 15, 0, 'Y');
    },
  },
];

module.exports = { SCULPTURES, Vox, h };
