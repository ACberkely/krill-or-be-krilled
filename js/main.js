/* Screens, controls, and the link between this player and the match. */
(function () {
  const Gear = KrillGear, Scene = KrillScene, Snd = KrillSound, { icon } = KrillArt, { TIERS, GEAR } = Gear;
  const ui = document.getElementById('ui'), hud = document.getElementById('hud'), toastEl = document.getElementById('toast'), muteBtn = document.getElementById('mute'), keysBtn = document.getElementById('keysbtn'), Ctl = window.KrillControls;
  const PREVIEW = !!window.KRILL_PREVIEW; // a copy hosted where players can't connect to each other
  const touch = matchMedia('(pointer: coarse)').matches;

  let host = null, room = null, client = null, timer = null; // hosting: host + room; joined: client
  let me = 0, roster = [], kits = new Map(), hosting = false, screen = 'home', deadline = 0, total = 1, tiers = [];
  const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

  /* h('div.cls', {props}, ...children). Text always goes in as text, never as markup. */
  function h(tag, props, ...kids) {
    const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div'); if (cls.length) el.className = cls.join(' ');
    for (const k in props || {}) { const v = props[k]; if (v == null || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'css') for (const p in v) el.style.setProperty(p, v[p]); else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v); }
    el.append(...kids.flat().filter(x => x != null && x !== false)); return el;
  }
  const show = (name, ...kids) => { screen = name; ui.className = name; ui.replaceChildren(...kids); ui.scrollTop = 0; hud.hidden = name !== 'arena'; if (name !== 'arena') { letGo(); document.body.classList.remove('shiftlock'); } document.body.classList.toggle('fighting', name === 'arena'); };
  let toastT; const toast = s => { toastEl.textContent = s; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 4500); };
  const who = id => roster.find(p => p.id === id) || { name: '?', color: '#fff', id };
  const pic = (id, tier) => window.KrillModels && Scene.three ? h('img.pic', { src: KrillModels.picture(id, tier), alt: '', draggable: false }) : icon(id);
  const badge = t => h('span.tier', { css: { '--c': t >= 0 ? TIERS[t].color : '#7f97a0' } }, t >= 0 ? TIERS[t].name : 'No answer');
  const nameTag = p => h('span.who', { css: { '--c': p.color } }, h('i.dot'), p.name, p.id === me ? h('small', null, ' (you)') : null);

  /* ---- home and rooms ---- */
  function home(err) {
    leave(); Scene.set('home', 0);
    const nameI = h('input', { id: 'name', maxLength: 14, value: store.get('krill-name'), placeholder: 'Your name', autocomplete: 'off', spellcheck: false });
    const codeI = h('input', { id: 'code', maxLength: 4, placeholder: 'Code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, oninput() { codeI.value = codeI.value.toUpperCase().replace(/[^A-Z]/g, ''); } });
    const m = /^#([A-Za-z]{4})$/.exec(location.hash); if (m) codeI.value = m[1].toUpperCase();
    const name = () => { const n = KrillHost.cleanName(nameI.value); store.set('krill-name', nameI.value.trim()); return n; };
    lock.want = false;
    show('home', h('section.hero', null,
      h('h1', null, 'Krill or Be Krilled'),
      h('p.lead', null, 'Everyone gets the same question. The rarer your answer, the better the gear you choose from. After ten rounds, you fight a best of three with whatever you picked.'),
      h('div.card', null,
        h('label', { htmlFor: 'name' }, 'Name'), nameI,
        h('button.big', { type: 'button', onclick: () => openHost(name(), false) }, 'Play against bots'),
        h('button.alt', { type: 'button', onclick: () => practice(name()) }, 'Practice tank'),
        h('button.alt', { type: 'button', onclick: openControls }, 'Controls'),
        PREVIEW ? h('p.hint', null, 'Rooms for friends only work on the game’s own website, not in this preview.') : [
          h('button.alt', { type: 'button', onclick: () => openHost(name(), true) }, 'Host a room for friends'),
          h('form.join', { onsubmit(e) { e.preventDefault(); if (codeI.value.length !== 4) return toast('Room codes are four letters.'); joinRoom(codeI.value, name()); } }, h('label.sr', { htmlFor: 'code' }, 'Room code'), codeI, h('button.alt', { type: 'submit' }, 'Join a room'))]),
      err ? h('p.error', { role: 'alert' }, err) : null,
      h('p.credit', null, 'A fan-made game inspired by ', h('a', { href: 'https://krillion.io', target: '_blank', rel: 'noopener' }, 'Krillion'), '. Not affiliated with it.')));
    Scene.crew([], 0);
  }
  function leave() {
    if (client) client.close(); if (room) room.close(); if (timer) timer.stop();
    client = room = host = timer = null; hosting = false; roster = []; kits = new Map(); tiers = [];
  }

  /* A worker keeps the match running at full speed if the host switches tabs. */
  function ticker(fn) {
    let last = performance.now(); const go = () => { const n = performance.now(), d = n - last; last = n; fn(Math.min(d, 1000)); };
    try {
      const url = URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),16)'], { type: 'text/javascript' })), w = new Worker(url); let ok = false, iv = 0;
      w.onmessage = () => { ok = true; go(); }; const chk = setTimeout(() => { if (!ok) iv = setInterval(go, 16); }, 800);
      return { stop() { w.terminate(); clearInterval(iv); clearTimeout(chk); URL.revokeObjectURL(url); } };
    } catch (e) { const iv = setInterval(go, 16); return { stop() { clearInterval(iv); } }; }
  }

  function openHost(name, online) {
    if (online && !KrillNet.available()) return toast('This browser can’t connect to other players.');
    leave(); hosting = true;
    const fast = Math.max(1, Math.min(20, +new URLSearchParams(location.search).get('fast') || 1)); // ?fast=5 speeds up the quiz, for testing
    let mine = null; const early = [];
    const mk = code => {
      host = new KrillHost.Host({ code, fast, send(id, m) { if (!mine) early.push([id, m]); else if (id === mine.id) handle(m); else if (room) room.send(id, m); } });
      if (online) host.bots = 0;
      mine = host.join(name); early.filter(e => e[0] === mine.id).forEach(e => handle(e[1]));
      const live = host; timer = ticker(ms => live.tick(ms));
    };
    if (!online) return mk(null);
    show('wait', h('div.card', null, h('h2', null, 'Opening your room…')));
    room = KrillNet.hostRoom({
      ready: code => mk(code),
      join(n, bind) { // bind before the lobby message goes out, or the newcomer misses it
        const next = host.nextId; bind(next); const p = host.join(n); if (p.err) return p; return p;
      },
      leave: id => host && host.leave(id), message: (id, m) => host && host.receive(id, m), fail: why => home(why),
    });
  }
  function practice(name) {
    leave(); hosting = true; let mine = null; const early = [];
    host = new KrillHost.Host({ send(id, m) { if (!mine) early.push(m); else if (id === mine.id) handle(m); } });
    mine = host.join(name); me = mine.id; roster = host.publicPlayers(); const live = host; host.practice(); host.wear(tryKit); timer = ticker(ms => live.tick(ms));
  }
  function joinRoom(code, name) {
    if (!KrillNet.available()) return toast('This browser can’t connect to other players.');
    leave(); show('wait', h('div.card', null, h('h2', null, 'Finding room ' + code + '…'), h('button.alt', { type: 'button', onclick: () => home() }, 'Cancel')));
    client = KrillNet.joinRoom(code, name, { message: handle, fail: why => { client = null; home(why); } });
  }
  const tell = m => { if (host) host.receive(me, m); else if (client) client.send(m); };

  let lastLobby = null;
  function lobby(m) {
    lastLobby = m;
    const n = roster.length + m.bots, solo = !m.code, link = m.code && location.href.split('#')[0] + '#' + m.code;
    const enough = n >= 2;
    Scene.set('descent', 0);
    show('lobby', h('div.card', null,
      h('h2', null, solo ? 'Your match' : 'Room ' + m.code),
      m.code ? h('p', null, 'Friends can join with the code, or with this link. ', h('button.link', { type: 'button', async onclick() { try { await navigator.clipboard.writeText(link); toast('Link copied.'); } catch (e) { toast(link); } } }, 'Copy the link')) : null,
      h('ul.people', null, roster.map(p => h('li', null, nameTag(p)))),
      hosting ? h('div.row', null, h('span', { id: 'botlabel' }, 'Bots'), h('div.stepper', { role: 'group', 'aria-labelledby': 'botlabel' },
        h('button', { type: 'button', 'aria-label': 'Fewer bots', disabled: m.bots <= (solo ? 1 : 0), onclick: () => host.setBots(m.bots - 1) }, '−'), h('b', null, String(m.bots)),
        h('button', { type: 'button', 'aria-label': 'More bots', disabled: n >= KrillHost.MAX, onclick: () => host.setBots(m.bots + 1) }, '+'))) : null,
      hosting ? h('button.big', { type: 'button', disabled: !enough, onclick: () => { Snd.play('go'); host.start(); } }, enough ? 'Start the descent' : 'Waiting for someone to join') : h('p.hint', null, 'Waiting for the host to start.'),
      h('button.alt', { type: 'button', onclick: () => home() }, 'Leave'),
      h('p.hint', null, touch ? 'In the arena: left thumb swims, right thumb aims and attacks.' : `In the arena: ${['up', 'left', 'down', 'right'].map(Ctl.main).join(' ')} to swim, mouse to aim, ${Ctl.main('fire')} to attack, ${Ctl.main('dash')} to dash, ${Ctl.main('q')} and ${Ctl.main('e')} for abilities, ${Ctl.main('lock')} for shift lock.`)));
  }

  /* ---- the ten questions ---- */
  const gauge = (round, of) => h('div.gauge', { role: 'img', 'aria-label': `Round ${round} of ${of}` }, Array.from({ length: of }, (_, i) => h('i', { className: i + 1 === round ? 'now' : '', css: { '--c': i < tiers.length ? (tiers[i] >= 0 ? TIERS[tiers[i]].color : '#51666f') : 'transparent' } })), h('b', null, `Round ${round} of ${of}`));
  const clock = ms => { deadline = performance.now() + ms; total = ms; return h('div.clock', { id: 'clock' }, h('i')); };
  const crewUp = () => Scene.crew(roster.map(p => ({ ...p, kit: kits.get(p.id) })), me);

  function question(m) {
    if (m.round === 1) { tiers = []; kits = new Map(); crewUp(); }
    Scene.set('descent', (m.round - 1) / m.of * .92);
    const input = h('input', { id: 'answer', maxLength: 40, placeholder: 'Type one answer', autocomplete: 'off', autocorrect: 'off', spellcheck: false, enterKeyHint: 'send' });
    show('question', gauge(m.round, m.of), h('div.ask', null, h('p.cat', null, m.cat), h('h2', null, m.prompt), clock(m.ms),
      h('form', { id: 'answerform', onsubmit(e) { e.preventDefault(); const v = input.value.trim(); if (v) tell({ t: 'ans', text: v }); } }, h('label.sr', { htmlFor: 'answer' }, 'Your answer'), input, h('button.big', { type: 'submit' }, 'Lock in')),
      h('p.hint', { id: 'said', role: 'status' }, 'Rarer is better, but it has to be right. A wrong guess costs nothing but time.')),
      h('div.done', { id: 'done' }));
    done([]); input.focus({ preventScroll: true });
  }
  function done(ids) {
    const d = document.getElementById('done'); if (!d) return;
    d.replaceChildren(...roster.map(p => h('span', { className: ids.includes(p.id) ? 'in' : '', css: { '--c': p.color }, title: p.name }, p.name)));
  }
  function wrong(text) {
    const s = document.getElementById('said'), i = document.getElementById('answer'); if (!s || !i) return;
    s.textContent = `“${text}” isn’t on our list. Try another.`; s.className = 'hint bad'; i.select(); i.classList.remove('shake'); void i.offsetWidth; i.classList.add('shake'); Snd.play('wrong');
  }
  function right(m) {
    const f = document.getElementById('answerform'), s = document.getElementById('said'); if (!f) return;
    f.replaceWith(h('div.locked', { css: { '--c': TIERS[m.tier].color } }, h('b', null, m.name), h('span', null, `${TIERS[m.tier].name}: ${TIERS[m.tier].note}`)));
    s.className = 'hint'; s.textContent = 'Locked in. Waiting for the others.'; Snd.play('right');
  }

  function gearCard(it, kit, i) {
    const g = GEAR[it.id], out = kit && Gear.replaces(kit, it);
    return h('button.gear', { type: 'button', css: { '--c': TIERS[it.tier].color }, onclick() { tell({ t: 'pick', i }); } },
      pic(it.id, it.tier), h('b', null, g.name), h('small', null, `${TIERS[it.tier].name} ${Gear.SLOT_NAMES[g.slot].toLowerCase()}`), h('span', null, Gear.describe(it)), out ? h('em', null, `Replaces ${TIERS[out.tier].name} ${GEAR[out.id].name}`) : null, setLine(it, kit));
  }
  /* "Storm 2 of 3": how far this piece would take its family. */
  function setLine(it, kit) {
    const g = GEAR[it.id], set = Gear.SETS[g.set], next = JSON.parse(JSON.stringify(kit)), was = Gear.combos(kit)[g.set] || 0; Gear.equip(next, it); const n = Gear.combos(next)[g.set] || 0;
    const text = n > was && n === 2 ? set.two : n > was && n === 3 ? set.three : n >= 3 ? 'Combo complete' : n === 2 ? 'One more unlocks the big bonus' : 'Two of a family unlock a bonus';
    return h('span.set', { className: 'set' + (n > was && n > 1 && n < 4 ? ' unlock' : ''), css: { '--s': set.color } }, h('strong', null, set.name + ' ', h('i', { 'aria-label': `${Math.min(3, n)} of 3` }, '●'.repeat(Math.min(3, n)) + '○'.repeat(Math.max(0, 3 - n)))), text);
  }
  const comboTags = kit => Object.entries(Gear.combos(kit)).filter(([, n]) => n >= 2).map(([k, n]) => h('span.combo', { css: { '--s': Gear.SETS[k].color }, title: Gear.SETS[k].two + (n >= 3 ? '. ' + Gear.SETS[k].three : '') }, Gear.SETS[k].name + (n >= 3 ? ' ★' : '')));
  function myCombos(kit) {
    const all = Object.entries(Gear.combos(kit)).filter(([, n]) => n >= 2); if (!all.length) return null;
    return h('div.mine', null, all.map(([k, n]) => h('p', { css: { '--s': Gear.SETS[k].color } }, h('b', null, Gear.SETS[k].name), ' ' + Gear.SETS[k].two + (n >= 3 ? '. ' + Gear.SETS[k].three : '') + '.')));
  }
  function reveal(m) {
    const mine = m.results.find(r => r.id === me); tiers.push(mine && mine.ans ? mine.ans.tier : -1); kits.set(me, m.kit); crewUp();
    const last = m.round === m.of;
    show('reveal', gauge(m.round, m.of), h('div.cols', null,
      h('section.pickside', { id: 'pickside' }, m.offer
        ? [h('h2', null, 'Choose your gear'), clock(m.ms), h('div.offers', null, m.offer.map((it, i) => gearCard(it, m.kit, i))), h('div', { id: 'mine' }, myCombos(m.kit))]
        : [h('h2', null, 'No gear this round'), h('p', null, 'You didn’t land an answer. ' + (last ? 'You’ll have to fight with what you’ve got.' : 'The next question is a fresh chance.')), clock(m.ms)]),
      h('section.answers', null, h('h3', null, m.prompt), h('ol', null, m.results.map(r => h('li', null, nameTag(who(r.id)), h('b', null, r.ans ? r.ans.name : 'Nothing'), badge(r.ans ? r.ans.tier : -1)))),
        h('p.deep', null, h('strong', null, 'Rare ones nobody said: '), m.deep.map(e => e.name).join(', ')))));
    Snd.play('reveal');
  }
  function picked(m) {
    kits.set(me, m.kit); crewUp(); Snd.play('pick');
    document.querySelectorAll('.gear').forEach((b, i) => { b.disabled = true; b.classList.toggle('chosen', i === m.i); b.classList.toggle('faded', i !== m.i); });
    const t = document.querySelector('#pickside h2'); if (t) t.textContent = 'Equipped';
    const c = document.getElementById('mine'); if (c) c.replaceChildren(...[myCombos(m.kit)].filter(Boolean));
  }
  const kitIcons = kit => [kit.weapon, kit.shell, kit.fins, ...kit.abilities, ...kit.charms].filter(Boolean).map(it => h('span.chip', { css: { '--c': TIERS[it.tier].color }, title: `${TIERS[it.tier].name} ${GEAR[it.id].name}: ${Gear.describe(it)}` }, icon(it.id)));
  function armory(m) {
    m.kits.forEach(k => kits.set(k.id, k.kit)); crewUp(); Scene.set('descent', 1);
    show('armory', h('div.card.wide', null, h('p.cat', null, `Round ${m.fight} of ${m.of}`), h('h2', null, m.map.name), h('p', null, m.map.note + ' ' + (m.fight === 1 ? 'Win two rounds to take the match. Three lives a round, and the safe water shrinks.' : 'Same gear, new water.')), clock(m.ms),
      h('ul.kits', null, m.kits.map(k => { const w = k.kit.weapon; return h('li', null, h('span', null, nameTag(who(k.id)), k.wins ? h('span.crowns', { 'aria-label': `${k.wins} round won` }, '♛'.repeat(k.wins)) : null), h('span.wname', null, w ? GEAR[w.id].name : 'Bare Pincers'), h('span.chips', null, kitIcons(k.kit), comboTags(k.kit))); }))));
    Snd.play('go');
  }

  /* ---- arena ---- */
  const input = { x: 0, y: 0, aim: 0, f: false, d: false, q: false, e: false }, keys = new Set(), sticks = {}, lock = input.lock = { on: false, yaw: 0, pitch: .4 };
  let HUD = null, sendT = 0, count = 9, mouse = null, tank = null, wins = new Map();
  const tryKit = Gear.newKit(); Gear.equip(tryKit, { id: 'bubble', tier: 1 }); Gear.equip(tryKit, { id: 'shock', tier: 1 }); let tryTier = 1, sparring = false;
  function arena(m) {
    const kit = m.kits.find(k => k.id === me).kit; count = 9; keys.clear(); Object.assign(input, { x: 0, y: 0, f: false, d: false, q: false, e: false }); mouse = null;
    Scene.crew(roster, me); Scene.startArena(m, roster); show('arena'); tank = null; lock.on = false; if (lock.want) setLock(true); if (!m.practice && m.fight === 1) wins = new Map();
    fitHud(kit, m.practice);
  }
  function fitHud(kit, practising) {
    const lk = Scene.three && slot(Ctl.main('lock'), 'Shift lock', 'lock', -1, 'lock'); if (lk) lk.classList.add('ready', 'lockslot');
    function slot(key, name, ic, tier, act) { const cool = h('i.cool'), b = h('button.slot', { type: 'button', 'aria-label': name, css: { '--c': tier >= 0 ? TIERS[tier].color : '#cfe6ea' }, onpointerdown(e) { e.preventDefault(); e.stopPropagation(); if (act === 'lock') setLock(!lock.on); else if (act) input[act] = true; } }, icon(ic), cool, touch ? null : h('kbd', null, key), h('small', null, name)); b.cool = cool; return b; }
    const ab = kit.abilities, [dash, a0, a1] = [slot(Ctl.main('dash'), 'Dash', 'dash', -1, 'd'), ab[0] && slot(Ctl.main('q'), GEAR[ab[0].id].name, ab[0].id, ab[0].tier, 'q'), ab[1] && slot(Ctl.main('e'), GEAR[ab[1].id].name, ab[1].id, ab[1].tier, 'e')];
    HUD = { lk, hp: h('i'), hpt: h('b'), dash, a0, a1, max: [2.6 * (1 - Gear.stats(kit).dash), ...[0, 1].map(i => ab[i] ? GEAR[ab[i].id].cd * (1 - Gear.stats(kit).cdr) : 1)], board: practising ? h('div') : h('ul.board'), practising, feed: h('ul.feed', { 'aria-live': 'polite' }), mid: h('div.mid'), sticks: touch ? [h('div.stick.l', null, h('i')), h('div.stick.r', null, h('i'))] : [] };
    hud.replaceChildren(HUD.board, HUD.feed, HUD.mid, ...HUD.sticks, h('div.bar', null, h('div.hp', null, HUD.hp, HUD.hpt), h('div.slots', null, dash, a0, a1, lk))); showLock();
    if (practising) { hud.classList.add('tank'); hud.append(tank || (tank = tankPanel())); } else hud.classList.remove('tank');
  }
  /* The practice tank: try any gear at any rarity. */
  function tankPanel() {
    const box = h('div.tankbox'), slots = [['weapon', 'Weapon'], ['ability', 'Abilities (two)'], ['shell', 'Shell'], ['fins', 'Fins']]; let open = !touch;
    const on = id => { const p = Gear.pieces(tryKit); return p.some(x => x.id === id); };
    const change = () => { Gear.pieces(tryKit).forEach(p => { p.tier = tryTier; }); host.wear(tryKit); draw(); };
    const choose = (slot, id) => {
      const it = { id, tier: tryTier };
      if (slot === 'ability') { const a = tryKit.abilities, i = a.findIndex(x => x.id === id); if (i >= 0) a.splice(i, 1); else { if (a.length > 1) a.shift(); a.push(it); } }
      else tryKit[slot] = slot !== 'weapon' && on(id) ? null : it;
      change();
    };
    function draw() {
      const w = tryKit.weapon;
      box.replaceChildren(h('div.row', null, h('h2', null, 'Practice tank'), h('button.alt', { type: 'button', 'aria-expanded': String(open), onclick() { open = !open; draw(); } }, open ? 'Hide gear' : 'Change gear')),
        ...(open ? [h('label.rare', null, h('span', null, 'Rarity: ', h('b', { css: { color: TIERS[tryTier].color } }, TIERS[tryTier].name)), h('input', { type: 'range', min: 0, max: 5, value: tryTier, oninput(e) { tryTier = +e.target.value; e.target.previousSibling.lastChild.textContent = TIERS[tryTier].name; e.target.previousSibling.lastChild.style.color = TIERS[tryTier].color; }, onchange() { change(); } })),
          ...slots.map(([s, label]) => h('div.pickrow', { role: 'group', 'aria-label': label }, h('small', null, label), h('div', null, Object.keys(GEAR).filter(id => GEAR[id].slot === s).map(id => h('button', { type: 'button', className: on(id) ? 'on' : '', 'aria-pressed': String(on(id)), 'aria-label': GEAR[id].name, title: `${GEAR[id].name}: ${Gear.describe({ id, tier: tryTier })}`, css: { '--c': TIERS[tryTier].color }, onclick() { choose(s, id); this.blur(); } }, pic(id, tryTier)))))),
          h('p.hint', null, w ? `${GEAR[w.id].name}. ${Gear.describe(w)}.` : ''), myCombos(tryKit)] : []),
        h('div.row', null, h('button.alt', { type: 'button', onclick() { sparring = !sparring; host.spar(sparring); draw(); } }, sparring ? 'Stop sparring' : 'Make one fight back'), h('button.alt', { type: 'button', onclick: () => home() }, 'Leave')));
    }
    sparring = false; draw(); return box;
  }
  /* New gear while the tank is running. */
  function rekit(m) { Scene.dress(m.id, m.kit, m.speed); fitHud(m.kit, true); }
  function won(m) {
    if (!HUD) return; wins.set(m.id, m.wins); const w = who(m.id), mine = m.id === me;
    HUD.banner = [mine ? 'You win the round' : `${w.name} wins the round`, m.last ? 'That settles it' : m.wins > 1 ? '' : 'Next water coming up'];
    HUD.mid.classList.remove('small'); HUD.mid.classList.add('banner'); HUD.mid.replaceChildren(h('span', { css: { color: w.color } }, HUD.banner[0]), h('small', null, HUD.banner[1])); Snd.play(mine ? 'win' : 'reveal');
  }
  window.onKrillKill = (id, by, lives) => {
    if (!HUD) return; const v = who(id), k = by && who(by);
    const li = h('li', null, k ? [h('b', { css: { color: k.color } }, k.name), ' krilled '] : null, h('b', { css: { color: v.color } }, v.name), k ? null : ' was lost to the trench', lives ? null : ', and that’s the last of them');
    HUD.feed.append(li); while (HUD.feed.children.length > 4) HUD.feed.firstChild.remove(); setTimeout(() => li.remove(), 6000);
  };
  function snap(m) {
    if (screen !== 'arena' || !HUD) return; Scene.snap(m);
    const p = m.p.find(q => q[0] === me); if (!p) return;
    HUD.hp.style.width = Math.max(0, p[6] / p[7] * 100) + '%'; HUD.hpt.textContent = `${Math.max(0, p[6])} / ${p[7]}`;
    [[HUD.dash, p[11]], [HUD.a0, p[12]], [HUD.a1, p[13]]].forEach(([b, cd], i) => { if (b) { b.cool.style.height = Math.min(100, cd / HUD.max[i] * 100) + '%'; b.classList.toggle('ready', cd <= 0); } });
    const mid = m.c > 0 ? String(Math.ceil(m.c)) : m.T < .8 ? 'Fight!' : p[10] & 32 ? 'You’re out. Watching the rest.' : p[10] & 64 ? `Back in ${Math.ceil(p[14])}` : '';
    if (!HUD.banner && HUD.mid.textContent !== mid) { HUD.mid.textContent = mid; HUD.mid.classList.toggle('small', mid.length > 8); }
    const cn = Math.ceil(m.c); if (cn !== count) { count = cn; Snd.play(cn > 0 ? 'tick' : 'go'); }
    if (HUD.practising) return;
    const key = m.p.map(q => q[8] + ':' + q[9]).join();
    if (HUD.key !== key) { HUD.key = key; HUD.board.replaceChildren(...m.p.slice().sort((a, b) => b[8] - a[8] || b[9] - a[9]).map(q => h('li', { className: q[8] ? '' : 'gone' }, h('span', null, nameTag(who(q[0])), wins.get(q[0]) ? h('span.crowns', { 'aria-label': 'won a round' }, '♛') : null), h('span.lives', { 'aria-label': q[8] + ' lives' }, '●'.repeat(q[8]) + '○'.repeat(KrillSim.LIVES - q[8])), h('b', { title: 'Knockouts' }, String(q[9]))))); }
  }
  function end(m) {
    const mine = m.ranking.findIndex(r => r.id === me), win = who(m.ranking[0].id);
    {
      Scene.set('end', 1); HUD = null; Scene.crew(m.ranking.slice(0, 3).map(r => ({ ...who(r.id), kit: r.kit })), me);
      show('end', h('div.card.wide', null, h('h2', null, mine === 0 ? 'You krilled it' : `${win.name} wins the match`), mine > 0 ? h('p', null, `You came ${['', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][mine]}.`) : null,
        h('table', null, h('thead', null, h('tr', null, ['', 'Rounds won', 'Knockouts', 'Damage', 'Gear'].map(s => h('th', null, s)))), h('tbody', null, m.ranking.map((r, i) => h('tr', null, h('td', null, `${i + 1}. `, nameTag(who(r.id))), h('td', null, r.wins ? h('span.crowns', null, '♛'.repeat(r.wins)) : '0'), h('td', null, String(r.kills)), h('td', null, String(r.dealt)), h('td', null, h('span.chips', null, kitIcons(r.kit))))))),
        hosting ? h('button.big', { type: 'button', onclick: () => host.reset() }, 'Play again') : h('p.hint', null, 'Waiting for the host to start another.'), h('button.alt', { type: 'button', onclick: () => home() }, 'Leave')));
      Snd.play(mine === 0 ? 'win' : 'reveal');
    }
  }

  /* Everything the match tells this player arrives here. */
  function handle(m) {
    if (m.t === 'lobby') { me = m.you; roster = m.players; kits = new Map(); crewUp(); lobby(m); }
    else if (m.t === 'roster') { roster = m.players; if (screen === 'question') done([]); }
    else if (m.t === 'q') question(m);
    else if (m.t === 'no') wrong(m.text);
    else if (m.t === 'yes') right(m);
    else if (m.t === 'done') { if (screen === 'question') done(m.ids); }
    else if (m.t === 'reveal') reveal(m);
    else if (m.t === 'picked') picked(m);
    else if (m.t === 'armory') armory(m);
    else if (m.t === 'arena') arena(m);
    else if (m.t === 's') snap(m);
    else if (m.t === 'won') won(m);
    else if (m.t === 'kit') rekit(m);
    else if (m.t === 'end') end(m);
  }

  /* ---- shift lock: the camera goes behind the krill and the mouse turns it ---- */
  const grab = () => { try { const p = document.getElementById('sea').requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* the mouse still turns the krill until it reaches the edge of the screen */ } };
  const letGo = () => { if (document.pointerLockElement) document.exitPointerLock(); };
  function showLock() { document.body.classList.toggle('shiftlock', lock.on && screen === 'arena'); if (HUD && HUD.lk) { HUD.lk.classList.toggle('on', lock.on); HUD.lk.setAttribute('aria-pressed', String(lock.on)); } }
  function setLock(on) {
    if (!Scene.three) return toast('Shift lock needs the 3D view, which this browser can’t show.');
    if (on && !lock.on) { lock.yaw = input.aim; lock.pitch = .4; } lock.on = lock.want = on; if (on && !touch) grab(); else letGo(); showLock();
  }
  // Escape always hands the mouse back, so treat that as turning shift lock off.
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && screen === 'arena' && lock.on && !dialog) { lock.on = lock.want = false; showLock(); } });

  /* ---- the controls screen ---- */
  let dialog = null, waiting = null;
  function openControls() {
    if (dialog) return; const had = lock.on; keys.clear(); input.f = false; for (const k in sticks) delete sticks[k];
    dialog = h('dialog.controls', { 'aria-labelledby': 'ctitle', oncancel(e) { if (waiting) { e.preventDefault(); waiting = null; draw(); } }, onclose() { dialog.remove(); dialog = waiting = null; if (screen === 'arena') { if (had) grab(); if (HUD) fitHud(kits.get(me) || tryKit, HUD.practising); } else if (screen === 'lobby') lobby(lastLobby); } });
    const note = h('p.hint', { role: 'status' });
    const draw = focus => {
      dialog.replaceChildren(h('div.row', null, h('h2', { id: 'ctitle' }, 'Controls'), h('button.alt', { type: 'button', onclick: () => dialog.close() }, 'Done')),
        touch ? h('p', null, 'On a touchscreen, the left thumb swims and the right thumb aims and attacks. With shift lock on, the right thumb turns you. The keys below are for a keyboard and mouse.') : h('p', null, 'Click a key to change it, then press the new key or mouse button.'),
        h('div.binds', null, Object.keys(Ctl.ACTIONS).map(a => h('div', { role: 'group', 'aria-label': Ctl.ACTIONS[a] }, h('span', null, Ctl.ACTIONS[a]), [0, 1].map(i => { const w = waiting && waiting.a === a && waiting.i === i, code = Ctl.binds[a][i]; return h('button', { type: 'button', id: `bind-${a}-${i}`, className: w ? 'wait' : code ? '' : 'none', onclick() { waiting = { a, i }; note.textContent = 'Escape cancels. Backspace clears the slot.'; draw(this.id); } }, w ? 'Press a key…' : code ? Ctl.label(code) : i ? 'Add a key' : 'Not set'); })))),
        h('label.rare', null, h('span', null, 'Shift lock turning speed'), h('input', { type: 'range', min: .2, max: 3, step: .1, value: Ctl.turn, oninput(e) { Ctl.turn = +e.target.value; } })),
        note, h('button.alt', { type: 'button', onclick() { Ctl.reset(); waiting = null; note.textContent = 'Everything is back to how it started.'; draw(); } }, 'Reset to defaults'));
      const f = focus && document.getElementById(focus); if (f) f.focus();
    };
    const give = code => {
      const { a, i } = waiting; if (code === 'Backspace') { Ctl.set(a, i, ''); note.textContent = ''; } else if (Ctl.banned(code)) { note.textContent = 'The browser needs that key. Try another.'; return; }
      else { const from = Ctl.set(a, i, code); note.textContent = from ? `${Ctl.label(code)} was “${Ctl.ACTIONS[from]}”, so that ${Ctl.binds[from].some(Boolean) ? 'lost one of its keys' : 'now has no key'}.` : ''; }
      waiting = null; draw(`bind-${a}-${i}`);
    };
    dialog.addEventListener('keydown', e => { if (!waiting || e.code === 'Escape') return; e.preventDefault(); e.stopPropagation(); give(e.code); });
    // Taken on the way down so the click that chooses a mouse button doesn't press anything else.
    dialog.addEventListener('mousedown', e => { if (!waiting) return; e.preventDefault(); e.stopPropagation(); const w = waiting; give('Mouse' + e.button); if (!waiting && w) { const stop = v => { v.preventDefault(); v.stopPropagation(); }; dialog.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => dialog && dialog.removeEventListener('click', stop, true), 400); } }, true);
    dialog.addEventListener('contextmenu', e => e.preventDefault());
    draw(); document.body.append(dialog); dialog.showModal(); letGo();
  }

  /* ---- controls ---- */
  const typing = e => /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
  /* Keys and mouse buttons both end up here. */
  function press(code) { keys.add(code); const a = Ctl.actionOf(code); if (a === 'dash') input.d = true; if (a === 'q') input.q = true; if (a === 'e') input.e = true; if (a === 'lock') setLock(!lock.on); }
  addEventListener('keydown', e => {
    if (dialog) return;
    if (screen === 'reveal' && /^[1-5]$/.test(e.key)) { const b = document.querySelectorAll('.gear')[e.key - 1]; if (b && !b.disabled) b.click(); return; }
    if (screen !== 'arena' || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') { e.preventDefault(); openControls(); return; }
    if (Ctl.actionOf(e.code) || e.code === 'Tab') e.preventDefault();
    if (!e.repeat) press(e.code);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); input.f = false; });
  const inArena = e => screen === 'arena' && !(e.target.closest && e.target.closest('button, .tankbox'));
  let byTouch = false; addEventListener('pointerdown', e => { byTouch = e.pointerType !== 'mouse'; }, true);
  addEventListener('mousedown', e => {
    if (byTouch || dialog || !inArena(e)) return;
    if (!lock.on) mouse = { x: e.clientX, y: e.clientY }; else if (!document.pointerLockElement) grab();
    if (e.button) e.preventDefault(); press('Mouse' + e.button);
  });
  addEventListener('mouseup', e => { keys.delete('Mouse' + e.button); if (screen === 'arena' && e.button > 2) e.preventDefault(); });
  addEventListener('pointerdown', e => {
    if (dialog || !inArena(e)) return;
    if (e.pointerType === 'mouse') return;
    const side = e.clientX < innerWidth / 2 ? 'l' : 'r'; if (!sticks[side]) sticks[side] = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 };
  });
  addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { if (dialog) return; if (lock.on && screen === 'arena') { lock.yaw += e.movementX * .0026 * Ctl.turn; lock.pitch = Math.max(.12, Math.min(1.05, lock.pitch + e.movementY * .002 * Ctl.turn)); } else mouse = { x: e.clientX, y: e.clientY }; return; }
    for (const k of ['l', 'r']) if (sticks[k] && sticks[k].id === e.pointerId) { const s = sticks[k], dx = e.clientX - s.x0, dy = e.clientY - s.y0, d = Math.hypot(dx, dy) || 1, m = Math.min(1, d / 52); s.dx = dx / d * m; s.dy = dy / d * m; }
  });
  const up = e => { if (e.pointerType === 'mouse') return; for (const k of ['l', 'r']) if (sticks[k] && sticks[k].id === e.pointerId) delete sticks[k]; };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('contextmenu', e => { if (screen === 'arena') e.preventDefault(); });

  function readInput(dt) {
    const k = a => (Ctl.binds[a].some(x => x && keys.has(x)) ? 1 : 0);
    let x = k('right') - k('left'), y = k('down') - k('up'); const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    if (sticks.l) { x = sticks.l.dx; y = sticks.l.dy; }
    input.f = !!k('fire');
    if (lock.on) { // forward is wherever we face
      const r = sticks.r, on = r && Math.hypot(r.dx, r.dy) > .25; if (on) { lock.yaw += r.dx * 2.6 * Ctl.turn * dt; input.f = true; }
      input.aim = lock.yaw; const f = Math.cos(lock.yaw), s = Math.sin(lock.yaw); [x, y] = [-y * f - x * s, -y * s + x * f];
    }
    input.x = x; input.y = y;
    if (lock.on) { /* aimed above */ } else if (mouse) input.aim = Scene.aimAt(mouse.x, mouse.y);
    if (touch && !mouse && !lock.on) { const r = sticks.r, on = r && Math.hypot(r.dx, r.dy) > .25; if (on) input.aim = Math.atan2(r.dy, r.dx); else if (sticks.l && m === 0 && Math.hypot(x, y) > .2) input.aim = Math.atan2(y, x); input.f = input.f || !!on; }
    if (HUD) HUD.sticks.forEach((el, i) => { const s = sticks[i ? 'r' : 'l']; el.classList.toggle('on', !!s); if (s) { el.style.left = s.x0 + 'px'; el.style.top = s.y0 + 'px'; el.firstChild.style.transform = `translate(${s.dx * 40}px,${s.dy * 40}px)`; } else el.style.left = el.style.top = ''; });
    sendT -= dt;
    if (sendT <= 0 || input.d || input.q || input.e) { sendT = 1 / 30; tell({ t: 'in', x, y, a: input.aim, f: input.f, d: input.d, q: input.q, e: input.e }); input.d = input.q = input.e = false; }
  }

  let last = performance.now(), beep = 0;
  function frame(now) {
    const dt = Math.min(.1, (now - last) / 1000); last = now;
    if (screen === 'arena') readInput(dt);
    Scene.frame(dt, input);
    const c = document.getElementById('clock');
    if (c) { const left = Math.max(0, deadline - now); c.firstChild.style.width = left / total * 100 + '%'; c.classList.toggle('low', left < 6000); const s = Math.ceil(left / 1000); c.dataset.s = s; if (screen === 'question' && s <= 5 && s > 0 && s !== beep && document.getElementById('answerform')) { beep = s; Snd.play('tick'); } }
    requestAnimationFrame(frame);
  }

  keysBtn.append(icon('keys')); keysBtn.addEventListener('click', () => { keysBtn.blur(); openControls(); });
  const drawMute = () => { muteBtn.replaceChildren(icon(Snd.muted ? 'mute' : 'sound')); muteBtn.setAttribute('aria-label', Snd.muted ? 'Turn sound on' : 'Turn sound off'); };
  muteBtn.addEventListener('click', () => { Snd.toggle(); drawMute(); muteBtn.blur(); }); drawMute();
  addEventListener('beforeunload', () => { if (client) client.close(); if (room) room.close(); });
  addEventListener('hashchange', () => { if (screen === 'home') home(); });
  home(); requestAnimationFrame(frame);
})();
