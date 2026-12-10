/*
 * Sound effects, synthesised with the Web Audio API: no audio files.
 * The audio context starts on the first tap, as browsers require.
 */
(function (root) {
  'use strict';
  let ctx = null, master = null, noiseBuf = null;
  let muted = false;
  const last = {};

  function ensure() {
    if (muted) return null;
    try {
      if (!ctx) {
        const AC = root.AudioContext || root.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = 0.45;
        const comp = ctx.createDynamicsCompressor();
        master.connect(comp);
        comp.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { return null; }
    return ctx;
  }

  /** Skip a sound if the same kind played within `gap` seconds. */
  function throttle(kind, gap) {
    const now = ctx.currentTime;
    if (last[kind] && now - last[kind] < gap) return false;
    last[kind] = now;
    return true;
  }

  function tone(type, f0, f1, dur, vol, delay) {
    const t = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  function noise(dur, vol, freq, q, delay) {
    const t = ctx.currentTime + (delay || 0);
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(master);
    s.start(t); s.stop(t + dur);
  }

  const PENTA = [0, 2, 4, 7, 9, 12, 14, 16];
  const note = (n) => 392 * Math.pow(2, n / 12);

  const Sfx = {
    unlock() { ensure(); },
    setMuted(m) {
      muted = !!m;
      if (!ctx) return; // created on the first tap, not before
      if (muted && ctx.state === 'running') ctx.suspend();
      else if (!muted && ctx.state === 'suspended') ctx.resume();
    },
    shot() {
      if (!ensure() || !throttle('shot', 0.045)) return;
      tone('triangle', 520 + Math.random() * 80, 260, 0.09, 0.08);
    },
    pop(step) {
      if (!ensure() || !throttle('pop', 0.035)) return;
      const f = note(PENTA[(step || 0) % PENTA.length]);
      tone('sine', f * 2, f * 1.2, 0.12, 0.16);
      noise(0.05, 0.08, 2400, 1.2);
    },
    crack() {
      if (!ensure() || !throttle('crack', 0.05)) return;
      noise(0.12, 0.22, 5200, 0.8);
      tone('square', 1800, 900, 0.05, 0.03);
    },
    deploy() {
      if (!ensure()) return;
      tone('square', 180, 360, 0.08, 0.06);
      noise(0.04, 0.1, 900, 2);
    },
    nope() {
      if (!ensure()) return;
      tone('square', 150, 110, 0.16, 0.07);
    },
    cleared() {
      if (!ensure()) return;
      [0, 4, 7, 12].forEach((n, i) => tone('triangle', note(n + 5), note(n + 5), 0.18, 0.12, i * 0.06));
    },
    unlockSlot() {
      if (!ensure()) return;
      tone('sine', 660, 990, 0.14, 0.12); tone('sine', 990, 1320, 0.18, 0.08, 0.08);
    },
    undo() {
      if (!ensure()) return;
      tone('sine', 700, 350, 0.16, 0.1);
    },
    win() {
      if (!ensure()) return;
      [0, 4, 7, 12, 16, 19, 24].forEach((n, i) => tone('triangle', note(n), note(n), 0.3, 0.13, i * 0.08));
      [0, 7, 12].forEach((n) => tone('sine', note(n - 12), note(n - 12), 0.9, 0.06, 0.56));
    },
    lose() {
      if (!ensure()) return;
      [7, 4, 0, -5].forEach((n, i) => tone('triangle', note(n), note(n) * 0.97, 0.26, 0.1, i * 0.12));
    },
    click() {
      if (!ensure() || !throttle('click', 0.03)) return;
      tone('sine', 900, 700, 0.04, 0.05);
    },
  };
  root.Sfx = Sfx;
})(typeof self !== 'undefined' ? self : this);
