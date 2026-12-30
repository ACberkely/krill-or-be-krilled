/* Computer players: how they answer, what they pick, and how they fight. */
(function (root) {
  const node = typeof module !== 'undefined';
  const Gear = node ? require('./gear.js') : root.KrillGear;
  const S = node ? require('./sim.js') : root.KrillSim;
  const Maps = node ? require('./maps.js') : root.KrillMaps;
  const A = node ? require('./answers.js') : root.KrillAnswers;
  const NAMES = ['Shrimpson', 'Prawn Solo', 'Clawdia', 'Sir Pinch', 'Kelpie', 'Bubbles', 'Old Gill', 'Moby', 'Scampi', 'Barnaby'];

  function answer(q, rnd) {
    const roll = rnd(), odds = [.16, .27, .27, .17, .07, .02]; // the rest is a blank
    let t = 0, c = 0;
    for (; t < 6; t++) { c += odds[t]; if (roll < c) break; }
    if (t > 5) return null;
    const list = A.index(q).byTier[t];
    return list[Math.floor(rnd() * list.length)].name;
  }

  function pick(kit, offer, rnd) {
    let best = 0, bs = -1;
    offer.forEach((it, i) => {
      const slot = Gear.GEAR[it.id].slot, old = Gear.replaces(kit, it);
      let s = 1 + rnd() * .8;
      if (slot === 'weapon') s += kit.weapon ? 0 : 3;
      if (old) s += (it.tier - old.tier) * .8 - .4;
      // Two or three of a family is worth chasing.
      const next = JSON.parse(JSON.stringify(kit)); Gear.equip(next, it);
      const now = Gear.combos(kit), then = Gear.combos(next);
      for (const k in then) if (then[k] > (now[k] || 0)) s += then[k] === 2 ? .3 : then[k] === 3 ? .7 : 0;
      if (s > bs) { bs = s; best = i; }
    });
    return best;
  }

  function think(sim, p, dt, mem) {
    const i = p.input, h = Math.hypot;
    if (!sim.alive(p)) return;
    p.mem = mem;
    if (mem.dummy) return; // practice targets just float there
    mem.t = (mem.t || 0) - dt;
    const foes = sim.players.filter(o => o !== p && sim.alive(o) && o.ink <= 0);
    if (mem.t <= 0) { // reconsider a few times a second, not every frame
      mem.t = .25 + sim.rnd() * .3;
      mem.side = sim.rnd() < .25 ? -(mem.side || 1) : (mem.side || 1);
      mem.err = (sim.rnd() - .5) * .42; mem.rest = sim.rnd() < .28; // they miss, and they pause for breath
      const chased = new Set(sim.players.filter(o => o !== p && o.mem && o.mem.foe).map(o => o.mem.foe));
      let best = null, bs = 1e9;
      for (const o of foes) {
        const s = h(o.x - p.x, o.y - p.y) + o.hp * 1.5 + (o === mem.foe ? -120 : 0) + (o.inv > 0 ? 400 : 0) + (chased.has(o) ? 260 : 0); // don't all pile on one krill
        if (s < bs) { bs = s; best = o; }
      }
      mem.foe = best;
    }
    const foe = mem.foe && sim.alive(mem.foe) && mem.foe.ink <= 0 ? mem.foe : null;
    let mx = 0, my = 0; i.fire = false;
    if (foe) {
      const dx = foe.x - p.x, dy = foe.y - p.y, d = h(dx, dy) || 1, w = p.weapon;
      const lead = w.speed ? Math.min(.6, d / w.speed) * .7 : 0;
      i.aim = Math.atan2(dy + foe.vy * lead, dx + foe.vx * lead) + mem.err;
      const hurtRun = p.hp < p.st.hp * .25 && w.kind !== 'melee' ? 1.5 : 1;
      const want = w.pref * hurtRun, k = Math.max(-1, Math.min(1, (d - want) / 70));
      const strafe = mem.side * (d > want + 120 ? .25 : .7); // go straight in until close
      mx = dx / d * k - dy / d * strafe; my = dy / d * k + dx / d * strafe;
      const reach = w.range ? w.range + 15 : w.speed * w.life * (w.back ? .5 : 1) * .95;
      i.fire = !mem.rest && foe.inv <= 0 && d < reach && !sim.blocked(p, foe);
      if (sim.rnd() < dt * (d > want + 100 ? 1.6 : .35)) i.dash = true;
      p.kit.abilities.forEach((a, n) => {
        if (p.cds[n] > 0 || sim.rnd() > dt * 3) return;
        const low = p.hp < p.st.hp * .55;
        const use = { kelp: low, puff: low && d < 350, ink: low, whirl: d < 290, shock: d < 180, mine: d < 260 }[a.id];
        if (use) i['a' + n] = true;
      });
    } else { mx = -p.y / 500 * (mem.side || 1); my = p.x / 500 * (mem.side || 1); }
    // The closing water outranks any fight.
    const c = h(p.x, p.y), z = sim.zone;
    if (c > z - 70) { const k = Math.min(3, 1 + (c - z + 70) / 50); mx -= p.x / (c || 1) * k; my -= p.y / (c || 1) * k; }
    for (const o of sim.corals) {
      if (o.gone) continue;
      const n = Maps.near(o, p.x, p.y), dx = p.x - n.x, dy = p.y - n.y, d = h(dx, dy) || 1, gap = d - o.r - S.PR - 7;
      if (gap < 45) { const k = (45 - gap) / 45; mx += dx / d * k - dy / d * k * mem.side; my += dy / d * k + dx / d * k * mem.side; }
    }
    for (const f of sim.fields) {
      const dx = p.x - f.x, dy = p.y - f.y, d = h(dx, dy) || 1;
      if (f.own !== p && d < (f.kind === 'mine' ? 95 : f.r + 20)) { mx += dx / d * .9; my += dy / d * .9; }
    }
    for (const v of sim.layout.vents || []) {
      if (!Maps.ventAt(v, sim.t) || !mem.side) continue;
      const dx = p.x - v.x, dy = p.y - v.y, d = h(dx, dy) || 1; if (d < v.r + 30) { mx += dx / d * 1.6; my += dy / d * 1.6; }
    }
    for (const j of sim.layout.jellies || []) {
      const q = Maps.jellyAt(j, sim.t + .3), dx = p.x - q.x, dy = p.y - q.y, d = h(dx, dy) || 1;
      if (d < j.r + 75) { mx += dx / d * 1.3; my += dy / d * 1.3; }
    }
    const m = h(mx, my); if (m > 1) { mx /= m; my /= m; }
    i.mx = mx; i.my = my;
  }

  const api = { NAMES, answer, pick, think };
  root.KrillBots = api;
  if (node) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
