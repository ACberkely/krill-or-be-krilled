/* The five arenas. Everything that moves is a pure function of time, so the host and
 * every player work it out for themselves and nothing extra goes over the network. */
(function (root) {
  const TAU = Math.PI * 2, R = 900, hyp = Math.hypot;
  const at = (a, d, r, kind) => ({ x: Math.round(Math.cos(a) * d), y: Math.round(Math.sin(a) * d), r: Math.round(r), kind });

  /* The closest point of an obstacle's middle line. Most are round; walls have a half-length (hx, hy) too. */
  function near(o, x, y) {
    if (o.hx == null) return o;
    const u = Math.max(-1, Math.min(1, ((x - o.x) * o.hx + (y - o.y) * o.hy) / (o.hx * o.hx + o.hy * o.hy)));
    return { x: o.x + o.hx * u, y: o.y + o.hy * u };
  }
  const gapTo = (o, x, y) => { const n = near(o, x, y); return hyp(n.x - x, n.y - y) - o.r; };

  /* Scatter obstacles, leaving swimming room between them, the wall and anything already there. */
  function scatter(rnd, out, n, kinds, r0, r1, dMin = 150, gap = 95) {
    const want = out.length + n;
    for (let tries = 0; out.length < want && tries < 700; tries++) {
      const c = at(rnd() * TAU, dMin + rnd() * (R - 90 - dMin), r0 + rnd() * (r1 - r0), kinds[Math.floor(rnd() * kinds.length)]);
      if (hyp(c.x, c.y) + c.r < R - 80 && out.every(o => gapTo(o, c.x, c.y) > c.r + gap)) out.push(c);
    }
    return out;
  }

  const MAPS = [
    { id: 'reef', name: 'Coral Garden', note: 'Plenty of cover and no surprises.', make: rnd => ({ corals: scatter(rnd, [], 14, ['coral', 'brain', 'tube'], 36, 76) }) },
    { id: 'wreck', name: 'Sunken Galleon', note: 'Shoot the red powder kegs. They explode.', make(rnd) {
      // Two broken halves of a hull, with kegs around them.
      const turn = rnd() * TAU, out = [];
      for (const side of [0, 1]) {
        const p = i => at(turn + side * Math.PI + .22 + i * .4, 385 + Math.sin(i / 6 * Math.PI) * 60, 0);
        for (let i = 0; i < 6; i++) { const a = p(i), b = p(i + 1); out.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, hx: (b.x - a.x) / 2, hy: (b.y - a.y) / 2, r: 15, kind: 'hull' }); }
      }
      out.push(at(0, 0, 58, 'mast'));
      for (let i = 0; i < 4; i++) out.push(at(turn + .08 + i * TAU / 4, 215, 25, 'keg'));
      scatter(rnd, out, 4, ['keg'], 25, 25, 500, 90); scatter(rnd, out, 5, ['rock', 'crate'], 32, 50, 520, 80);
      return { corals: out };
    } },
    { id: 'vents', name: 'Boiling Vents', note: 'Swim off a vent when it glows. It is about to blow.', make(rnd) {
      const turn = rnd() * TAU, vents = [];
      for (let i = 0; i < 4; i++) vents.push({ ...at(turn + i * TAU / 4, 270, 92), o: i * 1.5 });
      for (let i = 0; i < 7; i++) vents.push({ ...at(turn + .4 + i * TAU / 7, 600, 92), o: i * 2.6 % 6 });
      vents.push({ x: 0, y: 0, r: 100, o: 3 });
      const out = scatter(rnd, vents.map(v => ({ ...v, r: v.r - 10 })), 10, ['basalt'], 32, 62, 150, 58).slice(vents.length);
      return { corals: out, vents };
    } },
    { id: 'current', name: 'The Rip', note: 'The current drags everyone round, and it keeps turning.', make: rnd => ({ corals: scatter(rnd, [], 12, ['rock', 'pillar'], 34, 68, 170), current: 105 }) },
    { id: 'abyss', name: 'Glowing Abyss', note: 'Pitch dark. The jellyfish light the way, and sting.', make(rnd) {
      const jellies = [];
      for (let i = 0; i < 9; i++) jellies.push({ d: 170 + (i % 3) * 235, a: rnd() * TAU, w: (i % 2 ? 1 : -1) * (.1 + rnd() * .07) * (3 - i % 3 * .7), r: 34 });
      return { corals: scatter(rnd, [], 12, ['crystal', 'shroom'], 32, 64), jellies };
    } },
  ];
  const PRACTICE = { id: 'reef', name: 'Practice tank', note: '', make: () => ({ corals: [at(.6, 330, 56, 'coral'), at(2.7, 340, 48, 'brain'), at(4.3, 360, 52, 'tube'), at(5.4, 610, 60, 'coral'), at(1.6, 600, 50, 'tube'), at(3.5, 620, 64, 'brain')] }) };

  /* What a vent is doing: 0 quiet, 0..1 heating up, 1 erupting. */
  function ventAt(v, t) { const u = (t + v.o) % 6; return u < 3.4 ? 0 : u < 4.9 ? Math.max(.01, (u - 3.4) / 1.5 * .99) : 1; }
  function jellyAt(j, t) { const a = j.a + j.w * t, d = j.d + Math.sin(t * .7 + j.a * 3) * 45; return { x: Math.cos(a) * d, y: Math.sin(a) * d }; }
  /* How hard the water pushes here. Slack at the centre, and it reverses every 14 seconds. */
  function push(map, x, y, t) {
    if (!map.current) return [0, 0];
    const d = hyp(x, y) || 1, s = map.current * Math.min(1, d / 320) * Math.max(-1, Math.min(1, Math.sin(t * TAU / 28) * 2.4));
    return [-y / d * s, x / d * s];
  }

  const api = { near, gapTo, MAPS, PRACTICE, ventAt, jellyAt, push };
  root.KrillMaps = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
