/*
 * Colours used in level data. Each colour also has its own symbol, which is
 * drawn on blasters and (optionally) on cubes, so no colour is told apart by
 * hue alone. `light` marks symbols drawn lighter than the base colour (on dark
 * colours) rather than darker.
 */
(function (root) {
  const PALETTE = {
    r: { name: 'Red', hex: '#e5484d', icon: 'circle' },
    o: { name: 'Orange', hex: '#f5862e', icon: 'triangle' },
    y: { name: 'Yellow', hex: '#f5c932', icon: 'star' },
    g: { name: 'Green', hex: '#45b55a', icon: 'diamond' },
    t: { name: 'Teal', hex: '#1fb0a2', icon: 'hexagon', light: true },
    b: { name: 'Blue', hex: '#3f78dc', icon: 'plus', light: true },
    p: { name: 'Purple', hex: '#8d5cd6', icon: 'square', light: true },
    k: { name: 'Pink', hex: '#f282b4', icon: 'heart' },
    w: { name: 'Cream', hex: '#f1eadb', icon: 'ring' },
    d: { name: 'Charcoal', hex: '#3d414d', icon: 'cross', light: true },
    n: { name: 'Brown', hex: '#9a5d36', icon: 'bars', light: true },
  };

  function starPath(cx, cy, R, r, n) {
    let d = '';
    for (let i = 0; i < n * 2; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / n;
      const rad = i % 2 ? r : R;
      d += (i ? 'L' : 'M') + (cx + Math.cos(a) * rad).toFixed(1) + ' ' + (cy + Math.sin(a) * rad).toFixed(1);
    }
    return d + 'Z';
  }

  // 64×64 symbol paths, shared by the DOM (SVG) and the cube texture (Path2D).
  const ICONS = {
    circle: 'M32 11a21 21 0 1 1 0 42a21 21 0 1 1 0-42z',
    triangle: 'M32 8L56 52H8Z',
    star: starPath(32, 34, 25, 11, 5),
    diamond: 'M32 6L56 32L32 58L8 32Z',
    hexagon: 'M32 7L54 19.5V44.5L32 57L10 44.5V19.5Z',
    plus: 'M25 8H39V25H56V39H39V56H25V39H8V25H25Z',
    square: 'M11 11H53V53H11Z',
    heart: 'M32 55C9 39 5 26 13 17C20 10 28 12 32 19C36 12 44 10 51 17C59 26 55 39 32 55Z',
    ring: 'M32 8a24 24 0 1 1 0 48a24 24 0 1 1 0-48zM32 21a11 11 0 1 0 0 22a11 11 0 1 0 0-22z',
    cross: 'M17 8L32 23L47 8L56 17L41 32L56 47L47 56L32 41L17 56L8 47L23 32L8 17Z',
    bars: 'M9 10H55V22H9ZM9 26H55V38H9ZM9 42H55V54H9Z',
    question: 'M22 24C22 13 42 11 42 23C42 31 34 31 34 39V42H29V37C29 28 37 29 37 23C37 18 27 18 27 24ZM28 47H35V54H28Z',
    lock: 'M20 28V22a12 12 0 0 1 24 0V28H49V56H15V28ZM26 28H38V22a6 6 0 0 0-12 0Z',
  };

  const KEYS = Object.keys(PALETTE);
  const api = { PALETTE, ICONS, KEYS };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.ChipPalette = api;
})(typeof self !== 'undefined' ? self : this);
