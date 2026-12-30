const test = require('node:test'), assert = require('node:assert');
const QS = require('../js/bank.js'), A = require('../js/answers.js'), Gear = require('../js/gear.js');
const { Host } = require('../js/host.js'), { Sim, zoneAt, LIVES } = require('../js/sim.js');
const Maps = require('../js/maps.js'), { MAPS } = Maps;
const seeded = s => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
const find = p => QS.find(q => q.prompt === p);

test('every question has six filled tiers and no answer in two places', () => {
  assert.ok(QS.length >= 100);
  for (const q of QS) {
    assert.equal(q.tiers.length, 6, q.prompt);
    const seen = new Map();
    q.tiers.forEach((line, t) => line.split(',').forEach(part => {
      const keys = new Set(part.split('=').map(A.key));
      for (const k of keys) { assert.ok(k, `${q.prompt}: blank answer in tier ${t}`); assert.ok(!seen.has(k), `${q.prompt}: "${k}" is in tiers ${seen.get(k)} and ${t}`); seen.set(k, t); }
    }));
    A.index(q).byTier.forEach((l, t) => assert.ok(l.length >= 1, `${q.prompt} tier ${t}`));
  }
});

test('answers forgive case, accents, plurals, articles and small typos', () => {
  const m = (p, s) => { const e = A.match(find(p), s); return e && e.name; };
  assert.equal(m('Name a country in Africa', '  the GAMBIA '), 'Gambia');
  assert.equal(m('Name a country in Africa', 'Côte d’Ivoire'), 'Ivory Coast');
  assert.equal(m('Name a country in Africa', 'Madagasgar'), 'Madagascar');
  assert.equal(m('Name a country in Africa', 'Niger'), 'Niger');
  assert.equal(m('Name a country in Africa', 'Nigeria'), 'Nigeria');
  assert.equal(m('Name a sea creature', 'sharks'), 'Shark');
  assert.equal(m('Name a programming language', 'c++'), 'C++');
  assert.equal(m('Name a programming language', 'C#'), 'C#');
  assert.equal(m('Name a programming language', 'c'), 'C');
  for (const bad of ['', '   ', 'France', 'asdfgh', '<b>Mali</b>']) assert.equal(m('Name a country in Africa', bad), null, bad);
});

test('a rarer answer gives more choices of stronger gear', () => {
  const rnd = seeded(4); let picks = 0;
  for (let t = 0; t < 6; t++) {
    const o = Gear.offer(Gear.newKit(), t, rnd);
    assert.equal(o.length, Gear.TIERS[t].picks); assert.ok(o.length >= picks); picks = o.length;
    assert.ok(o.every(i => i.tier === t)); assert.equal(Gear.GEAR[o[0].id].slot, 'weapon');
    assert.equal(new Set(o.map(i => i.id)).size, o.length);
    if (t) assert.ok(Gear.POWER[t] > Gear.POWER[t - 1]);
  }
});

test('a third ability replaces the weaker one', () => {
  const kit = Gear.newKit(); [['ink', 3], ['puff', 1], ['mine', 2]].forEach(([id, tier]) => Gear.equip(kit, { id, tier }));
  assert.deepEqual(kit.abilities.map(a => a.id).sort(), ['ink', 'mine']);
});

function play(seed, bots, hooks = {}) {
  const log = new Map(), h = new Host({ rnd: seeded(seed), send: (id, m) => { if (!log.has(id)) log.set(id, []); log.get(id).push(m); hooks.on && hooks.on(h, id, JSON.parse(JSON.stringify(m))); } });
  const me = h.join('Tester'); if (hooks.second) h.join('Friend'); h.setBots(bots); assert.ok(h.start());
  let n = 0; while (h.phase !== 'end' && n++ < 60000) h.tick(h.phase === 'arena' ? 1000 / 60 : 100);
  return { h, me, log: log.get(me.id) };
}

test('a match is five different questions, then the arena, then a full ranking', () => {
  for (let s = 1; s <= 12; s++) {
    const { h, log } = play(s, 5);
    assert.equal(h.phase, 'end', 'seed ' + s);
    const qs = log.filter(m => m.t === 'q'); assert.equal(qs.length, 5); assert.equal(new Set(qs.map(q => q.prompt)).size, 5);
    const fights = log.filter(m => m.t === 'arena'); assert.ok(fights.length === 2 || fights.length === 3); assert.equal(new Set(fights.map(f => f.map)).size, fights.length);
    const wins = log.filter(m => m.t === 'won'); assert.equal(wins.length, fights.length);
    const rank = log.find(m => m.t === 'end').ranking; assert.equal(new Set(rank.map(r => r.id)).size, 6);
    assert.equal(rank.reduce((a, r) => a + r.wins, 0), fights.length); assert.ok(rank[0].wins >= rank[1].wins);
    assert.equal(rank[0].wins === 2 || fights.length === 3, true);
  }
});

test('everyone gets the same question, and answering lets you pick gear', () => {
  const asked = new Map();
  const { me } = play(3, 2, { second: true, on(h, id, m) {
    if (m.t === 'q') { asked.set(id, [...(asked.get(id) || []), m.prompt]); h.receive(id, { t: 'ans', text: 'zzzzzz' }); }
    if (m.t === 'no') h.receive(id, { t: 'ans', text: A.index(h.q).byTier[5][0].name });
    if (m.t === 'reveal') { assert.equal(m.offer.length, 6); assert.equal(m.picks, 2); h.receive(id, { t: 'pick', i: 0 }); h.receive(id, { t: 'pick', i: 0 }); h.receive(id, { t: 'pick', i: 'constructor' }); h.receive(id, { t: 'pick', i: 1 }); }
  } });
  const [a, b] = [...asked.values()]; assert.deepEqual(a, b);
  assert.ok(me.kit.weapon); assert.equal(me.tiers.join(''), '55555');
});

test('a player who leaves mid-match is finished by a bot', () => {
  let left = false; const { h } = play(9, 1, { second: true, on(host, id, m) { if (m.t === 'q' && m.round === 4 && !left) { left = true; host.leave(2); } } });
  assert.equal(h.phase, 'end'); assert.ok(h.players.find(p => p.id === 2).bot);
});

test('junk from the network is ignored', () => {
  const h = new Host({ send() {}, rnd: seeded(1) }); const p = h.join({ toString: () => '<img>\u202e' }); assert.equal(p.name, '<img>');
  h.start(); for (const m of [null, 5, 'x', {}, { t: 'pick', i: 'constructor' }, { t: 'pick', i: -1 }, { t: 'ans', text: { a: 1 } }, { t: 'in', x: NaN }]) h.receive(p.id, m);
  while (h.phase !== 'arena') h.tick(100);
  h.receive(p.id, { t: 'in', x: 1e9, y: Infinity, a: 'left', f: 1 });
  const s = h.sim.players.find(o => o.id === p.id); for (let i = 0; i < 400; i++) h.tick(16.7);
  assert.ok(Number.isFinite(s.x) && s.input.mx === 1 && s.input.my === 0);
});

test('the safe water closes completely, so idle players still finish', () => {
  assert.equal(zoneAt(1e4), 0);
  const kit = Gear.newKit(); for (let i = 0; i < 10; i++) Gear.equip(kit, { id: 'leech', tier: 5 }); Gear.equip(kit, { id: 'jelly', tier: 5 });
  for (const map of MAPS) {
    const s = new Sim([{ id: 1, kit }, { id: 2, kit }], seeded(2), map); let n = 0; while (!s.over && n++ < 60 * 400) s.step(1 / 60);
    assert.ok(s.over, map.name); assert.ok(s.t < 300);
  }
});

test('published lists are accepted, but only the hand-ranked answers are shown', () => {
  const m = (p, s) => A.match(find(p), s);
  assert.ok(m('Name a city or town in the United States', 'Palo Alto')); assert.ok(m('Name a river', 'river thames')); assert.ok(m('Name a lake', 'Como'));
  assert.equal(m('Name a type of cheese', 'cheddar cheese').name, 'Cheddar'); assert.equal(m('Name a fruit', 'cherries').name, 'Cherry');
  assert.equal(m('Name an insect', 'spider'), null); assert.equal(m('Name a mammal', 'eagle'), null);
  for (const q of QS) for (const tier of A.index(q).byTier) assert.ok(tier.every(e => !e.extra));
});

test('two of a family give a bonus, and repeats do not count twice', () => {
  const kit = Gear.newKit(); Gear.equip(kit, { id: 'snail', tier: 0 }); Gear.equip(kit, { id: 'snail', tier: 0 });
  assert.equal(Gear.combos(kit).storm, 1); const before = Gear.stats(kit).rate;
  Gear.equip(kit, { id: 'anem', tier: 0 }); assert.equal(Gear.combos(kit).storm, 2); assert.ok(Gear.stats(kit).rate > before);
  assert.ok(Object.values(Gear.GEAR).every(g => Gear.SETS[g.set]));
});

test('shooting a powder keg blows it up, and it comes back', () => {
  const s = new Sim([{ id: 1, kit: Gear.newKit() }, { id: 2, kit: Gear.newKit() }], seeded(5), MAPS.find(m => m.id === 'wreck')); s.countdown = 0; s.practice = true;
  const keg = s.corals.find(c => c.kind === 'keg'), [a, b] = s.players;
  a.x = keg.x + 100; a.y = keg.y; a.input.aim = Math.PI; a.input.fire = true; b.x = keg.x; b.y = keg.y + 70;
  for (let i = 0; i < 30; i++) s.step(1 / 60);
  assert.ok(keg.gone); assert.ok(b.hp < b.st.hp || b.respawn > 0); a.input.fire = false;
  a.x = b.x = -600; for (let i = 0; i < 60 * 22; i++) s.step(1 / 60); assert.ok(!keg.gone);
});

test('the practice tank never ends and lets you change gear', () => {
  const got = [], h = new Host({ send: (id, m) => got.push(m), rnd: seeded(3) }); const p = h.join('Me'); h.practice(); h.spar(true);
  const kit = Gear.newKit(); Gear.equip(kit, { id: 'lance', tier: 5 }); h.wear(kit);
  for (let i = 0; i < 60 * 200; i++) { h.receive(p.id, { t: 'in', x: 0, y: 0, a: i / 50, f: true }); h.tick(1000 / 60); }
  assert.equal(h.phase, 'arena'); assert.equal(h.sim.players[0].wid, 'lance'); assert.equal(h.sim.players[0].lives, LIVES); assert.ok(got.some(m => m.t === 'kit'));
});

test('nothing gets through a barrier: not a dash, a shot or a claw', () => {
  const kit = Gear.newKit(); Gear.equip(kit, { id: 'claw', tier: 5 }); Gear.equip(kit, { id: 'jet', tier: 5 });
  for (const map of MAPS) for (let seed = 1; seed < 4; seed++) {
    const s = new Sim([{ id: 1, kit }, { id: 2, kit: Gear.newKit() }], seeded(seed), map, true), [a, b] = s.players; s.countdown = 0;
    s.layout.vents = s.layout.jellies = []; s.layout.current = 0; b.st.hp = b.hp = 1e9;
    for (const c of s.corals.filter(o => o.kind !== 'keg')) {
      const ang = c.hx != null ? Math.atan2(c.hx, -c.hy) : 1, out = c.r + 34, at = k => [c.x + Math.cos(ang) * k, c.y + Math.sin(ang) * k];
      [a.x, a.y] = at(-out); [b.x, b.y] = at(out); a.vx = a.vy = b.vx = b.vy = a.dashCd = a.dashT = 0; const hp = b.hp;
      Object.assign(a.input, { mx: Math.cos(ang), my: Math.sin(ang), aim: ang, fire: true, dash: true });
      for (let i = 0; i < 12; i++) {
        s.step(1 / 60);
        for (const o of s.corals) if (!o.gone) assert.ok(Maps.gapTo(o, a.x, a.y) > 21, map.name + ' ' + o.kind);
        assert.ok((a.x - c.x) * Math.cos(ang) + (a.y - c.y) * Math.sin(ang) < 0, map.name + ': swam through a ' + c.kind);
      }
      if (c.r > 15 || c.hx != null) assert.equal(b.hp, hp, 'clawed through a ' + c.kind);
    }
  }
  // The two halves of the wreck have no gaps between their planks.
  const hull = MAPS.find(m => m.id === 'wreck').make(seeded(1)).corals.filter(c => c.hx != null);
  for (let i = 0; i < hull.length; i++) if (i % 6 < 5) assert.ok(Math.hypot(hull[i].x + hull[i].hx - hull[i + 1].x + hull[i + 1].hx, hull[i].y + hull[i].hy - hull[i + 1].y + hull[i + 1].hy) < 2);
});

test('controls: a key does one job, and damaged settings are ignored', () => {
  const C = require('../js/controls.js'); C.reset(); assert.equal(C.actionOf('KeyW'), 'up');
  assert.equal(C.set('dash', 0, 'KeyW'), 'up'); assert.equal(C.actionOf('KeyW'), 'dash'); assert.deepEqual(C.binds.up, ['', 'ArrowUp']);
  C.load('{"binds":{"up":["KeyI",""],"fire":[1,2],"dash":["Escape",""]},"turn":99}');
  assert.deepEqual(C.binds.up, ['KeyI', '']); assert.deepEqual(C.binds.fire, C.DEFAULTS.fire); assert.deepEqual(C.binds.dash, C.DEFAULTS.dash); assert.equal(C.turn, 1);
  C.load('not json'); assert.deepEqual(C.binds, C.DEFAULTS); assert.equal(C.label('ShiftLeft'), 'Shift');
});

test('nobody waits for bots once every person has answered or skipped', () => {
  for (const how of ['ans', 'skip']) {
    const h = new Host({ rnd: seeded(8), send() {} }), p = h.join('Me'); h.setBots(5); h.start(); h.tick(100);
    h.receive(p.id, how === 'ans' ? { t: 'ans', text: A.index(h.q).byTier[2][0].name } : { t: 'skip' });
    let ms = 0; while (h.phase === 'question') { h.tick(50); ms += 50; } assert.ok(ms <= 1000, how + ' waited ' + ms);
    if (how === 'ans') { h.receive(p.id, { t: 'pick', i: 0 }); h.receive(p.id, { t: 'pick', i: 1 }); ms = 0; while (h.phase === 'pick') { h.tick(50); ms += 50; } assert.ok(ms <= 2600, 'picking waited ' + ms); }
  }
});

test('a typo is shown to the player before it counts', () => {
  const got = [], h = new Host({ rnd: seeded(8), send: (id, m) => got.push(m) }), p = h.join('Me'); h.setBots(1); h.start(); h.q = find('Name a country in Africa');
  h.receive(p.id, { t: 'ans', text: 'Madagasgar' }); assert.equal(p.ans, null); assert.deepEqual(got.at(-1), { t: 'maybe', text: 'Madagasgar', name: 'Madagascar' });
  h.receive(p.id, { t: 'ans', text: 'Madagascar' }); assert.equal(p.ans.name, 'Madagascar');
  assert.equal(A.check(h.q, 'the gambia').fixed, false); assert.equal(A.check(find('Name a fruit'), 'cherries').fixed, false);
});

test('Surface holds only the most obvious answers, and gear matches the category', () => {
  for (const q of QS) { assert.ok(A.index(q).byTier[0].length <= 2, q.prompt); assert.ok(Gear.THEME[q.cat], q.cat); }
  const rnd = seeded(2); for (let i = 0; i < 40; i++) { const o = Gear.offer(Gear.newKit(), 3, rnd, 'Geography', 1); assert.equal(o.length, 5); assert.ok(o.filter(x => Gear.GEAR[x.id].set === 'tide').length >= 3); }
});

test('dying tells you what did it', () => {
  const kit = Gear.newKit(); Gear.equip(kit, { id: 'claw', tier: 5 }); const got = [];
  const h = new Host({ rnd: seeded(4), send: (id, m) => got.push(m) }), me = h.join('Me'); h.practice(); const [a, b] = h.sim.players;
  h.sim.dress(b, kit); b.input.aim = Math.PI; b.input.fire = true;
  for (let i = 0; i < 400 && !got.some(m => m.t === 'dead'); i++) { a.x = b.x - 60; a.y = b.y; h.tick(1000 / 60); }
  const d = got.find(m => m.t === 'dead'); assert.equal(d.by, b.id); assert.equal(d.how, 'claw'); assert.equal(d.why[0].how, 'claw'); assert.ok(d.why[0].amt > 400); assert.equal(me.id, d.id);
});
