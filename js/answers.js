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

  const cache = new WeakMap();
  function index(q) {
    let ix = cache.get(q);
    if (ix) return ix;
    ix = { map: new Map(), byTier: [] };
    q.tiers.forEach((line, tier) => {
      ix.byTier[tier] = [];
      line.split(',').forEach(part => {
        const names = part.split('=').map(s => s.trim()).filter(Boolean);
        if (!names.length) return;
        const entry = { name: names[0], tier };
        ix.byTier[tier].push(entry);
        names.forEach(n => { const k = key(n); if (!ix.map.has(k)) ix.map.set(k, entry); });
      });
    });
    cache.set(q, ix);
    return ix;
  }

  function match(q, text) {
    const k = key(text), ix = index(q);
    if (!k) return null;
    if (ix.map.has(k)) return ix.map.get(k);
    const max = k.length >= 9 ? 2 : k.length >= 5 ? 1 : 0;
    if (!max) return null;
    let best = null, bd = max + 1;
    for (const [cand, e] of ix.map) {
      if (cand[0] !== k[0] || cand.length < 5) continue;
      const d = distance(k, cand, max);
      // A tie goes to the more common answer, so a typo never upgrades you.
      if (d < bd || (d === bd && best && e.tier < best.tier)) { best = e; bd = d; }
    }
    return bd <= max ? best : null;
  }

  const api = { match, index, key, distance };
  root.KrillAnswers = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
