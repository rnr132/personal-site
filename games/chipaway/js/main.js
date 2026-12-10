/*
 * Chipaway: screens, controls, game loop and saved progress.
 * Progress and settings live only in this browser's localStorage.
 */
(function () {
  'use strict';
  const { PALETTE, ICONS } = window.ChipPalette;
  const E = window.ChipEngine;
  const S3 = window.Scene3D;
  const Sfx = window.Sfx;
  const $ = (id) => document.getElementById(id);

  const TICK = 0.085;          // seconds between volleys
  const UNDOS = 3;             // undo uses per attempt
  const STORE = 'chipaway:v1';

  // ---------- levels ----------
  const LEVELS = [];
  function addLevels(list, custom) {
    (list || []).forEach((def, k) => {
      try {
        const parsed = E.parseLevel(def);
        if (!def.id) throw new Error('missing id');
        LEVELS.push({ def, parsed, custom, n: k + 1 });
      } catch (err) {
        console.warn('Skipping level "' + (def && def.name) + '": ' + err.message);
      }
    });
  }
  addLevels(window.CHIP_LEVELS, false);
  addLevels(window.CHIP_CUSTOM_LEVELS, true);
  const BUILT_COUNT = LEVELS.filter((l) => !l.custom).length;

  // ---------- saved data ----------
  function fresh() { return { v: 1, done: {}, seen: {}, last: 0, settings: { sound: true, symbols: true, motion: null } }; }
  function load() {
    try {
      const raw = window.localStorage.getItem(STORE);
      if (raw) {
        const s = JSON.parse(raw);
        const f = fresh();
        return { v: 1, done: s.done || {}, seen: s.seen || {}, last: s.last | 0, settings: Object.assign(f.settings, s.settings || {}) };
      }
    } catch (err) { /* storage unavailable: play without saving */ }
    return fresh();
  }
  function persist() {
    try { window.localStorage.setItem(STORE, JSON.stringify(save)); } catch (err) { /* ignore */ }
  }
  let save = load();

  const isUnlocked = (i) => LEVELS[i].custom || i === 0 || !!save.done[LEVELS[i - 1].id] || !!save.done[LEVELS[i].def.id];
  LEVELS.forEach((l) => { l.id = l.def.id; });
  function firstOpen() {
    for (let i = 0; i < BUILT_COUNT; i++) if (!save.done[LEVELS[i].id]) return i;
    return Math.min(save.last, LEVELS.length - 1);
  }

  // ---------- icons ----------
  const NS = 'http://www.w3.org/2000/svg';
  function shape(name) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 64 64');
    svg.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', ICONS[name]);
    p.setAttribute('fill-rule', 'evenodd');
    svg.appendChild(p);
    return svg;
  }
  function glyph(id) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS(NS, 'use');
    u.setAttribute('href', '#' + id);
    svg.appendChild(u);
    return svg;
  }
  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function paint(e, c) {
    const P = PALETTE[c];
    e.style.setProperty('--c', P.hex);
    e.style.setProperty('--sym', P.light ? 'rgba(255,255,255,0.82)' : 'rgba(0,0,0,0.45)');
    if (P.light) e.classList.add('light');
  }
  const colourName = (c) => PALETTE[c].name;

  // ---------- state ----------
  let cur = -1;               // index into LEVELS
  let game = null;
  let mode = 'home';          // home | play
  let acc = 0, ended = false, popStep = 0;
  let attempt = 0;            // bumps on start/undo so stale timers do nothing
  let undoStack = [], undosLeft = UNDOS, totalHp = 1;
  let slotEls = [];
  let reduced = false;

  // ---------- settings ----------
  const mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  function applySettings() {
    const st = save.settings;
    reduced = st.motion === null ? !!(mq && mq.matches) : !!st.motion;
    document.documentElement.classList.toggle('reduce-motion', reduced);
    S3.setReducedMotion(reduced);
    S3.setSymbols(st.symbols);
    Sfx.setMuted(!st.sound);
    $('set-sound').checked = st.sound;
    $('set-symbols').checked = st.symbols;
    $('set-motion').checked = reduced;
  }
  if (mq && mq.addEventListener) mq.addEventListener('change', () => { if (save.settings.motion === null) applySettings(); });

  // ---------- layout ----------
  function layout() {
    const w = window.innerWidth, h = window.innerHeight;
    let top = 0, bottom = h;
    if (mode === 'play') {
      top = $('bar').getBoundingClientRect().bottom + 4;
      bottom = $('dock').getBoundingClientRect().top - 8;
    } else {
      top = Math.max(12, h * 0.04);
      bottom = $('home').querySelector('.home-inner').getBoundingClientRect().top - 6;
    }
    S3.resize(w, h, top, bottom);
    document.documentElement.style.setProperty('--glow-y', (((top + bottom) / 2 / h) * 100).toFixed(1) + '%');
  }

  // ---------- screens & modals ----------
  let modalReturn = null;
  const modalOpen = () => ['settings', 'help', 'intro', 'result'].some((id) => !$(id).hidden);
  function openModal(id) {
    modalReturn = document.activeElement;
    $(id).hidden = false;
    const f = $(id).querySelector('.btn.primary, button');
    if (f) f.focus();
  }
  function closeModal(id) {
    $(id).hidden = true;
    if (modalReturn && document.body.contains(modalReturn)) modalReturn.focus();
  }
  document.querySelectorAll('.modal').forEach((m) => {
    m.addEventListener('click', (e) => {
      if (e.target === m && m.id !== 'result') closeModal(m.id);
      if (e.target.closest('[data-close]')) { Sfx.click(); closeModal(m.id); }
    });
  });

  function showHome() {
    mode = 'home';
    $('bar').hidden = true; $('dock').hidden = true; $('levels').hidden = true; $('result').hidden = true;
    $('home').hidden = false;
    const i = firstOpen();
    const anyDone = Object.keys(save.done).length > 0;
    $('play-label').textContent = anyDone ? 'Continue: level ' + (i + 1) : 'Play';
    if (LEVELS[i]) { S3.setLevel(LEVELS[i].parsed); }
    requestAnimationFrame(layout);
  }

  function showLevels() {
    const grid = $('level-grid'), cgrid = $('custom-grid');
    grid.textContent = ''; cgrid.textContent = '';
    let done = 0;
    LEVELS.forEach((L, i) => {
      const open = isUnlocked(i);
      const isDone = !!save.done[L.id];
      if (isDone && !L.custom) done++;
      const b = el('button', 'lvl');
      b.type = 'button';
      if (isDone) b.classList.add('done');
      if (i === cur && mode === 'play') b.classList.add('current');
      b.disabled = !open;
      if (open) {
        b.append(el('span', 'num', String(L.custom ? L.n : i + 1)), el('span', 'nm', L.parsed.name));
        if (isDone) { const t = glyph('i-check'); t.setAttribute('class', 'tick'); b.append(t); }
        b.setAttribute('aria-label', 'Level ' + (L.custom ? L.n : i + 1) + ', ' + L.parsed.name + (isDone ? ', cleared' : ''));
        b.addEventListener('click', () => { Sfx.click(); $('levels').hidden = true; startLevel(i); });
      } else {
        const lk = glyph('i-lock'); lk.setAttribute('class', 'padlock');
        b.append(lk, el('span', 'nm', 'Level ' + (i + 1)));
        b.setAttribute('aria-label', 'Level ' + (i + 1) + ', locked');
      }
      (L.custom ? cgrid : grid).append(b);
    });
    $('custom-title').hidden = !LEVELS.some((l) => l.custom);
    $('levels-count').textContent = done + ' of ' + BUILT_COUNT + ' cleared';
    $('levels').hidden = false;
    const focusTarget = grid.querySelector('.current') || grid.querySelector('.lvl:not(:disabled):not(.done)') || $('btn-levels-close');
    focusTarget.focus();
  }

  let toastTimer = 0;
  function toast(text, c) {
    const t = $('toast');
    t.textContent = '';
    if (c) { const chip = el('span', 'chip'); paint(chip, c); chip.append(shape(PALETTE[c].icon)); t.append(chip); }
    t.append(document.createTextNode(text));
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
  }

  // ---------- level flow ----------
  const INTROS = {
    basics: { title: 'Clear the sculpture', text: 'Tap a blaster to send it to a slot. It lobs shots from above at cubes of its colour, but only at cubes with nothing on top. Slots are limited, so choose the order with care.', art: ['r', 'y', 'r'] },
    ice: { title: 'Ice cubes', text: 'Cubes in an ice shell take two hits. The first shot cracks the ice and the second clears the cube.', art: ['G'] },
    mystery: { title: 'Mystery blasters', text: 'A blaster marked ? keeps its colour hidden until it reaches the front of its lane. Plan for surprises.', art: ['?'] },
    lock: { title: 'Locked slot', text: 'One slot starts locked. It opens once every cube of the colour shown on the lock has been cleared.', art: ['lock'] },
  };

  function showIntro(key) {
    const it = INTROS[key];
    if (!it) return;
    $('intro-title').textContent = it.title;
    $('intro-text').textContent = it.text;
    const art = $('intro-art');
    art.textContent = '';
    for (const a of it.art) {
      const cube = el('span', 'cube');
      if (a === '?') { cube.style.setProperty('--c', '#6b7192'); cube.style.setProperty('--sym', '#fff'); cube.append(shape('question')); }
      else if (a === 'lock') { cube.style.setProperty('--c', 'rgba(0,0,0,0.3)'); cube.style.setProperty('--sym', '#b8bfe8'); cube.append(shape('lock')); }
      else { paint(cube, a.toLowerCase()); cube.append(shape(PALETTE[a.toLowerCase()].icon)); if (a !== a.toLowerCase()) cube.classList.add('ice'); }
      art.append(cube);
    }
    openModal('intro');
  }

  function startLevel(i) {
    cur = i;
    const L = LEVELS[i];
    save.last = i; persist();
    game = new E.Game(L.parsed);
    totalHp = L.parsed.cubes.reduce((a, c) => a + c.hp, 0);
    undoStack = []; undosLeft = UNDOS; acc = 0; ended = false; popStep = 0; attempt++;
    mode = 'play';
    $('home').hidden = true; $('levels').hidden = true; $('result').hidden = true;
    $('bar').hidden = false; $('dock').hidden = false;
    $('lvl-num').textContent = L.custom ? 'Your level ' + L.n : 'Level ' + (i + 1) + ' of ' + BUILT_COUNT;
    $('lvl-name').textContent = L.parsed.name;
    S3.setLevel(L.parsed);
    buildSlots();
    renderAll();
    requestAnimationFrame(layout);
    const intro = L.parsed.intro;
    if (intro && !save.seen[intro]) { save.seen[intro] = 1; persist(); showIntro(intro); }
    else if (!L.custom && i > 0 && L.parsed.slots < LEVELS[i - 1].parsed.slots) toast('Only ' + L.parsed.slots + ' slots on this one');
  }

  function buildSlots() {
    const wrap = $('slots');
    wrap.textContent = '';
    wrap.style.setProperty('--n', game.slots.length);
    slotEls = game.slots.map((_, s) => {
      const d = el('div', 'slot');
      d.setAttribute('role', 'listitem');
      wrap.append(d);
      return d;
    });
  }

  function blasterEl(b, kind, hidden) {
    const e = el(kind === 'front' ? 'button' : 'div', 'blaster ' + kind);
    if (hidden) {
      e.classList.add('mystery');
      e.append(shape('question'));
    } else {
      paint(e, b.c);
      e.append(shape(PALETTE[b.c].icon), el('span', 'n', String(b.shots != null ? b.shots : b.ammo)));
    }
    return e;
  }

  function renderLanes() {
    const wrap = $('lanes');
    wrap.textContent = '';
    const lanes = game.level.lanes;
    wrap.style.setProperty('--n', lanes.length);
    const full = game.freeSlot() < 0;
    lanes.forEach((lane, l) => {
      const col = el('div', 'lane');
      const k = game.laneIdx[l];
      const front = lane[k];
      if (!front) {
        col.classList.add('empty');
        const ph = el('div', 'blaster front');
        ph.setAttribute('aria-hidden', 'true');
        col.append(ph, el('div', 'more', 'Empty'));
      } else {
        const btn = blasterEl(front, 'front', false);
        btn.type = 'button';
        btn.dataset.lane = l;
        const nextB = lane[k + 1];
        btn.setAttribute('aria-label', 'Lane ' + (l + 1) + ': ' + colourName(front.c) + ' blaster, ' + front.shots + ' shots' +
          (nextB ? '. Next: ' + (nextB.mystery ? 'hidden' : colourName(nextB.c)) : '') + (full ? '. All slots are full' : ''));
        if (full) btn.setAttribute('aria-disabled', 'true');
        btn.addEventListener('click', () => deploy(l));
        col.append(btn);
        for (let j = 1; j <= 2; j++) if (lane[k + j]) col.append(blasterEl(lane[k + j], 'next', lane[k + j].mystery));
        const more = lane.length - k - 3;
        col.append(el('div', 'more', more > 0 ? '+' + more + ' more' : ''));
      }
      wrap.append(col);
    });
  }

  function renderSlots() {
    game.slots.forEach((b, s) => {
      const d = slotEls[s];
      const lockC = game.locked[s];
      d.classList.toggle('locked', !!lockC);
      d.classList.toggle('full', !!b);
      const current = d.querySelector('.blaster:not(.leaving)');
      if (lockC) {
        d.textContent = '';
        const lk = el('div', 'lock');
        const chip = el('span', 'chip');
        paint(chip, lockC); chip.append(shape(PALETTE[lockC].icon));
        lk.append(glyph('i-lock'), chip);
        d.append(lk);
        d.setAttribute('aria-label', 'Slot ' + (s + 1) + ': locked until every ' + colourName(lockC).toLowerCase() + ' cube is cleared');
        return;
      }
      const lockEl = d.querySelector('.lock');
      if (lockEl) lockEl.remove();
      if (!b) {
        if (current) {
          current.classList.add('leaving');
          const zz = d.querySelector('.zz');
          if (zz) zz.remove();
          setTimeout(() => current.remove(), reduced ? 0 : 320);
        }
        d.setAttribute('aria-label', 'Slot ' + (s + 1) + ': empty');
        return;
      }
      let be = current;
      if (!be || be.dataset.id !== String(b.id)) {
        d.querySelectorAll('.blaster, .zz').forEach((x) => x.remove());
        be = blasterEl(b, 'slot', false);
        be.dataset.id = b.id;
        d.append(be, el('span', 'zz', 'zz'));
      }
      be.querySelector('.n').textContent = b.ammo;
      const waiting = !game.canFire(s);
      be.classList.toggle('waiting', waiting);
      d.setAttribute('aria-label', 'Slot ' + (s + 1) + ': ' + colourName(b.c) + ' blaster, ' + b.ammo + ' shots left' + (waiting ? ', waiting for a reachable cube' : ''));
    });
  }

  function renderProgress() {
    let left = 0;
    for (const c in game.remaining) left += game.remaining[c];
    $('progress-fill').style.width = ((1 - left / totalHp) * 100).toFixed(1) + '%';
  }

  function renderUndo() {
    $('undo-count').textContent = undosLeft;
    $('btn-undo').disabled = !undoStack.length || undosLeft <= 0;
    $('btn-undo').setAttribute('aria-label', 'Undo last deploy, ' + undosLeft + ' left');
  }

  function renderAll() { renderLanes(); renderSlots(); renderProgress(); renderUndo(); }

  function nope() {
    Sfx.nope();
    const s = $('slots');
    s.classList.remove('nope'); void s.offsetWidth; s.classList.add('nope');
    toast('All slots are busy');
  }

  function deploy(l) {
    if (mode !== 'play' || ended || modalOpen()) return;
    Sfx.unlock();
    if (!game.front(l)) return;
    if (game.freeSlot() < 0) { nope(); return; }
    const btn = $('lanes').querySelector('[data-lane="' + l + '"]');
    const from = btn ? btn.getBoundingClientRect() : null;
    undoStack.push(game.snapshot());
    if (undoStack.length > 40) undoStack.shift();
    const s = game.deploy(l);
    Sfx.deploy();
    renderAll();
    acc = TICK * 0.5;
    const be = slotEls[s].querySelector('.blaster:not(.leaving)');
    if (from && be && !reduced && be.animate) {
      const to = be.getBoundingClientRect();
      const dx = from.left + from.width / 2 - (to.left + to.width / 2);
      const dy = from.top + from.height / 2 - (to.top + to.height / 2);
      be.animate([{ transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + (from.width / to.width).toFixed(2) + ')' }, { transform: 'none' }],
        { duration: 240, easing: 'cubic-bezier(.2,.9,.3,1.15)' });
    }
    const next = $('lanes').querySelector('[data-lane="' + l + '"]');
    if (next && document.activeElement === document.body) next.focus({ preventScroll: true });
  }

  function handle(events) {
    for (const ev of events) {
      if (ev.type === 'shot') {
        const d = slotEls[ev.slot];
        const r = d.getBoundingClientRect();
        S3.fire(r.left + r.width / 2, r.top + 6, ev.cube, ev.c, () => landed(ev));
        Sfx.shot();
        const be = d.querySelector('.blaster:not(.leaving)');
        if (be) {
          be.querySelector('.n').textContent = ev.ammo;
          be.classList.remove('fire'); void be.offsetWidth; be.classList.add('fire');
        }
      } else if (ev.type === 'cleared') {
        toast(colourName(ev.c) + ' cleared', ev.c);
        Sfx.cleared();
        S3.addShake(0.22);
      } else if (ev.type === 'unlock') {
        Sfx.unlockSlot();
        const d = slotEls[ev.slot];
        d.classList.remove('unlocking'); void d.offsetWidth; d.classList.add('unlocking');
        setTimeout(() => toast('Slot ' + (ev.slot + 1) + ' unlocked'), 700);
      }
    }
    renderSlots();
    renderProgress();
  }

  function landed(ev) {
    if (ev.kill) { S3.pop(ev.cube, ev.c); Sfx.pop(popStep++); }
    else if (ev.crack) { S3.crack(ev.cube); Sfx.crack(); }
  }

  function undo() {
    if (mode !== 'play' || !undoStack.length || undosLeft <= 0) { if (mode === 'play') Sfx.nope(); return; }
    game.restore(undoStack.pop());
    undosLeft--;
    attempt++;
    S3.cancelShots();
    S3.sync(game.hp);
    ended = false;
    acc = 0;
    $('result').hidden = true;
    renderAll();
    Sfx.undo();
    toast(undosLeft ? undosLeft + (undosLeft === 1 ? ' undo' : ' undos') + ' left' : 'That was your last undo');
  }

  function step(dt) {
    if (mode !== 'play' || !game || ended || modalOpen()) return;
    acc += dt;
    let fired = false;
    while (acc >= TICK) {
      acc -= TICK;
      if (!game.anyCanFire()) { acc = 0; break; }
      handle(game.tick());
      fired = true;
    }
    if (!fired && S3.inFlight() === 0) {
      const a = attempt;
      if (game.isWon()) { ended = true; setTimeout(() => { if (a === attempt) win(); }, 300); }
      else if (game.isStuck()) { ended = true; setTimeout(() => { if (a === attempt) lose(); }, 450); }
    }
  }

  function resultButton(label, icon, primary, onClick) {
    const b = el('button', 'btn' + (primary ? ' primary' : ''));
    b.type = 'button';
    if (icon) b.append(glyph(icon));
    b.append(document.createTextNode(label));
    b.addEventListener('click', () => { Sfx.click(); onClick(); });
    return b;
  }

  function showResult(kicker, title, text, buttons) {
    $('result-kicker').textContent = kicker;
    $('result-title').textContent = title;
    $('result-text').textContent = text;
    const box = $('result-actions');
    box.textContent = '';
    const [first, ...rest] = buttons;
    box.append(first);
    if (rest.length) { const row = el('div', 'row'); row.append(...rest); box.append(row); }
    openModal('result');
  }

  function nextIndex() {
    for (let j = cur + 1; j < LEVELS.length; j++) if (isUnlocked(j)) return j;
    return -1;
  }

  function win() {
    if (mode !== 'play') return;
    const L = LEVELS[cur];
    save.done[L.id] = 1; persist();
    S3.confetti(); S3.addShake(0.35); Sfx.win();
    const nx = nextIndex();
    const allDone = LEVELS.slice(0, BUILT_COUNT).every((l) => save.done[l.id]);
    const kicker = L.custom ? 'Your level ' + L.n : 'Level ' + (cur + 1) + ' of ' + BUILT_COUNT;
    const title = allDone && cur === BUILT_COUNT - 1 ? 'Every sculpture cleared!' : 'Sculpture cleared';
    const text = 'You chipped away the whole ' + L.parsed.name.toLowerCase() + '.';
    const buttons = [];
    if (nx >= 0) buttons.push(resultButton('Next level', 'i-next', true, () => startLevel(nx)));
    else buttons.push(resultButton('All levels', 'i-grid', true, () => { closeModal('result'); showLevels(); }));
    buttons.push(resultButton('Replay', 'i-restart', false, () => startLevel(cur)));
    if (nx >= 0) buttons.push(resultButton('Levels', 'i-grid', false, () => { closeModal('result'); showLevels(); }));
    const a = attempt;
    setTimeout(() => { if (a === attempt && mode === 'play') showResult(kicker, title, text, buttons); }, reduced ? 200 : 900);
  }

  function lose() {
    if (mode !== 'play') return;
    Sfx.lose();
    const L = LEVELS[cur];
    const buttons = [];
    if (undosLeft > 0 && undoStack.length) buttons.push(resultButton('Undo last deploy (' + undosLeft + ' left)', 'i-undo', true, undo));
    buttons.push(resultButton('Try again', 'i-restart', !buttons.length, () => startLevel(cur)));
    buttons.push(resultButton('Levels', 'i-grid', false, () => { closeModal('result'); showLevels(); }));
    showResult(L.custom ? 'Your level ' + L.n : 'Level ' + (cur + 1), 'Out of moves', 'Every slot holds a blaster with no cube it can reach.', buttons);
  }

  // ---------- wiring ----------
  function wire() {
    $('btn-play').addEventListener('click', () => { Sfx.unlock(); Sfx.click(); startLevel(firstOpen()); });
    $('btn-home-levels').addEventListener('click', () => { Sfx.unlock(); Sfx.click(); showLevels(); });
    $('btn-home-help').addEventListener('click', () => { Sfx.unlock(); Sfx.click(); openModal('help'); });
    $('btn-home-settings').addEventListener('click', () => { Sfx.unlock(); Sfx.click(); openModal('settings'); });
    $('btn-levels').addEventListener('click', () => { Sfx.click(); showLevels(); });
    $('btn-levels-close').addEventListener('click', () => {
      Sfx.click();
      $('levels').hidden = true;
      if (mode !== 'play') showHome();
      else if (ended) startLevel(cur);
      else $('btn-levels').focus();
    });
    $('btn-undo').addEventListener('click', undo);
    $('btn-restart').addEventListener('click', () => { Sfx.click(); startLevel(cur); });
    $('btn-help').addEventListener('click', () => { Sfx.click(); openModal('help'); });
    $('btn-settings').addEventListener('click', () => { Sfx.click(); openModal('settings'); });

    $('set-sound').addEventListener('change', (e) => { save.settings.sound = e.target.checked; persist(); applySettings(); Sfx.click(); });
    $('set-symbols').addEventListener('change', (e) => { save.settings.symbols = e.target.checked; persist(); applySettings(); });
    $('set-motion').addEventListener('change', (e) => { save.settings.motion = e.target.checked; persist(); applySettings(); });
    $('btn-reset').addEventListener('click', () => { $('reset-confirm').hidden = false; $('btn-reset-no').focus(); });
    $('btn-reset-no').addEventListener('click', () => { $('reset-confirm').hidden = true; $('btn-reset').focus(); });
    $('btn-reset-yes').addEventListener('click', () => {
      save = fresh();
      try { window.localStorage.removeItem(STORE); } catch (err) { /* ignore */ }
      $('reset-confirm').hidden = true;
      applySettings();
      closeModal('settings');
      showHome();
      toast('Progress reset');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        for (const id of ['intro', 'help', 'settings']) if (!$(id).hidden) { closeModal(id); return; }
        if (!$('levels').hidden) { $('btn-levels-close').click(); return; }
      }
      if (modalOpen() || !$('levels').hidden || e.metaKey || e.ctrlKey || e.altKey) return;
      if (mode === 'play') {
        if (/^[1-9]$/.test(e.key)) { const l = +e.key - 1; if (l < game.level.lanes.length) { e.preventDefault(); deploy(l); } }
        else if (e.key === 'u' || e.key === 'z') undo();
        else if (e.key === 'r') startLevel(cur);
      }
      if (e.key === 'ArrowLeft') S3.nudge(-0.3, 0);
      else if (e.key === 'ArrowRight') S3.nudge(0.3, 0);
      else if (e.key === 'ArrowUp') S3.nudge(0, -0.12);
      else if (e.key === 'ArrowDown') S3.nudge(0, 0.12);
    });
    document.addEventListener('pointerdown', () => Sfx.unlock(), { once: true });

    window.addEventListener('resize', layout);
    if (window.ResizeObserver) {
      const ro = new ResizeObserver(layout);
      ro.observe($('dock'));
      ro.observe($('home'));
    }
  }

  function webglFailed(err) {
    console.error(err);
    $('home').querySelector('.tag').textContent = 'Chipaway needs WebGL to draw its sculptures, and this browser could not start it. Try another browser, or turn on hardware acceleration.';
    $('home').querySelector('.home-actions').hidden = true;
  }

  // ---------- start ----------
  try {
    S3.init($('scene'));
  } catch (err) {
    webglFailed(err);
    return;
  }
  wire();
  applySettings();
  showHome();
  let last = performance.now();
  function loop(now) {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    step(dt);
    S3.frame(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Offline support when served over http(s). Not available from file:// or in sandboxed frames.
  window.addEventListener('load', () => {
    try {
      if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
    } catch (err) { /* sandboxed frames refuse service workers; the game still runs */ }
  });
})();
