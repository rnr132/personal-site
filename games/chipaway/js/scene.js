/*
 * Chipaway 3D scene: the sculpture on its turntable, lobbed shots, particles,
 * and drag-to-turn. Knows nothing about the rules; main.js tells it what to show.
 */
(function (root) {
  'use strict';
  const T = root.THREE;
  const { PALETTE, ICONS } = root.ChipPalette;
  const KEYS = Object.keys(PALETTE);
  const COLOR = {};
  for (const k of KEYS) COLOR[k] = new T.Color(PALETTE[k].hex);
  const ICE = new T.Color('#e3f6ff');
  const WHITE = new T.Color('#ffffff');

  let canvas, renderer, scene, camera, turn, sculpt, table, rim, foot, blob, sun;
  let baseCubeGeo, cubeMat, iceGeo, iceMat;
  let cubeMesh = null, iceMesh = null, level = null, n = 0;
  let basePos, scale, popT, iceOf, iceAlive;
  const popping = new Set();
  const iconOn = { value: 1 };
  let reduced = false;

  let yaw = 0.55, yawVel = 0, pitch = 0.5, dist = 20, lookY = 3, fitR = 6;
  let viewW = 1, viewH = 1, freeTop = 0, freeBottom = 1;
  let idle = 10, dragging = false, lastX = 0, lastY = 0, lastT = 0;
  let shake = 0;

  const m4 = new T.Matrix4(), v3 = new T.Vector3(), v3b = new T.Vector3(), dummy = new T.Object3D();
  const tmpCol = new T.Color();

  // ---------- shots ----------
  const MAX_SHOTS = 90, TRAIL = 4;
  let shotMesh;
  const shots = [];

  // ---------- particles ----------
  const MAX_P = 600;
  let partMesh;
  const P = {
    pos: new Float32Array(MAX_P * 3), vel: new Float32Array(MAX_P * 3), rot: new Float32Array(MAX_P * 3),
    spin: new Float32Array(MAX_P * 3), life: new Float32Array(MAX_P), max: new Float32Array(MAX_P),
    size: new Float32Array(MAX_P), grav: new Float32Array(MAX_P), next: 0, live: 0,
  };

  function makeAtlas() {
    const S = 64;
    const c = document.createElement('canvas');
    c.width = S * KEYS.length; c.height = S;
    const g = c.getContext('2d');
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, S);
    g.fillStyle = '#fff';
    KEYS.forEach((k, i) => {
      g.save(); g.translate(i * S, 0);
      g.fill(new Path2D(ICONS[PALETTE[k].icon]), 'evenodd');
      g.restore();
    });
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.NoColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  function radialTexture(inner, outer) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, inner); grd.addColorStop(1, outer);
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }

  function init(el) {
    canvas = el;
    renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(root.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.setClearColor(0x000000, 0);

    scene = new T.Scene();
    camera = new T.PerspectiveCamera(30, 1, 0.1, 400);

    scene.add(new T.HemisphereLight(0xfff1dc, 0x3b4fb0, 2.1));
    sun = new T.DirectionalLight(0xfff4e6, 2.7);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.radius = 3;
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    const rimLight = new T.DirectionalLight(0x9fb4ff, 0.9);
    rimLight.position.set(-8, 6, -10);
    scene.add(rimLight);

    turn = new T.Group();
    scene.add(turn);
    sculpt = new T.Group();
    turn.add(sculpt);

    table = new T.Mesh(new T.CylinderGeometry(1, 1, 0.5, 64), new T.MeshStandardMaterial({ color: '#c99d6e', roughness: 0.9 }));
    table.position.y = -0.25;
    table.receiveShadow = true;
    rim = new T.Mesh(new T.CylinderGeometry(1, 1, 0.34, 64), new T.MeshStandardMaterial({ color: '#ff7a59', roughness: 0.6 }));
    rim.position.y = -0.62;
    foot = new T.Mesh(new T.CylinderGeometry(0.55, 0.75, 1.2, 40), new T.MeshStandardMaterial({ color: '#16205e', roughness: 0.9 }));
    foot.position.y = -1.35;
    turn.add(table, rim, foot);

    blob = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: radialTexture('rgba(5,8,30,0.55)', 'rgba(5,8,30,0)'), transparent: true, depthWrite: false }));
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = -1.95;
    scene.add(blob);

    const atlas = makeAtlas();
    baseCubeGeo = new T.RoundedBoxGeometry(0.97, 0.97, 0.97, 3, 0.11);
    cubeMat = new T.MeshStandardMaterial({ roughness: 0.5, metalness: 0 });
    cubeMat.onBeforeCompile = (sh) => {
      sh.uniforms.uAtlas = { value: atlas };
      sh.uniforms.uIconN = { value: KEYS.length };
      sh.uniforms.uIconOn = iconOn;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 aIcon;\nvarying vec2 vIcon;\nvarying vec2 vIconUv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIcon = aIcon;\nvIconUv = uv;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uAtlas;\nuniform float uIconN;\nuniform float uIconOn;\nvarying vec2 vIcon;\nvarying vec2 vIconUv;')
        .replace('#include <color_fragment>', [
          '#include <color_fragment>',
          'vec2 iuv = (vIconUv - 0.5) / 0.6 + 0.5;',
          'if (uIconOn > 0.5 && iuv.x > 0.0 && iuv.x < 1.0 && iuv.y > 0.0 && iuv.y < 1.0) {',
          '  float m = texture2D(uAtlas, vec2((iuv.x + vIcon.x) / uIconN, iuv.y)).r;',
          '  vec3 tgt = vIcon.y > 0.5 ? mix(diffuseColor.rgb, vec3(1.0), 0.38) : diffuseColor.rgb * 0.6;',
          '  diffuseColor.rgb = mix(diffuseColor.rgb, tgt, m * 0.85);',
          '}',
        ].join('\n'));
    };
    iceGeo = new T.RoundedBoxGeometry(1.07, 1.07, 1.07, 2, 0.16);
    iceMat = new T.MeshStandardMaterial({ color: ICE, transparent: true, opacity: 0.55, roughness: 0.12, metalness: 0.05, depthWrite: false, emissive: '#7fb8d8', emissiveIntensity: 0.25 });

    shotMesh = new T.InstancedMesh(new T.SphereGeometry(1, 12, 8), new T.MeshBasicMaterial({ toneMapped: false }), MAX_SHOTS * TRAIL);
    shotMesh.frustumCulled = false;
    shotMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < MAX_SHOTS * TRAIL; i++) { shotMesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); shotMesh.setColorAt(i, WHITE); }
    scene.add(shotMesh);

    partMesh = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ roughness: 0.6 }), MAX_P);
    partMesh.frustumCulled = false;
    partMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    for (let i = 0; i < MAX_P; i++) { partMesh.setMatrixAt(i, m4.makeScale(0, 0, 0)); partMesh.setColorAt(i, WHITE); }
    scene.add(partMesh);

    bindInput();
  }

  // ---------- level ----------
  function disposeLevel() {
    if (cubeMesh) { sculpt.remove(cubeMesh); cubeMesh.geometry.dispose(); cubeMesh.dispose(); cubeMesh = null; }
    if (iceMesh) { sculpt.remove(iceMesh); iceMesh.dispose(); iceMesh = null; }
    popping.clear();
  }

  function setLevel(L) {
    disposeLevel();
    level = L; n = L.cubes.length;
    const cx = (L.W - 1) / 2, cz = (L.D - 1) / 2;
    basePos = new Float32Array(n * 3);
    scale = new Float32Array(n).fill(1);
    popT = new Float32Array(n).fill(-1);
    iceOf = new Int32Array(n).fill(-1);
    const icon = new Float32Array(n * 2);
    const geo = baseCubeGeo.clone();
    cubeMesh = new T.InstancedMesh(geo, cubeMat, n);
    let iceCount = 0;
    L.cubes.forEach((c, i) => {
      basePos[i * 3] = c.x - cx; basePos[i * 3 + 1] = c.y + 0.5; basePos[i * 3 + 2] = c.z - cz;
      cubeMesh.setColorAt(i, COLOR[c.c] || WHITE);
      icon[i * 2] = KEYS.indexOf(c.c);
      icon[i * 2 + 1] = PALETTE[c.c] && PALETTE[c.c].light ? 1 : 0;
      if (c.hp > 1) iceOf[i] = iceCount++;
    });
    geo.setAttribute('aIcon', new T.InstancedBufferAttribute(icon, 2));
    cubeMesh.castShadow = cubeMesh.receiveShadow = true;
    cubeMesh.frustumCulled = false;
    cubeMesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    sculpt.add(cubeMesh);
    iceAlive = new Uint8Array(n);
    if (iceCount) {
      iceMesh = new T.InstancedMesh(iceGeo, iceMat, iceCount);
      iceMesh.frustumCulled = false;
      iceMesh.renderOrder = 2;
      sculpt.add(iceMesh);
    }
    for (let i = 0; i < n; i++) { iceAlive[i] = iceOf[i] >= 0 ? 1 : 0; writeCube(i); }

    const R = Math.hypot(L.W, L.D) / 2 + 0.9;
    table.scale.set(R, 1, R);
    rim.scale.set(R * 1.02, 1, R * 1.02);
    foot.scale.set(R * 0.5, 1, R * 0.5);
    blob.scale.set(R * 2.6, R * 2.6, 1);
    lookY = L.H * 0.42;
    fitR = Math.max(R * 1.02, Math.hypot(R * 0.9, L.H * 0.55 + 0.6));
    const s = sun.shadow.camera, ext = R + L.H * 0.4 + 1;
    s.left = -ext; s.right = ext; s.top = ext; s.bottom = -ext; s.near = 0.5; s.far = 80;
    s.updateProjectionMatrix();
    sun.position.set(R * 0.5 + 3, L.H + 22, R * 0.7 + 5);
    sun.target.position.set(0, 0, 0);
    yaw = 0.55; yawVel = 0;
    cancelShots();
    clearParticles();
    layoutCamera();
  }

  function writeCube(i) {
    const s = Math.max(0, scale[i]);
    m4.makeScale(s, s, s);
    m4.setPosition(basePos[i * 3], basePos[i * 3 + 1], basePos[i * 3 + 2]);
    cubeMesh.setMatrixAt(i, m4);
    cubeMesh.instanceMatrix.needsUpdate = true;
    const k = iceOf[i];
    if (k >= 0 && iceMesh) {
      const si = iceAlive[i] && s > 0 ? s : 0;
      m4.makeScale(si, si, si);
      m4.setPosition(basePos[i * 3], basePos[i * 3 + 1], basePos[i * 3 + 2]);
      iceMesh.setMatrixAt(k, m4);
      iceMesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Make every cube match the rules' state (after undo or restart). */
  function sync(hp) {
    popping.clear();
    for (let i = 0; i < n; i++) {
      scale[i] = hp[i] > 0 ? 1 : 0;
      popT[i] = -1;
      iceAlive[i] = iceOf[i] >= 0 && hp[i] >= 2 ? 1 : 0;
      writeCube(i);
    }
  }

  function cubeWorld(i, out) {
    out.set(basePos[i * 3], basePos[i * 3 + 1], basePos[i * 3 + 2]);
    return out.applyMatrix4(sculpt.matrixWorld);
  }

  // ---------- effects ----------
  function pop(i, key) {
    popT[i] = 0;
    popping.add(i);
    cubeWorld(i, v3);
    burst(v3, COLOR[key] || WHITE, reduced ? 3 : 8, 5.5, 0.2);
  }

  function crack(i) {
    iceAlive[i] = 0;
    writeCube(i);
    cubeWorld(i, v3);
    burst(v3, ICE, reduced ? 3 : 9, 6, 0.14);
  }

  function burst(at, color, count, speed, size) {
    for (let k = 0; k < count; k++) {
      const p = P.next; P.next = (P.next + 1) % MAX_P;
      const a = Math.random() * Math.PI * 2, up = 0.4 + Math.random() * 0.9;
      P.pos[p * 3] = at.x + (Math.random() - 0.5) * 0.6;
      P.pos[p * 3 + 1] = at.y + (Math.random() - 0.5) * 0.6;
      P.pos[p * 3 + 2] = at.z + (Math.random() - 0.5) * 0.6;
      const sp = speed * (0.5 + Math.random() * 0.6);
      P.vel[p * 3] = Math.cos(a) * sp * 0.6; P.vel[p * 3 + 1] = up * sp; P.vel[p * 3 + 2] = Math.sin(a) * sp * 0.6;
      P.rot[p * 3] = Math.random() * 6; P.rot[p * 3 + 1] = Math.random() * 6; P.rot[p * 3 + 2] = 0;
      P.spin[p * 3] = (Math.random() - 0.5) * 14; P.spin[p * 3 + 1] = (Math.random() - 0.5) * 14;
      P.life[p] = 0; P.max[p] = 0.55 + Math.random() * 0.45;
      P.size[p] = size * (0.7 + Math.random() * 0.7);
      P.grav[p] = 1;
      partMesh.setColorAt(p, color);
    }
    partMesh.instanceColor.needsUpdate = true;
  }

  function confetti() {
    if (reduced) return;
    const top = new T.Vector3(0, (level ? level.H : 6) + 1.5, 0);
    const keys = KEYS.filter((k) => k !== 'd' && k !== 'n');
    for (let k = 0; k < 180; k++) {
      const p = P.next; P.next = (P.next + 1) % MAX_P;
      const a = Math.random() * Math.PI * 2, sp = 3 + Math.random() * 7;
      P.pos[p * 3] = top.x; P.pos[p * 3 + 1] = top.y; P.pos[p * 3 + 2] = top.z;
      P.vel[p * 3] = Math.cos(a) * sp; P.vel[p * 3 + 1] = 6 + Math.random() * 9; P.vel[p * 3 + 2] = Math.sin(a) * sp;
      P.rot[p * 3] = Math.random() * 6; P.rot[p * 3 + 1] = Math.random() * 6;
      P.spin[p * 3] = (Math.random() - 0.5) * 10; P.spin[p * 3 + 1] = (Math.random() - 0.5) * 10;
      P.life[p] = 0; P.max[p] = 1.8 + Math.random() * 1.2;
      P.size[p] = 0.16 + Math.random() * 0.18;
      P.grav[p] = 0.45;
      partMesh.setColorAt(p, COLOR[keys[k % keys.length]]);
    }
    partMesh.instanceColor.needsUpdate = true;
  }

  function clearParticles() {
    P.life.fill(0); P.max.fill(0);
    for (let i = 0; i < MAX_P; i++) partMesh.setMatrixAt(i, m4.makeScale(0, 0, 0));
    partMesh.instanceMatrix.needsUpdate = true;
  }

  function addShake(a) { if (!reduced) shake = Math.min(0.6, shake + a); }

  function screenToWorld(sx, sy, frac, out) {
    out.set((sx / viewW) * 2 - 1, -(sy / viewH) * 2 + 1, 0.5).unproject(camera);
    out.sub(camera.position).normalize();
    return out.multiplyScalar(dist * frac).add(camera.position);
  }

  /** Lob a shot from a screen point (the slot) to cube i. onLand runs when it arrives. */
  function fire(sx, sy, i, key, onLand) {
    if (shots.length >= MAX_SHOTS) { onLand(); return; }
    // Start from the slot's spot on screen, at roughly the sculpture's depth, and
    // arc high enough that the shot drops onto the cube from above.
    const from = screenToWorld(sx, sy, 0.82, new T.Vector3());
    cubeWorld(i, v3);
    const arc = Math.max(1.4, (v3.y - from.y) * 0.4 + 1.2);
    shots.push({ from, i, t: 0, dur: reduced ? 0.22 : 0.34 + Math.random() * 0.08, col: COLOR[key] || WHITE, onLand, arc });
  }

  function cancelShots() { shots.length = 0; }
  function inFlight() { return shots.length; }

  // ---------- camera & input ----------
  function resize(w, h, top, bottom) {
    viewW = Math.max(1, w); viewH = Math.max(1, h);
    freeTop = top; freeBottom = Math.max(top + 100, bottom);
    renderer.setSize(viewW, viewH, false);
    layoutCamera();
  }

  function layoutCamera() {
    camera.aspect = viewW / viewH;
    const avail = Math.min(freeBottom - freeTop, viewW * 0.94);
    const tanHalf = Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    dist = (fitR * viewH) / (Math.max(80, avail) * tanHalf) * 1.04;
    const offY = viewH / 2 - (freeTop + freeBottom) / 2;
    camera.setViewOffset(viewW, viewH, 0, offY, viewW, viewH);
    camera.updateProjectionMatrix();
    placeCamera(0, 0);
  }

  function placeCamera(jx, jy) {
    camera.position.set(jx, lookY + Math.sin(pitch) * dist + jy, Math.cos(pitch) * dist);
    camera.lookAt(jx * 0.5, lookY + jy * 0.5, 0);
  }

  function bindInput() {
    canvas.addEventListener('pointerdown', (e) => {
      dragging = true; lastX = e.clientX; lastY = e.clientY; lastT = performance.now();
      yawVel = 0; idle = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    canvas.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const now = performance.now();
      const dx = e.clientX - lastX, dy = e.clientY - lastY;
      const d = 7 / Math.max(320, Math.min(viewW, viewH));
      yaw += dx * d;
      pitch = Math.min(1.25, Math.max(0.12, pitch + dy * d * 0.7));
      const dt = Math.max(1, now - lastT) / 1000;
      yawVel = yawVel * 0.5 + ((dx * d) / dt) * 0.5;
      lastX = e.clientX; lastY = e.clientY; lastT = now; idle = 0;
    });
    const end = () => { dragging = false; if (performance.now() - lastT > 80) yawVel = 0; };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
  }

  function nudge(dy, dp) { yaw += dy; pitch = Math.min(1.25, Math.max(0.12, pitch + dp)); idle = 0; yawVel = 0; }

  // ---------- frame ----------
  function frame(dt) {
    dt = Math.min(dt, 0.05);
    idle += dt;
    if (!dragging) {
      yaw += yawVel * dt;
      yawVel *= Math.exp(-3.2 * dt);
      if (!reduced && idle > 3) yaw += 0.13 * dt * Math.min(1, (idle - 3) / 2);
    }
    turn.rotation.y = yaw;
    let jx = 0, jy = 0;
    if (shake > 0.001) {
      jx = (Math.random() - 0.5) * shake; jy = (Math.random() - 0.5) * shake;
      shake *= Math.exp(-9 * dt);
    }
    placeCamera(jx, jy);
    turn.updateMatrixWorld(true);

    // cube pops: a quick swell, then shrink away
    if (popping.size) {
      for (const i of popping) {
        popT[i] += dt / 0.2;
        const t = popT[i];
        scale[i] = t >= 1 ? 0 : t < 0.3 ? 1 + 0.22 * (t / 0.3) : 1.22 * (1 - (t - 0.3) / 0.7);
        writeCube(i);
        if (t >= 1) { popT[i] = -1; popping.delete(i); }
      }
    }

    // shots
    for (let k = 0; k < MAX_SHOTS; k++) {
      const s = shots[k];
      for (let j = 0; j < TRAIL; j++) {
        const idx = k * TRAIL + j;
        if (!s) { shotMesh.setMatrixAt(idx, m4.makeScale(0, 0, 0)); continue; }
        const e = s.t - j * 0.05;
        if (e < 0) { shotMesh.setMatrixAt(idx, m4.makeScale(0, 0, 0)); continue; }
        cubeWorld(s.i, v3b);
        v3.copy(s.from).lerp(v3b, e);
        v3.y += s.arc * 4 * e * (1 - e);
        const sc = 0.2 * (1 - j * 0.22);
        m4.makeScale(sc, sc, sc).setPosition(v3);
        shotMesh.setMatrixAt(idx, m4);
        shotMesh.setColorAt(idx, j === 0 ? s.col : tmpCol.copy(s.col).lerp(WHITE, 0.3 * j));
      }
    }
    shotMesh.instanceMatrix.needsUpdate = true;
    if (shotMesh.instanceColor) shotMesh.instanceColor.needsUpdate = true;
    for (let k = shots.length - 1; k >= 0; k--) {
      const s = shots[k];
      s.t += dt / s.dur;
      if (s.t >= 1) { shots.splice(k, 1); s.onLand(); }
    }

    // particles
    let any = false;
    for (let p = 0; p < MAX_P; p++) {
      if (P.max[p] <= 0) continue;
      P.life[p] += dt;
      if (P.life[p] >= P.max[p]) { P.max[p] = 0; partMesh.setMatrixAt(p, m4.makeScale(0, 0, 0)); any = true; continue; }
      P.vel[p * 3 + 1] -= 20 * P.grav[p] * dt;
      const drag = Math.exp(-0.8 * dt);
      P.vel[p * 3] *= drag; P.vel[p * 3 + 2] *= drag;
      P.pos[p * 3] += P.vel[p * 3] * dt; P.pos[p * 3 + 1] += P.vel[p * 3 + 1] * dt; P.pos[p * 3 + 2] += P.vel[p * 3 + 2] * dt;
      if (P.pos[p * 3 + 1] < 0.05 && Math.hypot(P.pos[p * 3], P.pos[p * 3 + 2]) < table.scale.x) {
        P.pos[p * 3 + 1] = 0.05; P.vel[p * 3 + 1] *= -0.3; P.vel[p * 3] *= 0.6; P.vel[p * 3 + 2] *= 0.6;
      }
      P.rot[p * 3] += P.spin[p * 3] * dt; P.rot[p * 3 + 1] += P.spin[p * 3 + 1] * dt;
      const fade = Math.min(1, (P.max[p] - P.life[p]) / 0.25);
      dummy.position.set(P.pos[p * 3], P.pos[p * 3 + 1], P.pos[p * 3 + 2]);
      dummy.rotation.set(P.rot[p * 3], P.rot[p * 3 + 1], 0);
      dummy.scale.setScalar(P.size[p] * fade);
      dummy.updateMatrix();
      partMesh.setMatrixAt(p, dummy.matrix);
      any = true;
    }
    if (any) partMesh.instanceMatrix.needsUpdate = true;

    renderer.render(scene, camera);
  }
  function setReducedMotion(b) { reduced = !!b; if (reduced) shake = 0; }
  function setSymbols(b) { iconOn.value = b ? 1 : 0; }

  root.Scene3D = { init, setLevel, sync, pop, crack, fire, confetti, addShake, cancelShots, inFlight, resize, frame, nudge, setReducedMotion, setSymbols };
})(typeof self !== 'undefined' ? self : this);
