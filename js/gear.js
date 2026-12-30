/* Rarity tiers and everything you can pick between rounds. */
(function (root) {
  const TIERS = [
    { name: 'Surface',  color: '#9fd8e6', picks: 2, note: 'everyone thinks of this one' },
    { name: 'Shallows', color: '#5fd3a4', picks: 3, note: 'still pretty common' },
    { name: 'Reef',     color: '#58a6ff', picks: 3, note: 'a solid find' },
    { name: 'Twilight', color: '#b98bff', picks: 4, note: 'not many get here' },
    { name: 'Midnight', color: '#ffb84d', picks: 4, note: 'a proper deep cut' },
    { name: 'Trench',   color: '#ff5d8f', picks: 5, note: 'almost nobody knows this' },
  ];
  const POWER = [1, 1.17, 1.36, 1.6, 1.9, 2.3];

  const pct = n => Math.round(n * 100) + '%';
  // slot: weapon | shell | fins | ability (you hold two) | charm (they all stack)
  const G = {
    claw:   { slot: 'weapon', name: 'Snapping Claw', d: p => `Close-range swipe, ${Math.round(36 * p)} damage. You swim and dash faster and shrug off damage`, w: { bulk: true, dmg: 36, cd: .4, kind: 'melee', range: 118, pref: 70 } },
    bubble: { slot: 'weapon', name: 'Bubble Blaster', d: p => `Rapid stream, ${Math.round(8 * p)} damage a bubble`, w: { dmg: 8, cd: .13, speed: 640, life: .95, r: 7, spread: .16, pref: 300 } },
    urchin: { slot: 'weapon', name: 'Urchin Scatter', d: p => `Six spines at once, ${Math.round(13 * p)} damage each`, w: { dmg: 13, cd: .72, speed: 800, life: .48, r: 6, spread: .36, n: 6, pref: 110 } },
    lance:  { slot: 'weapon', name: 'Swordfish Lance', d: p => `Slow, fast-flying and piercing, ${Math.round(24 * p)} damage`, w: { dmg: 24, cd: 1.35, speed: 1350, life: .46, r: 9, pierce: true, pref: 420 } },
    torp:   { slot: 'weapon', name: 'Angler Torpedo', d: p => `Homes in and explodes, ${Math.round(21 * p)} damage`, w: { dmg: 21, cd: 1.25, speed: 430, life: 1.5, r: 11, blast: 105, home: 1.3, pref: 380 } },
    eel:    { slot: 'weapon', name: 'Eel Lightning', d: p => `Zaps whoever you point near, ${Math.round(14 * p)} damage`, w: { dmg: 14, cd: .3, kind: 'zap', range: 300, pref: 220 } },
    star:   { slot: 'weapon', name: 'Starfish Boomerang', d: p => `Hits going out and coming back, ${Math.round(26 * p)} damage`, w: { dmg: 26, cd: .72, speed: 700, life: 1.1, r: 14, back: true, pierce: true, pref: 260 } },

    ink:    { slot: 'ability', name: 'Ink Cloud', cd: 12, d: p => `Vanish and swim faster for ${(2.2 * p).toFixed(1)}s` },
    puff:   { slot: 'ability', name: 'Puffer Shield', cd: 12, d: p => `Block everything for ${(1.5 * p).toFixed(1)}s` },
    whirl:  { slot: 'ability', name: 'Whirlpool', cd: 11, d: p => `Drags rivals in, ${Math.round(22 * p)} damage a second` },
    mine:   { slot: 'ability', name: 'Depth Charge', cd: 8, d: p => `Drop a trap that bursts for ${Math.round(55 * p)}` },
    kelp:   { slot: 'ability', name: 'Kelp Snack', cd: 14, d: p => `Heal ${Math.round(55 * p)} health` },
    shock:  { slot: 'ability', name: 'Sonar Shock', cd: 11, d: p => `Stun everyone close by for ${(.75 * p).toFixed(1)}s` },

    barn:   { slot: 'shell', name: 'Barnacle Plate', s: p => ({ armor: .13 * p }), d: p => `Take ${pct(.13 * p)} less damage` },
    lob:    { slot: 'shell', name: 'Lobster Shell', s: p => ({ hp: 65 * p }), d: p => `+${Math.round(65 * p)} health` },
    spike:  { slot: 'shell', name: 'Spiny Coat', s: p => ({ thorns: .2 * p, hp: 22 * p }), d: p => `Return ${pct(.2 * p)} of damage, +${Math.round(22 * p)} health` },
    jelly:  { slot: 'shell', name: 'Jelly Veil', s: p => ({ regen: 3.4 * p }), d: p => `Heal ${(3.4 * p).toFixed(1)} health a second` },

    fly:    { slot: 'fins', name: 'Flying Fish Fins', s: p => ({ speed: .13 * p }), d: p => `Swim ${pct(.13 * p)} faster` },
    jet:    { slot: 'fins', name: 'Squid Jets', s: p => ({ dash: .25 * p, speed: .04 * p }), d: p => `Dash recharges ${pct(.25 * p)} quicker` },
    legs:   { slot: 'fins', name: 'Crab Legs', s: p => ({ speed: .07 * p, hp: 28 * p }), d: p => `${pct(.07 * p)} faster, +${Math.round(28 * p)} health` },

    pearl:  { slot: 'charm', name: 'Black Pearl', s: p => ({ dmg: .08 * p }), d: p => `+${pct(.08 * p)} damage` },
    snail:  { slot: 'charm', name: 'Clockwork Snail', s: p => ({ rate: .08 * p }), d: p => `Attack ${pct(.08 * p)} faster` },
    leech:  { slot: 'charm', name: 'Friendly Leech', s: p => ({ steal: .06 * p }), d: p => `Heal ${pct(.06 * p)} of damage you deal` },
    tooth:  { slot: 'charm', name: 'Shark Tooth', s: p => ({ crit: .09 * p }), d: p => `+${pct(.09 * p)} chance of a double hit` },
    kelpw:  { slot: 'charm', name: 'Kelp Wrap', s: p => ({ hp: 34 * p }), d: p => `+${Math.round(34 * p)} health` },
    anem:   { slot: 'charm', name: 'Lucky Anemone', s: p => ({ cdr: .1 * p }), d: p => `Abilities recharge ${pct(.1 * p)} quicker` },
  };
  Object.keys(G).forEach(id => { G[id].id = id; });
  const PINCERS = { slot: 'weapon', name: 'Bare Pincers', w: { dmg: 9, cd: .36, speed: 600, life: .7, r: 6, spread: .06, pref: 220 } };
  const SLOT_NAMES = { weapon: 'Weapon', shell: 'Shell', fins: 'Fins', ability: 'Ability', charm: 'Charm' };

  const newKit = () => ({ weapon: null, shell: null, fins: null, abilities: [], charms: [] });
  const describe = it => G[it.id].d(POWER[it.tier]);

  /* What taking this item would throw out, if anything. */
  function replaces(kit, it) {
    const slot = G[it.id].slot;
    if (slot === 'charm') return null;
    if (slot === 'ability') {
      const same = kit.abilities.find(a => a.id === it.id);
      if (same) return same;
      return kit.abilities.length < 2 ? null : kit.abilities.reduce((a, b) => (b.tier < a.tier ? b : a));
    }
    return kit[slot];
  }
  function equip(kit, it) {
    const slot = G[it.id].slot, out = replaces(kit, it);
    if (slot === 'charm') kit.charms.push(it);
    else if (slot === 'ability') {
      if (out) kit.abilities[kit.abilities.indexOf(out)] = it; else kit.abilities.push(it);
    } else kit[slot] = it;
  }

  /* A rarer answer means better gear AND more of it to choose from. */
  function offer(kit, tier, rnd) {
    const ids = Object.keys(G), out = [];
    // Never offer a worse or equal copy of something you already hold.
    const useful = id => {
      const old = replaces(kit, { id, tier });
      return !(old && old.id === id && old.tier >= tier);
    };
    const take = pool => {
      pool = pool.filter(id => !out.includes(id) && useful(id));
      if (pool.length) out.push(pool[Math.floor(rnd() * pool.length)]);
    };
    const slot = s => ids.filter(id => G[id].slot === s);
    if (!kit.weapon) take(slot('weapon'));
    const order = ['weapon', 'shell', 'fins', 'ability', 'charm', 'charm', 'ability'];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (const s of order) { if (out.length >= TIERS[tier].picks) break; take(slot(s)); }
    return out.map(id => ({ id, tier }));
  }

  function stats(kit) {
    const s = { hp: 280, speed: 0, dmg: 0, rate: 0, regen: 0, steal: 0, crit: .05, armor: 0, thorns: 0, dash: 0, cdr: 0 };
    [kit.shell, kit.fins, ...kit.charms].filter(Boolean).forEach(it => {
      const add = G[it.id].s(POWER[it.tier]);
      for (const k in add) s[k] += add[k];
    });
    if (kit.weapon && G[kit.weapon.id].w.bulk) { s.speed += .22; s.armor += .3; s.dash += .3; }
    s.armor = Math.min(.6, s.armor); s.cdr = Math.min(.6, s.cdr); s.dash = Math.min(.65, s.dash);
    s.crit = Math.min(.75, s.crit); s.steal = Math.min(.35, s.steal);
    s.speed = 265 * (1 + Math.min(.45, s.speed));
    s.hp = Math.round(s.hp);
    return s;
  }

  const api = { TIERS, POWER, GEAR: G, PINCERS, SLOT_NAMES, newKit, describe, replaces, equip, offer, stats };
  root.KrillGear = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
