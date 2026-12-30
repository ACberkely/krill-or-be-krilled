/* Drawing: the krill themselves, their gear, and the little gear icons. */
(function (root) {
  const TAU = Math.PI * 2, { TIERS } = root.KrillGear;
  const INK = '#04161f';

  function shade(hex, f) { // f < 0 darkens, f > 0 lightens
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, n >> 8 & 255, n & 255].map(v => Math.round(f < 0 ? v * (1 + f) : v + (255 - v) * f));
    return `rgb(${c})`;
  }

  /* The weapon is drawn in the krill's own space: it faces +x. */
  function weapon(c, id, tier, t) {
    const col = tier >= 0 ? TIERS[tier].color : '#c9b8a8';
    c.save(); c.translate(24, 7); c.lineWidth = 3; c.strokeStyle = INK; c.fillStyle = col; c.lineCap = c.lineJoin = 'round';
    if (tier >= 3) { c.shadowColor = col; c.shadowBlur = 14; }
    const p = d => { const q = new Path2D(d); c.stroke(q); c.fill(q); };
    if (id === 'claw') { p('M0 -4 C10 -16 26 -16 32 -5 C24 -7 18 -4 15 0 C18 4 25 6 32 3 C28 15 10 14 0 5Z'); }
    else if (id === 'bubble') { p('M0 -6 L16 -6 L25 -10 L25 10 L16 6 L0 6Z'); c.shadowBlur = 0; c.fillStyle = '#fff'; c.beginPath(); c.arc(9, 0, 3, 0, TAU); c.fill(); }
    else if (id === 'urchin') { for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; c.beginPath(); c.moveTo(12, 0); c.lineTo(12 + Math.cos(a) * 18, Math.sin(a) * 18); c.stroke(); } c.beginPath(); c.arc(12, 0, 10, 0, TAU); c.stroke(); c.fill(); }
    else if (id === 'lance') { p('M-6 -5 L8 -6 L50 0 L8 6 L-6 5Z'); p('M4 -11 L10 -4 L10 4 L4 11Z'); }
    else if (id === 'torp') { p('M0 -8 L20 -8 C31 -8 35 0 35 0 C35 0 31 8 20 8 L0 8 L-5 12 L-5 -12Z'); c.shadowBlur = 0; c.fillStyle = '#fff'; c.beginPath(); c.arc(25, -1, 3, 0, TAU); c.fill(); }
    else if (id === 'eel') { c.lineWidth = 11; c.beginPath(); c.moveTo(-2, 0); c.bezierCurveTo(8, -12, 16, 12, 28, Math.sin(t * 9) * 4); c.stroke(); c.lineWidth = 6; c.strokeStyle = col; c.stroke(); }
    else if (id === 'star') { c.translate(14, 0); c.rotate(t * 1.5); c.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, r = i % 2 ? 7 : 17; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.stroke(); c.fill(); }
    else { p('M0 -3 L10 -7 L15 -2 L9 -1 L15 2 L10 6 L0 3Z'); }
    c.restore();
  }

  /* o: { color, aim, scale, t, wid, tier, kit, moving, flash } */
  function krill(c, x, y, o) {
    const t = o.t || 0, s = o.scale || 1, aim = o.aim || 0, back = Math.cos(aim) < 0;
    c.save(); c.translate(x, y); c.rotate(aim); c.scale(s, back ? -s : s);
    c.lineCap = c.lineJoin = 'round';
    const col = o.flash ? '#ffffff' : o.color, dark = o.flash ? '#ffffff' : shade(o.color, -.28), swim = Math.sin(t * (o.moving ? 15 : 5));
    const shell = o.kit && o.kit.shell, fins = o.kit && o.kit.fins;
    // antennae trail back over the body
    c.strokeStyle = dark; c.lineWidth = 2;
    for (const k of [0, 1]) { c.beginPath(); c.moveTo(20, -8); c.bezierCurveTo(34, -26 - k * 5, 4, -36 - swim * 3, -20 - k * 10, -29 - k * 7 + swim * 4); c.stroke(); }
    // tail fan
    const tx = -31, ty = 14 + swim * 3;
    c.fillStyle = fins ? TIERS[fins.tier].color : dark; c.strokeStyle = INK; c.lineWidth = 2.5;
    for (const a of [2.1, 2.7, 3.3]) { c.beginPath(); c.ellipse(tx + Math.cos(a) * 9, ty + Math.sin(a) * 9, fins ? 15 : 10, 4.5, a, 0, TAU); c.stroke(); c.fill(); }
    // legs
    c.strokeStyle = dark; c.lineWidth = 3;
    for (let i = 0; i < 6; i++) { const lx = 13 - i * 7.5, ly = 9 + (i > 3 ? i - 3 : 0) * 2; c.beginPath(); c.moveTo(lx, ly); c.lineTo(lx - 3 + Math.sin(t * (o.moving ? 18 : 6) - i * .9) * 4.5, ly + 11); c.stroke(); }
    // body: overlapping plates, tail to head
    const seg = [[-29, 11, 7], [-23, 4, 9.5], [-14, -1, 12], [-4, -3, 14], [8, -2, 15.5]];
    c.strokeStyle = INK; c.lineWidth = 5;
    seg.forEach(([a, b, r], i) => { c.beginPath(); c.arc(a, b + swim * (4 - i) * .6, r, 0, TAU); c.stroke(); });
    c.beginPath(); c.ellipse(17, -1, 12, 11, 0, 0, TAU); c.stroke();
    seg.forEach(([a, b, r], i) => {
      const yy = b + swim * (4 - i) * .6;
      c.fillStyle = i % 2 ? col : shade(o.flash ? '#ffffff' : o.color, -.09); c.beginPath(); c.arc(a, yy, r, 0, TAU); c.fill();
      if (shell && i > 0) { c.strokeStyle = TIERS[shell.tier].color; c.lineWidth = 3.5; c.beginPath(); c.arc(a, yy, r - 2, Math.PI * 1.08, Math.PI * 1.8); c.stroke(); }
      if (shell && shell.id === 'spike' && i > 0) { c.fillStyle = TIERS[shell.tier].color; c.beginPath(); c.moveTo(a - 4, yy - r + 1); c.lineTo(a - 2, yy - r - 9); c.lineTo(a + 3, yy - r + 1); c.fill(); }
    });
    c.fillStyle = col; c.beginPath(); c.ellipse(17, -1, 12, 11, 0, 0, TAU); c.fill();
    c.fillStyle = 'rgba(255,255,255,.22)'; c.beginPath(); c.ellipse(3, -10, 14, 3.5, -.05, 0, TAU); c.fill();
    // eye
    c.fillStyle = '#fff'; c.beginPath(); c.arc(20, -7, 6.5, 0, TAU); c.fill();
    c.fillStyle = INK; c.beginPath(); c.arc(22, -7, 4, 0, TAU); c.fill();
    c.fillStyle = '#fff'; c.beginPath(); c.arc(23.2, -8.6, 1.4, 0, TAU); c.fill();
    c.strokeStyle = INK; c.lineWidth = 2.5; c.beginPath(); c.moveTo(14, -15); c.lineTo(25, -12.5); c.stroke(); // cross brow
    weapon(c, o.wid || 'none', o.tier == null ? -1 : o.tier, t);
    c.restore();
  }

  // 24x24 line icons, coloured by currentColor
  const I = {
    claw: 'M4 14c0-7 6-11 12-10-2 2-3 4-3 6 3 0 5-1 7-3 1 7-4 12-9 12-4 0-7-2-7-5z',
    bubble: 'M3 9h8l5-3v12l-5-3H3zM20 7h.01M21 12h.01M20 17h.01',
    urchin: 'M12 8a4 4 0 100 8 4 4 0 000-8zM12 2v6M12 16v6M2 12h6M16 12h6M5 5l4 4M15 15l4 4M19 5l-4 4M9 15l-4 4',
    lance: 'M3 21L21 3l-9 14zM5 13l6 6',
    torp: 'M3 9h11c4 0 7 3 7 3s-3 3-7 3H3l-1 3V6zM8 9v6M15 12h.01',
    eel: 'M13 2L5 13h6l-1 9 9-12h-7z',
    star: 'M12 2l3 7 7 .5-5.500 4.500L18 21l-6-4-6 4 1.500-7L2 9.500 9 9z',
    ink: 'M7 18a5 5 0 01-1-9.500A6 6 0 0117 7a5 5 0 011 10M9 21h.01M13 18h.01M16 21h.01M12 14h.01',
    puff: 'M12 6a6 6 0 100 12 6 6 0 000-12zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.500 1.500M17.500 17.500L19 19M19 5l-1.500 1.500M6.500 17.500L5 19M14 11h.01',
    whirl: 'M12 12c0-2 3-2 3 0 0 4-7 4-7-1 0-6 11-6 11 2 0 9-16 9-16-2C3 6 7 3 12 3',
    mine: 'M12 6a7 7 0 100 14 7 7 0 000-14zM12 6V3M10 3h4M9 13h6',
    kelp: 'M12 22V3M12 8c3 0 5-2 5-5-3 0-5 2-5 5zM12 13c-3 0-5-2-5-5 3 0 5 2 5 5zM12 18c3 0 5-2 5-5-3 0-5 2-5 5z',
    shock: 'M12 11a1 1 0 100 2 1 1 0 000-2zM8 8a6 6 0 000 8M16 8a6 6 0 010 8M5 5a10 10 0 000 14M19 5a10 10 0 010 14',
    barn: 'M12 2l8 3v6c0 6-4 9-8 11-4-2-8-5-8-11V5zM12 2v20',
    lob: 'M5 9c0-4 3-6 7-6s7 2 7 6v5c0 4-3 7-7 7s-7-3-7-7zM5 10h14M5 15h14',
    spike: 'M4 20h16M5 20V8l3 5 4-10 4 10 3-5v12',
    jelly: 'M4 11a8 8 0 0116 0zM7 11c0 4-2 5-1 10M12 11v10M17 11c0 4 2 5 1 10',
    fly: 'M3 14c5 0 8-2 10-10 1 5 4 8 8 9-5 1-7 3-9 7-1-3-4-5-9-6z',
    jet: 'M10 5c5 0 11 4 11 7s-6 7-11 7zM7 8H3M7 12H2M7 16H3',
    legs: 'M8 10a4 3 0 108 0 4 3 0 00-8 0zM8 9L4 6 2 9M8 11l-5 2v4M10 13l-3 7M16 9l4-3 2 3M16 11l5 2v4M14 13l3 7',
    pearl: 'M12 4a8 8 0 100 16 8 8 0 000-16zM9 8c-1 1-2 2-2 4',
    snail: 'M2 20h16c3 0 4-3 4-6V9M11 6a6 6 0 100 12 6 6 0 000-12zM11 9v3l2 2M22 9l1-3M20 9l-1-3',
    leech: 'M12 3c4 5 6 8 6 11a6 6 0 01-12 0c0-3 2-6 6-11zM9 14c0 2 1 3 3 3',
    tooth: 'M5 4h14c0 8-4 14-7 17C9 18 5 12 5 4zM5 8l3-1M19 8l-3-1',
    kelpw: 'M12 21C5 16 3 12 3 9a4.500 4.500 0 019-1 4.500 4.500 0 019 1c0 3-2 7-9 12zM12 11v5M9.500 13.500h5',
    anem: 'M7 21c-1-5-1-8 5-8s6 3 5 8zM12 13V3M8 14c0-5-1-6-4-7M16 14c0-5 1-6 4-7',
    none: 'M5 12h8l4-5M13 12l4 5M5 9v6',
    sound: 'M4 9h4l5-4v14l-5-4H4zM17 9c1 2 1 4 0 6M20 6c2 4 2 8 0 12', mute: 'M4 9h4l5-4v14l-5-4H4zM17 9l5 6M22 9l-5 6',
    keys: 'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10M18.500 10h.01', lock: 'M12 5a7 7 0 100 14 7 7 0 000-14zM12 2v5M12 17v5M2 12h5M17 12h5',
    dash: 'M4 6l6 6-6 6M12 6l6 6-6 6',
  };
  function icon(id) {
    const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.classList.add('ico'); p.setAttribute('d', I[id] || I.none); s.append(p);
    return s;
  }

  root.KrillArt = { krill, icon, shade, INK };
})(window);
