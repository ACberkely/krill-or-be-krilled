/* Screens, controls, and the link between this player and the match. */
(function () {
  const Gear = KrillGear, Scene = KrillScene, Snd = KrillSound, { icon } = KrillArt, { TIERS, GEAR } = Gear;
  const ui = document.getElementById('ui'), hud = document.getElementById('hud'), toastEl = document.getElementById('toast'), muteBtn = document.getElementById('mute');
  const PREVIEW = !!window.KRILL_PREVIEW; // a copy hosted where players can't connect to each other
  const touch = matchMedia('(pointer: coarse)').matches;

  let host = null, room = null, client = null, timer = null; // hosting: host + room; joined: client
  let me = 0, roster = [], kits = new Map(), hosting = false, screen = 'home', deadline = 0, total = 1, tiers = [], lobbyMsg = null;
  const store = { get(k) { try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

  /* h('div.cls', {props}, ...children). Text always goes in as text, never as markup. */
  function h(tag, props, ...kids) {
    const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div'); if (cls.length) el.className = cls.join(' ');
    for (const k in props || {}) { const v = props[k]; if (v == null || v === false) continue; if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else if (k === 'css') for (const p in v) el.style.setProperty(p, v[p]); else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v); }
    el.append(...kids.flat().filter(x => x != null && x !== false)); return el;
  }
  const show = (name, ...kids) => { screen = name; ui.className = name; ui.replaceChildren(...kids); ui.scrollTop = 0; hud.hidden = name !== 'arena'; document.body.classList.toggle('fighting', name === 'arena'); };
  let toastT; const toast = s => { toastEl.textContent = s; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 4500); };
  const who = id => roster.find(p => p.id === id) || { name: '?', color: '#fff', id };
  const badge = t => h('span.tier', { css: { '--c': t >= 0 ? TIERS[t].color : '#7f97a0' } }, t >= 0 ? TIERS[t].name : 'No answer');
  const nameTag = p => h('span.who', { css: { '--c': p.color } }, h('i.dot'), p.name, p.id === me ? h('small', null, ' (you)') : null);

  /* ---- home and rooms ---- */
  function home(err) {
    leave(); Scene.set('home', 0);
    const nameI = h('input', { id: 'name', maxLength: 14, value: store.get('krill-name'), placeholder: 'Your name', autocomplete: 'off', spellcheck: false });
    const codeI = h('input', { id: 'code', maxLength: 4, placeholder: 'Code', autocomplete: 'off', autocapitalize: 'characters', spellcheck: false, oninput() { codeI.value = codeI.value.toUpperCase().replace(/[^A-Z]/g, ''); } });
    const m = /^#([A-Za-z]{4})$/.exec(location.hash); if (m) codeI.value = m[1].toUpperCase();
    const name = () => { const n = KrillHost.cleanName(nameI.value); store.set('krill-name', nameI.value.trim()); return n; };
    show('home', h('section.hero', null,
      h('h1', null, 'Krill or Be Krilled'),
      h('p.lead', null, 'Everyone gets the same question. The rarer your answer, the better the gear you choose from. After ten rounds, you fight with whatever you picked.'),
      h('div.card', null,
        h('label', { htmlFor: 'name' }, 'Name'), nameI,
        h('button.big', { type: 'button', onclick: () => openHost(name(), false) }, 'Play against bots'),
        PREVIEW ? h('p.hint', null, 'Rooms for friends only work on the game’s own website, not in this preview.') : [
          h('button.alt', { type: 'button', onclick: () => openHost(name(), true) }, 'Host a room for friends'),
          h('form.join', { onsubmit(e) { e.preventDefault(); if (codeI.value.length !== 4) return toast('Room codes are four letters.'); joinRoom(codeI.value, name()); } }, h('label.sr', { htmlFor: 'code' }, 'Room code'), codeI, h('button.alt', { type: 'submit' }, 'Join a room'))]),
      err ? h('p.error', { role: 'alert' }, err) : null,
      h('p.credit', null, 'A fan-made game inspired by ', h('a', { href: 'https://krillion.io', target: '_blank', rel: 'noopener' }, 'Krillion'), '. Not affiliated with it.')));
    Scene.crew([], 0);
  }
  function leave() {
    if (client) client.close(); if (room) room.close(); if (timer) timer.stop();
    client = room = host = timer = null; hosting = false; roster = []; kits = new Map(); tiers = []; lobbyMsg = null;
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
  function joinRoom(code, name) {
    if (!KrillNet.available()) return toast('This browser can’t connect to other players.');
    leave(); show('wait', h('div.card', null, h('h2', null, 'Finding room ' + code + '…'), h('button.alt', { type: 'button', onclick: () => home() }, 'Cancel')));
    client = KrillNet.joinRoom(code, name, { message: handle, fail: why => { client = null; home(why); } });
  }
  const tell = m => { if (host) host.receive(me, m); else if (client) client.send(m); };

  function lobby(m) {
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
      h('p.hint', null, touch ? 'In the arena: left thumb swims, right thumb aims and attacks.' : 'In the arena: WASD to swim, mouse to aim and attack, Space to dash, Q and E for abilities.')));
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
      icon(it.id), h('b', null, g.name), h('small', null, `${TIERS[it.tier].name} ${Gear.SLOT_NAMES[g.slot].toLowerCase()}`), h('span', null, Gear.describe(it)), out ? h('em', null, `Replaces ${TIERS[out.tier].name} ${GEAR[out.id].name}`) : null);
  }
  function reveal(m) {
    const mine = m.results.find(r => r.id === me); tiers.push(mine && mine.ans ? mine.ans.tier : -1); kits.set(me, m.kit); crewUp();
    const last = m.round === m.of;
    show('reveal', gauge(m.round, m.of), h('div.cols', null,
      h('section.pickside', { id: 'pickside' }, m.offer
        ? [h('h2', null, 'Choose your gear'), clock(m.ms), h('div.offers', null, m.offer.map((it, i) => gearCard(it, m.kit, i)))]
        : [h('h2', null, 'No gear this round'), h('p', null, 'You didn’t land an answer. ' + (last ? 'You’ll have to fight with what you’ve got.' : 'The next question is a fresh chance.')), clock(m.ms)]),
      h('section.answers', null, h('h3', null, m.prompt), h('ol', null, m.results.map(r => h('li', null, nameTag(who(r.id)), h('b', null, r.ans ? r.ans.name : 'Nothing'), badge(r.ans ? r.ans.tier : -1)))),
        h('p.deep', null, h('strong', null, 'Rare ones nobody said: '), m.deep.map(e => e.name).join(', ')))));
    Snd.play('reveal');
  }
  function picked(m) {
    kits.set(me, m.kit); crewUp(); Snd.play('pick');
    document.querySelectorAll('.gear').forEach((b, i) => { b.disabled = true; b.classList.toggle('chosen', i === m.i); b.classList.toggle('faded', i !== m.i); });
    const t = document.querySelector('#pickside h2'); if (t) t.textContent = 'Equipped';
  }
  const kitIcons = kit => [kit.weapon, kit.shell, kit.fins, ...kit.abilities, ...kit.charms].filter(Boolean).map(it => h('span.chip', { css: { '--c': TIERS[it.tier].color }, title: `${TIERS[it.tier].name} ${GEAR[it.id].name}: ${Gear.describe(it)}` }, icon(it.id)));
  function armory(m) {
    m.kits.forEach(k => kits.set(k.id, k.kit)); crewUp(); Scene.set('descent', 1);
    show('armory', h('div.card.wide', null, h('h2', null, 'Into the trench'), h('p', null, 'Three lives each. Last krill swimming wins. The safe water shrinks, so keep moving in.'), clock(m.ms),
      h('ul.kits', null, m.kits.map(k => { const w = k.kit.weapon; return h('li', null, nameTag(who(k.id)), h('span.wname', null, w ? GEAR[w.id].name : 'Bare Pincers'), h('span.chips', null, kitIcons(k.kit))); }))));
    Snd.play('go');
  }

  /* ---- arena ---- */
  const input = { x: 0, y: 0, aim: 0, f: false, d: false, q: false, e: false }, keys = new Set(), sticks = {};
  let HUD = null, sendT = 0, count = 9, mouse = null;
  function arena(m) {
    const kit = m.kits.find(k => k.id === me).kit; count = 9; keys.clear(); Object.assign(input, { x: 0, y: 0, f: false, d: false, q: false, e: false }); mouse = null;
    Scene.crew(roster, me); Scene.startArena(m, roster); show('arena');
    const slot = (key, name, ic, tier, act) => { const cool = h('i.cool'), b = h('button.slot', { type: 'button', 'aria-label': name, css: { '--c': tier >= 0 ? TIERS[tier].color : '#cfe6ea' }, onpointerdown(e) { e.preventDefault(); e.stopPropagation(); if (act) input[act] = true; } }, icon(ic), cool, touch ? null : h('kbd', null, key), h('small', null, name)); b.cool = cool; return b; };
    const ab = kit.abilities, [dash, a0, a1] = [slot('Space', 'Dash', 'dash', -1, 'd'), ab[0] && slot('Q', GEAR[ab[0].id].name, ab[0].id, ab[0].tier, 'q'), ab[1] && slot('E', GEAR[ab[1].id].name, ab[1].id, ab[1].tier, 'e')];
    HUD = { hp: h('i'), hpt: h('b'), dash, a0, a1, max: [2.6 * (1 - Gear.stats(kit).dash), ...[0, 1].map(i => ab[i] ? GEAR[ab[i].id].cd * (1 - Gear.stats(kit).cdr) : 1)], board: h('ul.board'), feed: h('ul.feed', { 'aria-live': 'polite' }), mid: h('div.mid'), sticks: touch ? [h('div.stick.l', null, h('i')), h('div.stick.r', null, h('i'))] : [] };
    hud.replaceChildren(HUD.board, HUD.feed, HUD.mid, ...HUD.sticks, h('div.bar', null, h('div.hp', null, HUD.hp, HUD.hpt), h('div.slots', null, dash, a0, a1)));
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
    if (HUD.mid.textContent !== mid) { HUD.mid.textContent = mid; HUD.mid.classList.toggle('small', mid.length > 8); }
    const cn = Math.ceil(m.c); if (cn !== count) { count = cn; Snd.play(cn > 0 ? 'tick' : 'go'); }
    const key = m.p.map(q => q[8] + ':' + q[9]).join();
    if (HUD.key !== key) { HUD.key = key; HUD.board.replaceChildren(...m.p.slice().sort((a, b) => b[8] - a[8] || b[9] - a[9]).map(q => h('li', { className: q[8] ? '' : 'gone' }, nameTag(who(q[0])), h('span.lives', { 'aria-label': q[8] + ' lives' }, '●'.repeat(q[8]) + '○'.repeat(KrillSim.LIVES - q[8])), h('b', { title: 'Knockouts' }, String(q[9]))))); }
  }
  function end(m) {
    const mine = m.ranking.findIndex(r => r.id === me), win = who(m.ranking[0].id);
    setTimeout(() => {
      if (screen !== 'arena') return;
      Scene.set('descent', 1); HUD = null; Scene.crew(m.ranking.slice(0, 1).map(r => ({ ...who(r.id), kit: r.kit })), me);
      show('end', h('div.card.wide', null, h('h2', null, mine === 0 ? 'You are the last krill swimming' : `${win.name} wins`), mine > 0 ? h('p', null, `You came ${['', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'][mine]}.`) : null,
        h('table', null, h('thead', null, h('tr', null, ['', 'Knockouts', 'Damage', 'Gear'].map(s => h('th', null, s)))), h('tbody', null, m.ranking.map((r, i) => h('tr', null, h('td', null, `${i + 1}. `, nameTag(who(r.id))), h('td', null, String(r.kills)), h('td', null, String(r.dealt)), h('td', null, h('span.chips', null, kitIcons(r.kit))))))),
        hosting ? h('button.big', { type: 'button', onclick: () => host.reset() }, 'Play again') : h('p.hint', null, 'Waiting for the host to start another.'), h('button.alt', { type: 'button', onclick: () => home() }, 'Leave')));
      Snd.play(mine === 0 ? 'win' : 'reveal');
      if (lobbyMsg) { const l = lobbyMsg; lobbyMsg = null; handle(l); }
    }, 1600);
  }

  /* Everything the match tells this player arrives here. */
  function handle(m) {
    if (m.t === 'lobby') { if (screen === 'arena') { lobbyMsg = m; return; } me = m.you; roster = m.players; kits = new Map(); crewUp(); lobby(m); }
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
    else if (m.t === 'end') end(m);
  }

  /* ---- controls ---- */
  const typing = e => /^(INPUT|TEXTAREA)$/.test(e.target.tagName);
  addEventListener('keydown', e => {
    if (screen === 'reveal' && /^[1-5]$/.test(e.key)) { const b = document.querySelectorAll('.gear')[e.key - 1]; if (b && !b.disabled) b.click(); return; }
    if (screen !== 'arena' || typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    keys.add(e.code); if (/^(Space|Arrow|Tab)/.test(e.code)) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Space' || e.code === 'ShiftLeft') input.d = true; if (e.code === 'KeyQ') input.q = true; if (e.code === 'KeyE') input.e = true;
  });
  addEventListener('keyup', e => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); input.f = false; });
  const inArena = e => screen === 'arena' && !(e.target.closest && e.target.closest('button'));
  addEventListener('pointerdown', e => {
    if (!inArena(e)) return;
    if (e.pointerType === 'mouse') { mouse = { x: e.clientX, y: e.clientY }; if (e.button === 0) input.f = true; if (e.button === 2) input.d = true; return; }
    const side = e.clientX < innerWidth / 2 ? 'l' : 'r'; if (!sticks[side]) sticks[side] = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 };
  });
  addEventListener('pointermove', e => {
    if (e.pointerType === 'mouse') { mouse = { x: e.clientX, y: e.clientY }; return; }
    for (const k of ['l', 'r']) if (sticks[k] && sticks[k].id === e.pointerId) { const s = sticks[k], dx = e.clientX - s.x0, dy = e.clientY - s.y0, d = Math.hypot(dx, dy) || 1, m = Math.min(1, d / 52); s.dx = dx / d * m; s.dy = dy / d * m; }
  });
  const up = e => { if (e.pointerType === 'mouse') { if (e.button === 0) input.f = false; return; } for (const k of ['l', 'r']) if (sticks[k] && sticks[k].id === e.pointerId) delete sticks[k]; };
  addEventListener('pointerup', up); addEventListener('pointercancel', up);
  addEventListener('contextmenu', e => { if (screen === 'arena') e.preventDefault(); });

  function readInput(dt) {
    const k = (...c) => c.some(x => keys.has(x)) ? 1 : 0;
    let x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft'), y = k('KeyS', 'ArrowDown') - k('KeyW', 'ArrowUp'); const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    if (sticks.l) { x = sticks.l.dx; y = sticks.l.dy; }
    input.x = x; input.y = y;
    if (mouse) { const s = Scene.selfOnScreen(); input.aim = Math.atan2(mouse.y - s.y, mouse.x - s.x); }
    if (touch && !mouse) { const r = sticks.r, on = r && Math.hypot(r.dx, r.dy) > .25; if (on) input.aim = Math.atan2(r.dy, r.dx); else if (sticks.l && m === 0 && Math.hypot(x, y) > .2) input.aim = Math.atan2(y, x); input.f = !!on; }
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

  const drawMute = () => { muteBtn.replaceChildren(icon(Snd.muted ? 'mute' : 'sound')); muteBtn.setAttribute('aria-label', Snd.muted ? 'Turn sound on' : 'Turn sound off'); };
  muteBtn.addEventListener('click', () => { Snd.toggle(); drawMute(); muteBtn.blur(); }); drawMute();
  addEventListener('beforeunload', () => { if (client) client.close(); if (room) room.close(); });
  addEventListener('hashchange', () => { if (screen === 'home') home(); });
  home(); requestAnimationFrame(frame);
})();
