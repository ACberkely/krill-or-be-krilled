/* Which keys and mouse buttons do what. Two slots each, saved in this browser. */
(function (root) {
  const ACTIONS = { up: 'Swim up / forward', down: 'Swim down / back', left: 'Swim left', right: 'Swim right', fire: 'Attack (hold)', dash: 'Dash', q: 'First ability', e: 'Second ability', lock: 'Shift lock on / off' };
  const DEFAULTS = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], fire: ['Mouse0', ''], dash: ['Space', 'Mouse2'], q: ['KeyQ', ''], e: ['KeyE', ''], lock: ['ShiftLeft', 'ShiftRight'] };
  const NAMES = { Mouse0: 'Left click', Mouse1: 'Middle click', Mouse2: 'Right click', Mouse3: 'Mouse 4', Mouse4: 'Mouse 5', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', ShiftLeft: 'Shift', ShiftRight: 'Right Shift', Space: 'Space', Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\' };
  // Keys the browser or the computer keeps for itself.
  const BANNED = /^(Escape|Control|Alt|Meta|OS|F\d|ContextMenu|Unidentified|$)/;
  let layout = null, binds, turn;
  const copy = o => JSON.parse(JSON.stringify(o)), valid = c => typeof c === 'string' && (c === '' || (/^[A-Za-z0-9]{1,24}$/.test(c) && !BANNED.test(c)));

  function load(text) {
    binds = copy(DEFAULTS); turn = 1;
    try {
      const s = JSON.parse(text) || {};
      for (const a in ACTIONS) if (s.binds && Array.isArray(s.binds[a]) && s.binds[a].length === 2 && s.binds[a].every(valid)) binds[a] = s.binds[a].slice();
      if (s.turn >= .2 && s.turn <= 3) turn = +s.turn;
    } catch (e) { /* nothing saved, or it's damaged */ }
  }
  const save = () => { try { localStorage.setItem('krill-controls', JSON.stringify({ binds, turn })); } catch (e) { /* storage may be blocked */ } };
  let saved = ''; try { saved = localStorage.getItem('krill-controls') || ''; } catch (e) { /* fine */ }
  load(saved);
  // Show the letter that is really printed on the key, on keyboards that aren't QWERTY.
  try { if (navigator.keyboard && navigator.keyboard.getLayoutMap) navigator.keyboard.getLayoutMap().then(m => { layout = m; }, () => {}); } catch (e) { /* not supported */ }
  function label(code) {
    if (!code) return 'Not set';
    if (NAMES[code]) return NAMES[code];
    if (layout && layout.get(code)) return layout.get(code).toUpperCase();
    return code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/([a-z])([A-Z])/g, '$1 $2');
  }

  const api = {
    ACTIONS, DEFAULTS, label, load, banned: c => BANNED.test(c),
    get binds() { return binds; }, get turn() { return turn; }, set turn(v) { turn = v; save(); },
    actionOf: code => Object.keys(binds).find(a => code && binds[a].includes(code)),
    main: a => label(binds[a].find(Boolean)),
    /* Give a key to an action. Returns the action it was taken from, if any. */
    set(action, slot, code) {
      const from = api.actionOf(code);
      if (from) binds[from] = binds[from].map(c => (c === code ? '' : c));
      binds[action][slot] = code; save(); return from === action ? undefined : from;
    },
    reset() { binds = copy(DEFAULTS); turn = 1; save(); },
  };
  root.KrillControls = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
