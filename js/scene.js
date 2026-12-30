/* The canvas behind everything: the sea on the way down, then the arena. */
(function (root) {
  if (root.KrillScene) return; // the 3D view is running
  const Maps = root.KrillMaps;
  const { krill, shade, INK } = root.KrillArt, S = root.KrillSim, { TIERS } = root.KrillGear;
  const TAU = Math.PI * 2, cv = document.getElementById('sea'), c = cv.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let W = 0, H = 0, t = 0, depth = 0, goal = 0, mode = 'home', crew = [], me = 0;
  let A = null, shake = 0, hurtFlash = 0;
  const motes = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: .3 + Math.random() * .7, p: Math.random() * TAU }));

  function resize() {
    const d = Math.min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    cv.width = W * d; cv.height = H * d; c.setTransform(d, 0, 0, d, 0, 0);
  }
  addEventListener('resize', resize); resize();

  const mix = (a, b, f) => a.map((v, i) => Math.round(v + (b[i] - v) * f));
  const TOP = [[18, 126, 145], [9, 82, 110], [9, 48, 76], [7, 24, 40]], BOT = [[10, 88, 108], [6, 52, 80], [5, 28, 48], [3, 10, 20]];
  const ramp = (r, d) => { const x = Math.min(2.999, d * 3), i = Math.floor(x); return `rgb(${mix(r[i], r[i + 1], x - i)})`; };

  function sea(dt) {
    depth += (goal - depth) * Math.min(1, dt * 1.6);
    const g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, ramp(TOP, depth)); g.addColorStop(1, ramp(BOT, depth));
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    if (depth < .7) { // sunbeams die out on the way down
      c.save(); c.globalAlpha = .13 * (1 - depth / .7); c.fillStyle = '#e9fff4';
      for (let i = 0; i < 6; i++) { const x = W * (i / 5) + Math.sin(t * .2 + i * 2) * 40; c.beginPath(); c.moveTo(x - 20, -10); c.lineTo(x + 34 + i * 6, -10); c.lineTo(x - 130 + i * 10, H); c.lineTo(x - 300, H); c.fill(); }
      c.restore();
    }
    const sinking = (goal - depth) * 900;
    for (const m of motes) {
      m.y -= (.008 + Math.max(0, sinking) / 700) * m.z * dt; if (m.y < -.02) { m.y = 1.02; m.x = Math.random(); }
      const glow = depth > .5 ? .35 + .35 * Math.sin(t * 2 + m.p) : .3;
      c.fillStyle = depth > .5 ? `rgba(216,255,94,${glow * m.z})` : `rgba(233,255,250,${glow * m.z})`;
      c.beginPath(); c.arc(m.x * W + Math.sin(t * .5 + m.p) * 12, m.y * H, 2.6 * m.z, 0, TAU); c.fill();
    }
  }

  function home() {
    const wide = W > 900, x = wide ? W * .74 : W * .5, y = wide ? H * .5 : Math.min(160, H * .19), s = wide ? Math.min(5, W / 375) : Math.min(2.1, W / 215), gap = s * 50;
    const b = Math.sin(t * 1.6) * 5, clash = (t * .6) % 1;
    // a burst where the two weapons meet
    c.save(); c.translate(x, y); c.rotate(t * .1); c.fillStyle = '#ffe27a'; c.beginPath();
    for (let i = 0; i < 24; i++) { const a = i / 24 * TAU, r = s * (i % 2 ? 9 : 17 + Math.sin(t * 5 + i) * 2); c.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
    c.fill(); c.restore();
    krill(c, x - gap, y + b + s * 5, { color: '#ff6b4a', aim: -.14, scale: s * .86, t, wid: 'lance', tier: 4, kit: { shell: { id: 'spike', tier: 2 }, fins: null } });
    krill(c, x + gap, y - b - s * 3, { color: '#4fd1ff', aim: Math.PI - .1, scale: s * .86, t: t + 1, wid: 'claw', tier: 5, kit: { shell: null, fins: { id: 'fly', tier: 3 } } });
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 1, r = clash * s * 42; c.globalAlpha = 1 - clash; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(x + Math.cos(a) * r, y + Math.sin(a) * r - clash * 20, s * 2.2, 0, TAU); c.stroke(); }
    c.globalAlpha = 1;
  }

  function descent() { // everyone sinks together, wearing what they have picked so far
    // Phones need the whole screen for the gear cards.
    if (!crew.length || H < 560 || (W < 800 && document.getElementById('ui').className === 'reveal')) return;
    const n = crew.length, s = Math.min(1.25, W / n / 104), y = H - 46 * s - 20;
    crew.forEach((p, i) => {
      const x = W / 2 + (i - (n - 1) / 2) * Math.min(150, (W - 20) / n), w = p.kit && p.kit.weapon;
      krill(c, x, y + Math.sin(t * 1.7 + i * 1.3) * 7, { color: p.color, aim: .12 * Math.sin(t + i), scale: s, t: t + i, wid: w ? w.id : 'none', tier: w ? w.tier : -1, kit: p.kit });
      if (W / n > 74) { c.fillStyle = p.id === me ? '#fff' : 'rgba(255,255,255,.75)'; c.font = '700 13px Atkinson,sans-serif'; c.textAlign = 'center'; c.fillText(p.name, x, H - 10); }
    });
  }

  /* ---- arena ---- */
  function startArena(msg, roster) {
    A = { corals: msg.layout.corals.map((o, i) => ({ ...o, art: coral(o, i) })), map: msg.layout, T: 0, info: new Map(), snaps: [], parts: [], texts: [], rings: [], zaps: [], me: null, cam: { x: 0, y: 0, s: 1 }, offset: null, flash: new Map() };
    for (const k of msg.kits) { const p = roster.find(q => q.id === k.id) || { name: '?', color: '#ffffff' }; A.info.set(k.id, { ...p, kit: k.kit, speed: k.speed }); }
    mode = 'arena'; goal = depth = 1;
  }
  function coral(o, i) { // each coral is pre-drawn once
    const k = document.createElement('canvas'), q = 2, P = o.r + 22; k.width = k.height = P * 2 * q;
    const g = k.getContext('2d'); g.scale(q, q); g.translate(P, P);
    const col = o.kind === 'keg' ? '#d8362f' : o.kind === 'hull' || o.kind === 'mast' || o.kind === 'crate' ? '#8d6240' : ['#c2456b', '#d9713c', '#7d4fb0', '#2f8f86'][i % 4];
    g.fillStyle = 'rgba(0,8,14,.4)'; g.beginPath(); g.ellipse(6, 10, o.r + 6, o.r + 4, 0, 0, TAU); g.fill();
    const n = Math.round(o.r / 4.5);
    for (const [r0, f, sz] of [[.8, -.45, .34], [.62, -.2, .3], [.36, 0, .28], [.1, .22, .24]]) {
      for (let j = 0; j < n; j++) {
        const a = j / n * TAU + r0 * 5 + i; g.fillStyle = shade(col, f); g.beginPath(); g.arc(Math.cos(a) * o.r * r0, Math.sin(a) * o.r * r0, o.r * sz, 0, TAU); g.fill();
        g.fillStyle = shade(col, f + .18 > 0 ? f + .3 : f + .18); g.beginPath(); g.arc(Math.cos(a) * o.r * r0 - 2, Math.sin(a) * o.r * r0 - 3, o.r * sz * .35, 0, TAU); g.fill();
      }
    }
    return { k, P };
  }

  function snap(m) {
    const now = performance.now() / 1000;
    m.at = now; m.by = new Map(m.p.map(p => [p[0], p])); m.shots = new Map(m.s.map(s => [s[0], s]));
    A.snaps.push(m); if (A.snaps.length > 12) A.snaps.shift();
    const mine = m.by.get(me);
    if (mine && !A.me) A.me = { x: mine[1], y: mine[2], vx: 0, vy: 0 };
    m.e.forEach(e => event(e));
  }
  const burst = (x, y, n, col, sp, r = 4) => { for (let i = 0; i < n && A.parts.length < 400; i++) { const a = Math.random() * TAU, v = sp * (.3 + Math.random() * .7); A.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: r * (.5 + Math.random() * .7), life: .3 + Math.random() * .4, max: .7, col }); } };
  function event(e) {
    const [k, x, y] = e, snd = root.KrillSound, near = A.me ? Math.max(0, 1 - Math.hypot(x - A.me.x, y - A.me.y) / 900) : .4;
    if (k === 'hit') {
      const [, , , amt, id, src, crit] = e; A.flash.set(id, t + .09); burst(x, y, 5, A.info.get(id).color, 230);
      if (id === me || src === me) A.texts.push({ x: x + Math.random() * 24 - 12, y: y - 30, s: String(Math.max(1, Math.round(amt))), col: id === me ? '#ff8d8d' : crit ? '#ffe27a' : '#fff', big: crit, life: .8 });
      if (id === me) { hurtFlash = Math.min(.5, hurtFlash + amt / 160); shake = Math.min(12, shake + amt / 5); }
      snd.play(id === me ? 'ouch' : 'hit', src === me || id === me ? 1 : near * .5);
    } else if (k === 'pop') burst(x, y, 3, '#d5f6ff', 90, 3);
    else if (k === 'block') { A.rings.push({ x, y, r: 40, life: .2, max: .2, col: '#ffe27a' }); snd.play('block', near); }
    else if (k === 'boom') { A.rings.push({ x, y, r: e[3], life: .35, max: .35, col: '#ffb84d', fill: true }); burst(x, y, 22, '#ffd08a', 420, 6); shake = Math.min(12, shake + 7 * near); snd.play('boom', near); }
    else if (k === 'swipe') { A.rings.push({ x, y, r: 118, life: .16, max: .16, col: '#fff', arc: e[3] }); snd.play('swipe', near); }
    else if (k === 'zap') { A.zaps.push({ x, y, x2: e[3], y2: e[4], life: .12 }); snd.play('zap', near * .6); }
    else if (k === 'shot') snd.play(e[3] === 'torp' || e[3] === 'lance' ? 'heavy' : 'shot', near * .5);
    else if (k === 'dash') { burst(x, y, 8, '#e9fff4', 160); snd.play('dash', e[3] === me ? .8 : near * .3); }
    else if (k === 'cast') { const id = e[3]; A.rings.push({ x, y, r: id === 'shock' ? 210 : 70, life: .4, max: .4, col: { ink: '#1d1230', kelp: '#7dff9b', shock: '#8fe3ff', puff: '#ffe27a' }[id] || '#fff' }); if (id === 'ink') burst(x, y, 26, '#1d1230', 200, 12); snd.play('cast', near); }
    else if (k === 'kill') { burst(x, y, 40, A.info.get(e[3]).color, 380, 7); shake = Math.min(14, shake + 9 * near); snd.play('kill', Math.max(.5, near)); if (root.onKrillKill) root.onKrillKill(e[3], e[4], e[5], e[6]); }
    else if (k === 'spawn') A.rings.push({ x, y, r: 60, life: .5, max: .5, col: '#e9fff4' });
  }

  const lerpAngle = (a, b, f) => a + S.wrap(b - a) * f;
  function arena(dt, input) {
    const now = performance.now() / 1000, n = A.snaps.length;
    if (!n) return;
    // Draw slightly in the past so there is always a snapshot on each side to blend between.
    const at = now - .06; let i = n - 1; while (i > 0 && A.snaps[i].at > at) i--;
    const a = A.snaps[i], b = A.snaps[Math.min(n - 1, i + 1)], f = b === a ? 0 : Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at))), last = A.snaps[n - 1];
    A.T = last.c > 0 ? 0 : last.T + Math.min(.1, now - last.at); A.corals.forEach((o, k) => { o.gone = last.k.includes(k); });
    const pos = q => { const o = a.by.get(q[0]) || q; return Math.hypot(o[1] - q[1], o[2] - q[2]) > 200 ? { x: q[1], y: q[2], aim: q[5] } : { x: o[1] + (q[1] - o[1]) * f, y: o[2] + (q[2] - o[2]) * f, aim: lerpAngle(o[5], q[5], f) }; };

    const mine = last.by.get(me); let cam = A.cam, focus = null;
    if (mine && !(mine[10] & 32)) {
      const m = A.me, fl = mine[10];
      if (fl & 64) focus = m;
      else {
        if (Math.hypot(mine[1] - m.x, mine[2] - m.y) > 220) { m.x = mine[1]; m.y = mine[2]; m.vx = m.vy = 0; }
        // Predict our own movement so steering feels instant, and lean towards the host's version.
        if (last.c > 0 || fl & 24) { m.vx = mine[3]; m.vy = mine[4]; } else S.steer(m, input.x, input.y, A.info.get(me).speed * (fl & 2 ? 1.25 : 1), dt);
        const [cx, cy] = last.c > 0 ? [0, 0] : Maps.push(A.map, m.x, m.y, A.T); m.x += (m.vx + cx) * dt; m.y += (m.vy + cy) * dt;
        const lag = now - last.at, k = 1 - Math.exp(-(fl & 24 ? 25 : 7) * dt);
        m.x += (mine[1] + mine[3] * lag - m.x) * k; m.y += (mine[2] + mine[4] * lag - m.y) * k;
        S.collide(m, A.corals); focus = m;
      }
    } else { // knocked out: follow whoever is winning
      const live = last.p.filter(p => !(p[10] & 96)).sort((p, q) => q[8] - p[8] || q[9] - p[9])[0];
      if (live) focus = pos(live);
    }
    const scale = Math.max(.42, Math.sqrt(W * H / (1350 * 820)));
    if (focus) { const k = 1 - Math.exp(-9 * dt); cam.x += (focus.x - cam.x) * k; cam.y += (focus.y - cam.y) * k; }
    cam.s = scale; shake *= Math.exp(-9 * dt); hurtFlash *= Math.exp(-4 * dt);
    const sh = calm.matches ? 0 : shake;

    c.fillStyle = '#020a12'; c.fillRect(0, 0, W, H);
    c.save(); c.translate(W / 2 + (Math.random() - .5) * sh, H / 2 + (Math.random() - .5) * sh); c.scale(scale, scale); c.translate(-cam.x, -cam.y);
    // trench floor
    const g = c.createRadialGradient(0, 0, 60, 0, 0, S.R); g.addColorStop(0, '#1d5a63'); g.addColorStop(.65, '#123f4c'); g.addColorStop(1, '#0a2a38');
    c.fillStyle = '#0d1b26'; c.beginPath(); c.arc(0, 0, S.R + 26, 0, TAU); c.fill();
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, S.R, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(190,240,230,.07)'; c.lineWidth = 7; c.lineCap = 'round';
    for (let r = 90; r < S.R; r += 95) { c.beginPath(); for (let q = 0; q <= 60; q++) { const an = q / 60 * TAU, rr = r + Math.sin(an * 7 + r) * 13; c.lineTo(Math.cos(an) * rr, Math.sin(an) * rr); } c.stroke(); }
    // hostile water outside the zone
    const z = a.z + (b.z - a.z) * f;
    if (z < S.R - 1) {
      c.fillStyle = 'rgba(120,14,58,.42)'; c.beginPath(); c.arc(0, 0, S.R, 0, TAU); c.arc(0, 0, Math.max(0, z), 0, TAU, true); c.fill();
      c.strokeStyle = '#ff5d8f'; c.lineWidth = 5; c.setLineDash([26, 18]); c.lineDashOffset = -t * 40; c.beginPath(); c.arc(0, 0, Math.max(0, z), 0, TAU); c.stroke(); c.setLineDash([]);
    }
    for (const q of last.f) field(q);
    for (const v of A.map.vents || []) { const h = Maps.ventAt(v, A.T); c.fillStyle = `rgba(255,${h >= 1 ? 190 : 90},40,${.15 + h * .6})`; c.beginPath(); c.arc(v.x, v.y, v.r, 0, TAU); c.fill(); }
    for (const j of A.map.jellies || []) { const p = Maps.jellyAt(j, A.T); c.fillStyle = 'rgba(255,154,213,.75)'; c.beginPath(); c.arc(p.x, p.y, j.r, 0, TAU); c.fill(); }
    for (const o of A.corals) if (o.gone) continue; else if (o.hx != null) { c.strokeStyle = '#8d6240'; c.lineWidth = o.r * 2; c.lineCap = 'round'; c.beginPath(); c.moveTo(o.x - o.hx, o.y - o.hy); c.lineTo(o.x + o.hx, o.y + o.hy); c.stroke(); } else c.drawImage(o.art.k, o.x - o.art.P, o.y - o.art.P, o.art.P * 2, o.art.P * 2);

    for (const q of last.p) {
      const fl = q[10]; if (fl & 96) continue;
      const self = q[0] === me, info = A.info.get(q[0]); if (!info) continue;
      if (fl & 2 && !self) continue; // inked: rivals simply can't see them
      const p = self && A.me ? { x: A.me.x, y: A.me.y, aim: input.aim } : pos(q), w = info.kit.weapon;
      c.globalAlpha = fl & 2 ? .4 : fl & 1 ? .55 + .35 * Math.sin(t * 20) : 1;
      c.fillStyle = 'rgba(0,8,14,.35)'; c.beginPath(); c.ellipse(p.x + 4, p.y + 24, 27, 9, 0, 0, TAU); c.fill();
      if (self) { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 2.5; c.beginPath(); c.arc(p.x, p.y, 40, 0, TAU); c.stroke(); }
      krill(c, p.x, p.y, { color: info.color, aim: p.aim, scale: 1, t: t + q[0], wid: w ? w.id : 'none', tier: w ? w.tier : -1, kit: info.kit, moving: Math.hypot(q[3], q[4]) > 40, flash: (A.flash.get(q[0]) || 0) > t });
      c.globalAlpha = 1;
      if (fl & 4) { c.strokeStyle = '#ffe27a'; c.fillStyle = 'rgba(255,226,122,.2)'; c.lineWidth = 4; c.beginPath(); c.arc(p.x, p.y, 42 + Math.sin(t * 12) * 2, 0, TAU); c.fill(); c.stroke(); }
      if (fl & 8) { c.fillStyle = '#ffe27a'; for (let k = 0; k < 3; k++) { const an = t * 6 + k * TAU / 3; c.beginPath(); c.arc(p.x + Math.cos(an) * 24, p.y - 36 + Math.sin(an) * 7, 4, 0, TAU); c.fill(); } }
      // name and health
      const bw = 62, by = p.y - 56; c.fillStyle = INK; c.fillRect(p.x - bw / 2 - 2, by - 2, bw + 4, 10); c.fillStyle = self ? '#7dff9b' : '#ff7a6b'; c.fillRect(p.x - bw / 2, by, bw * Math.max(0, q[6] / q[7]), 6);
      c.font = '700 15px Atkinson,sans-serif'; c.textAlign = 'center'; c.lineWidth = 4; c.strokeStyle = 'rgba(4,22,31,.8)'; c.strokeText(info.name, p.x, by - 8); c.fillStyle = '#fff'; c.fillText(info.name, p.x, by - 8);
    }
    const lag = Math.min(.1, now - last.at);
    for (const s of last.s) shot(s, s[2] + s[4] * lag, s[3] + s[5] * lag);
    effects(dt);
    c.restore();
    // point to the safe water when outside it
    if (focus && Math.hypot(focus.x, focus.y) > z && mine && !(mine[10] & 96)) hurtFlash = Math.max(hurtFlash, .25 + .1 * Math.sin(t * 8));
    if (hurtFlash > .02) { const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .7); v.addColorStop(0, 'rgba(255,40,80,0)'); v.addColorStop(1, `rgba(255,40,80,${Math.min(.6, hurtFlash)})`); c.fillStyle = v; c.fillRect(0, 0, W, H); }
  }
  function field([, kind, x, y, age, own]) {
    c.save(); c.translate(x, y);
    if (kind === 'whirl') { c.rotate(t * 5); for (let k = 0; k < 4; k++) { c.rotate(TAU / 4); c.strokeStyle = `rgba(150,225,255,${.65 - k * .08})`; c.lineWidth = 8; c.beginPath(); for (let q = 0; q < 24; q++) { const an = q * .16, r = 12 + q * 7.4; c.lineTo(Math.cos(an) * r, Math.sin(an) * r); } c.stroke(); } }
    else {
      const col = own === me ? '#7dff9b' : '#ff5d5d', on = age > .7;
      c.strokeStyle = INK; c.lineWidth = 5; c.fillStyle = '#4a5a63'; for (let k = 0; k < 8; k++) { c.rotate(TAU / 8); c.fillRect(-3, -22, 6, 10); }
      c.beginPath(); c.arc(0, 0, 15, 0, TAU); c.stroke(); c.fill(); c.fillStyle = on && Math.sin(t * 9) > 0 ? col : shade(col, -.6); c.beginPath(); c.arc(0, 0, 6, 0, TAU); c.fill();
    }
    c.restore();
  }
  function shot([, kind, , , vx, vy], x, y) {
    const an = Math.atan2(vy, vx); c.save(); c.translate(x, y);
    if (kind === 'star') { c.rotate(t * 16); c.fillStyle = '#ffb84d'; c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); for (let i = 0; i < 10; i++) { const q = i / 10 * TAU, r = i % 2 ? 7 : 18; c.lineTo(Math.cos(q) * r, Math.sin(q) * r); } c.closePath(); c.stroke(); c.fill(); }
    else {
      c.rotate(an);
      if (kind === 'lance') { c.fillStyle = 'rgba(255,255,255,.3)'; c.fillRect(-80, -3, 80, 6); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(26, 0); c.lineTo(-18, -7); c.lineTo(-10, 0); c.lineTo(-18, 7); c.fill(); }
      else if (kind === 'torp') { c.fillStyle = '#ffb84d'; c.strokeStyle = INK; c.lineWidth = 3; c.beginPath(); c.ellipse(0, 0, 17, 9, 0, 0, TAU); c.stroke(); c.fill(); c.fillStyle = `rgba(216,255,94,${.6 + .4 * Math.sin(t * 25)})`; c.beginPath(); c.arc(17, 0, 5, 0, TAU); c.fill(); if (Math.random() < .5) burst(x - Math.cos(an) * 18, y - Math.sin(an) * 18, 1, '#d5f6ff', 30, 4); }
      else if (kind === 'urchin') { c.strokeStyle = '#d9a8ff'; c.lineWidth = 5; c.lineCap = 'round'; c.beginPath(); c.moveTo(-11, 0); c.lineTo(9, 0); c.stroke(); }
      else { c.fillStyle = 'rgba(190,240,255,.55)'; c.strokeStyle = '#fff'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, 7, 0, TAU); c.fill(); c.stroke(); }
    }
    c.restore();
  }
  function effects(dt) {
    for (const p of A.parts) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 3 * dt; p.vy *= 1 - 3 * dt; c.globalAlpha = Math.max(0, p.life / p.max); c.fillStyle = p.col; c.beginPath(); c.arc(p.x, p.y, p.r, 0, TAU); c.fill(); }
    for (const r of A.rings) {
      r.life -= dt; const f = 1 - Math.max(0, r.life / r.max); c.globalAlpha = 1 - f; c.strokeStyle = c.fillStyle = r.col; c.lineWidth = r.arc != null ? 16 : 6;
      c.beginPath(); if (r.arc != null) c.arc(r.x, r.y, r.r * .8, r.arc - 1.05, r.arc - 1.05 + 2.1 * Math.min(1, f * 1.6)); else c.arc(r.x, r.y, r.r * (.4 + .6 * f), 0, TAU);
      c.stroke(); if (r.fill) { c.globalAlpha *= .45; c.fill(); }
    }
    for (const z of A.zaps) {
      z.life -= dt; c.globalAlpha = 1;
      for (const [w, col] of [[8, 'rgba(143,227,255,.45)'], [3, '#fff']]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(z.x, z.y); for (let k = 1; k < 7; k++) { const f = k / 7; c.lineTo(z.x + (z.x2 - z.x) * f + Math.random() * 26 - 13, z.y + (z.y2 - z.y) * f + Math.random() * 26 - 13); } c.lineTo(z.x2, z.y2); c.stroke(); }
    }
    c.textAlign = 'center';
    for (const x of A.texts) { x.life -= dt; x.y -= 45 * dt; c.globalAlpha = Math.max(0, Math.min(1, x.life * 2.5)); c.font = `${x.big ? 30 : 21}px Bowlby,sans-serif`; c.strokeStyle = INK; c.lineWidth = 5; c.strokeText(x.s, x.x, x.y); c.fillStyle = x.col; c.fillText(x.s, x.x, x.y); }
    c.globalAlpha = 1;
    for (const k of ['parts', 'rings', 'zaps', 'texts']) A[k] = A[k].filter(o => o.life > 0);
  }

  root.KrillScene = {
    frame(dt, input) { t += dt; if (mode === 'arena' && A) arena(dt, input); else { sea(calm.matches ? 1 : dt); if (mode === 'home') home(); else descent(); } },
    set(m, d) { mode = m; if (d != null) goal = d; if (m !== 'arena') A = null; },
    crew(list, id) { crew = list; me = id; },
    startArena, snap,
    dress(id, kit, speed) { if (A && A.info.get(id)) Object.assign(A.info.get(id), { kit, speed }); },
    /* The direction from our krill to a point on the screen. */
    aimAt(px, py) { return A && A.me ? Math.atan2(py - H / 2 - (A.me.y - A.cam.y) * A.cam.s, px - W / 2 - (A.me.x - A.cam.x) * A.cam.s) : 0; },
  };
})(window);
