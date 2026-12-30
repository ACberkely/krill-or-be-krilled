/* Turns what a player typed into an answer from the bank (or null). */
(function (root) {
  const fold = s => String(s).toLowerCase()
    .replace(/\+/g, 'plus').replace(/#/g, 'sharp').replace(/&/g, ' and ')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/['’.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
  // Spaces, a leading article and a plural "s" never matter.
  const key = s => {
    let k = fold(s).replace(/^(the|a|an|some|my) (?=\S)/, '').replace(/ /g, '');
    return k.length > 3 ? k.replace(/s$/, '') : k;
  };

  function distance(a, b, max) { // Damerau-Levenshtein with early exit
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = null, p = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const c = [i]; let low = i;
      for (let j = 1; j <= b.length; j++) {
        const same = a[i - 1] === b[j - 1];
        c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (same ? 0 : 1));
        if (p2 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
        low = Math.min(low, c[j]);
      }
      if (low > max) return max + 1;
      p2 = p; p = c;
    }
    return p[b.length];
  }

  // "Red apple" counts as "apple" where the question asks for kinds of thing. It never scores above the plain word.
  const KINDS = new Set(['Food', 'Animals', 'Nature', 'Fashion', 'Home', 'Tools', 'Weapons', 'Vehicles', 'Buildings', 'Jobs', 'Games']);
  const ODD = { mice: 'mouse', geese: 'goose', feet: 'foot', teeth: 'tooth', men: 'man', women: 'woman', people: 'person', oxen: 'ox', lice: 'louse', cacti: 'cactus', octopi: 'octopus', octopuses: 'octopus', walruses: 'walrus' };
  const cache = new WeakMap();
  function index(q) {
    let ix = cache.get(q);
    if (ix) return ix;
    // byTier holds the answers worth showing people; map holds everything that is accepted.
    ix = { map: new Map(), byTier: [], noise: q.noise ? new RegExp(`\\b(?:${q.noise})(?:s|es)?\\b`, 'g') : null };
    const short = [];
    const add = (lines, extra) => lines.forEach((line, tier) => {
      if (!extra) ix.byTier[tier] = [];
      line.split(',').forEach(part => {
        const names = part.split('=').map(s => s.trim()).filter(Boolean);
        if (!names.length) return;
        if (extra && ix.noise) { // "cheddar cheese" is just "cheddar" again
          const same = names.map(n => ix.map.get(bare(ix, n))).find(Boolean);
          if (same) { names.forEach(n => { const k = key(n); if (!ix.map.has(k)) ix.map.set(k, same); }); return; }
        }
        const entry = { name: names[0], tier, extra };
        if (!extra) ix.byTier[tier].push(entry);
        names.forEach(n => {
          const k = key(n); if (!ix.map.has(k)) ix.map.set(k, entry);
          if (ix.noise) { const b = bare(ix, n); if (b && b !== k) short.push([b, entry]); }
        });
      });
    });
    add(q.tiers, false);
    if (q.extra) add(q.extra, true);
    // "Como" counts for "Lake Como", unless "Como" is an answer in its own right.
    short.forEach(([b, e]) => { if (b.length > 1 && !ix.map.has(b)) ix.map.set(b, e); });
    cache.set(q, ix);
    return ix;
  }
  // The answer without the words that only repeat the question.
  const bare = (ix, s) => { const t = fold(s).replace(ix.noise, ' ').replace(/^\s*(of|the)\b/, ' ').trim(); return t ? key(t) : ''; };

  /* The entry for what someone typed, or null. */
  const match = (q, text) => check(q, text).entry;
  /* The same, and whether it had to be corrected: a typo, or "red apple" for "apple". */
  function check(q, text) { const out = { fixed: false }; out.entry = find(q, text, out); return out; }
  function find(q, text, out) {
    const k = key(text), ix = index(q);
    if (!k) return null;
    if (ix.map.has(k)) return ix.map.get(k);
    const b = ix.noise ? bare(ix, text) : '';
    if (b && ix.map.has(b)) return ix.map.get(b);
    // Other word endings: berries and berry, foxes and fox, loaves and loaf.
    for (const [re, to] of [[/ie$/, 'y'], [/e$/, ''], [/ve$/, 'f'], [/ve$/, 'fe'], [/y$/, 'ie']]) { const v = k.replace(re, to); if (v !== k && v.length > 2 && ix.map.has(v)) return ix.map.get(v); }
    if (q.exact) return null;
    const words = fold(text).split(' '), last = words[words.length - 1];
    if (ODD[last]) return find(q, [...words.slice(0, -1), ODD[last]].join(' '), out);
    out.fixed = true; // from here on it's a guess at what they meant
    const max = k.length >= 9 ? 2 : k.length >= 5 ? 1 : 0;
    const part = () => { // the longest ending that is an answer
      if (!KINDS.has(q.cat)) return null;
      for (let i = 1; i < words.length; i++) { const e = ix.map.get(key(words.slice(i).join(' '))); if (e && e.tier < 4) return e; }
      return null;
    };
    if (!max) return part();
    let best = null, bd = max + 1;
    for (const [cand, e] of ix.map) {
      // The long tail of obscure answers has to be spelled almost right.
      if (cand[0] !== k[0] || cand.length < (e.extra ? 7 : 5)) continue;
      const d = distance(k, cand, e.extra ? 1 : max);
      if (d > (e.extra ? 1 : max)) continue;
      // A tie goes to the more common answer, so a typo never upgrades you.
      if (d < bd || (d === bd && best && e.tier < best.tier)) { best = e; bd = d; }
    }
    return bd <= max && best ? best : part();
  }

  const api = { match, check, index, key, distance };
  root.KrillAnswers = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
