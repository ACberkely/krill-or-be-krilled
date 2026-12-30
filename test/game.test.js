const test = require('node:test'), assert = require('node:assert');
const QS = require('../js/bank.js'), A = require('../js/answers.js'), Gear = require('../js/gear.js');
const { Host } = require('../js/host.js'), { Sim, zoneAt } = require('../js/sim.js');
const { MAPS } = require('../js/maps.js');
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

test('a match is ten different questions, then the arena, then a full ranking', () => {
  for (let s = 1; s <= 12; s++) {
    const { h, log } = play(s, 5);
    assert.equal(h.phase, 'end', 'seed ' + s);
    const qs = log.filter(m => m.t === 'q'); assert.equal(qs.length, 10); assert.equal(new Set(qs.map(q => q.prompt)).size, 10);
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
    if (m.t === 'reveal') { assert.equal(m.offer.length, 5); h.receive(id, { t: 'pick', i: 0 }); }
  } });
  const [a, b] = [...asked.values()]; assert.deepEqual(a, b);
  assert.ok(me.kit.weapon); assert.equal(me.tiers.join(''), '5555555555');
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
  assert.equal(h.phase, 'arena'); assert.equal(h.sim.players[0].wid, 'lance'); assert.equal(h.sim.players[0].lives, 3); assert.ok(got.some(m => m.t === 'kit'));
});
