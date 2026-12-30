/* Runs one match: lobby, questions with gear picks, armory, arena, results.
 * It is driven by tick(ms) and talks to every player through send(id, msg), including the
 * person hosting, so the browser and the tests use exactly the same rules. */
(function (root) {
  const node = typeof module !== 'undefined';
  const need = (f, g) => (node ? require(f) : root[g]);
  const Gear = need('./gear.js', 'KrillGear'), Bots = need('./bots.js', 'KrillBots');
  const A = need('./answers.js', 'KrillAnswers'), S = need('./sim.js', 'KrillSim'), Maps = need('./maps.js', 'KrillMaps'), QS = need('./bank.js', 'KRILL_QUESTIONS');
  const ROUNDS = 5, LENGTHS = [3, 5, 7, 10], MAX = 8, ANSWER_MS = 25000, PICK_MS = 18000, SHOW_MS = 6000, ARMORY_MS = 10000, WIN_MS = 3200, FIGHTS = 3, TO_WIN = 2;
  const COLORS = ['#ff6b4a', '#4fd1ff', '#d8ff5e', '#ff8fd0', '#a98bff', '#ffc23d', '#3fe0a0', '#f3f0e6'];
  const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 14) || 'Krill';

  class Host {
    constructor({ send, code = null, rnd = Math.random, fast = 1 }) {
      Object.assign(this, { sendRaw: send, code, rnd, fast });
      this.players = []; this.bots = 3; this.phase = 'lobby'; this.nextId = 1; this.used = []; this.left = 0; this.rounds = ROUNDS;
    }
    send(p, m) { if (!p.bot) this.sendRaw(p.id, m); }
    all(m) { this.players.forEach(p => this.send(p, m)); }
    get humans() { return this.players.filter(p => !p.bot); }

    join(name) { // returns the player, or a reason it can't
      if (this.phase !== 'lobby') return { err: 'That match has already started. Ask for the next one.' };
      if (this.humans.length >= MAX) return { err: 'That room is full.' };
      const p = this.make(cleanName(name), false);
      const taken = new Set(this.players.map(o => o.name)); const base = p.name;
      for (let n = 2; taken.has(p.name); n++) p.name = base.slice(0, 12) + ' ' + n;
      this.players.push(p); this.lobby();
      return p;
    }
    make(name, bot) {
      const used = new Set(this.players.map(p => p.color));
      return { id: this.nextId++, name, bot, color: COLORS.find(c => !used.has(c)) || COLORS[0], kit: Gear.newKit(), mem: {}, tiers: [] };
    }
    leave(id) {
      const p = this.players.find(o => o.id === id);
      if (!p || p.bot) return;
      if (this.phase === 'lobby' || this.phase === 'end') { this.players = this.players.filter(o => o !== p); this.lobbyIfOpen(); return; }
      p.bot = true; p.name = p.name.slice(0, 8) + ' (bot)'; // a bot finishes their match
      p.botAt = this.left - 1500; this.roster();
      if (this.phase === 'pick' && p.offer && !p.picked) this.botPick(p);
      this.maybeAdvance();
    }
    publicPlayers() { return this.players.map(p => ({ id: p.id, name: p.name, color: p.color, bot: p.bot })); }
    roster() { this.all({ t: 'roster', players: this.publicPlayers() }); }
    lobbyIfOpen() { if (this.phase === 'lobby') this.lobby(); else this.roster(); }
    lobby() { this.players.forEach(p => this.send(p, { t: 'lobby', you: p.id, code: this.code, bots: this.bots, rounds: this.rounds, players: this.publicPlayers() })); }
    setBots(n) { this.bots = Math.max(0, Math.min(MAX - 1, n | 0)); if (this.phase === 'lobby') this.lobby(); }

    setRounds(n) { if (LENGTHS.includes(n)) this.rounds = n; if (this.phase === 'lobby') this.lobby(); }
    /* Shorter quizzes give more pieces of gear a question, so everyone still ends up with a full kit. */
    get picks() { return this.rounds > 5 ? 1 : this.rounds < 5 ? 3 : 2; }

    start() {
      if (this.phase !== 'lobby' || this.humans.length + this.bots < 2) return false;
      const names = Bots.NAMES.slice().sort(() => this.rnd() - .5);
      for (let k = 0; k < this.bots && this.players.length < MAX; k++) this.players.push(this.make(names[k], true));
      this.players.forEach(p => { p.kit = Gear.newKit(); p.tiers = []; p.mem = {}; });
      this.players.forEach(p => { p.wins = p.kills = p.dealt = p.lastSeat = 0; });
      this.fight = 0; this.maps = Maps.MAPS.map((m, i) => i); // three different arenas a match
      for (let i = this.maps.length - 1; i > 0; i--) { const j = Math.floor(this.rnd() * (i + 1)); [this.maps[i], this.maps[j]] = [this.maps[j], this.maps[i]]; }
      this.round = 0; this.roster(); this.question();
      return true;
    }
    reset() {
      this.players = this.humans; this.players.forEach(p => { p.kit = Gear.newKit(); });
      this.phase = 'lobby'; this.sim = null; this.lobby();
    }
    enter(phase, ms) { this.phase = phase; this.left = ms / this.fast; }

    question() {
      this.round++;
      // No repeats until the whole bank has been used.
      if (this.used.length > QS.length - 1) this.used = this.used.slice(-this.rounds);
      let pool = QS.map((_, i) => i).filter(i => !this.used.includes(i));
      const last = this.q && this.q.cat, varied = pool.filter(i => QS[i].cat !== last);
      if (varied.length) pool = varied;
      const i = pool[Math.floor(this.rnd() * pool.length)];
      this.used.push(i); this.q = QS[i];
      this.enter('question', ANSWER_MS);
      this.players.forEach(p => {
        p.ans = p.maybe = null; p.pass = false; p.picked = false; p.offer = null;
        if (p.bot) p.botAt = this.left * (.2 + this.rnd() * .6);
      });
      this.all({ t: 'q', round: this.round, of: this.rounds, prompt: this.q.prompt, cat: this.q.cat, set: Gear.THEME[this.q.cat], ms: this.left });
    }
    answer(p, text) {
      if (this.phase !== 'question' || p.ans) return;
      const typed = String(text == null ? '' : text).slice(0, 60), { entry: e, fixed } = A.check(this.q, typed);
      p.maybe = null;
      if (!e) return this.send(p, { t: 'no', text: typed });
      if (fixed) { p.maybe = e; return this.send(p, { t: 'maybe', text: typed, name: e.name }); } // ask before changing what they typed
      p.ans = { name: e.name, tier: e.tier };
      this.send(p, { t: 'yes', name: e.name, tier: e.tier });
      this.progress(); this.maybeAdvance();
    }
    /* "I don't know": stop waiting for this player. */
    skip(p) { if (this.phase === 'question' && !p.ans && !p.pass) { p.pass = true; this.progress(); this.maybeAdvance(); } }
    progress() { this.all({ t: 'done', ids: this.players.filter(p => (this.phase === 'question' ? p.ans || p.pass : p.picked || !p.offer)).map(p => p.id) }); }

    reveal() {
      this.players.forEach(p => { if (!p.ans && p.maybe) p.ans = { name: p.maybe.name, tier: p.maybe.tier }; });
      this.players.forEach(p => { p.tiers.push(p.ans ? p.ans.tier : -1); p.offer = p.ans ? Gear.offer(p.kit, p.ans.tier, this.rnd, this.q.cat, this.picks - 1) : null; p.left = p.offer ? Math.min(this.picks, p.offer.length) : 0; });
      this.enter('pick', this.humans.some(p => p.offer) ? PICK_MS : SHOW_MS);
      const said = new Set(this.players.filter(p => p.ans).map(p => p.ans.name));
      const deep = [];
      for (const t of [5, 5, 4, 4, 3]) {
        const list = A.index(this.q).byTier[t].filter(e => !said.has(e.name) && !deep.includes(e));
        if (list.length) deep.push(list[Math.floor(this.rnd() * list.length)]);
      }
      const results = this.players.map(p => ({ id: p.id, ans: p.ans })).sort((a, b) => (b.ans ? b.ans.tier : -1) - (a.ans ? a.ans.tier : -1));
      this.players.forEach(p => {
        if (p.bot) p.botAt = this.left - (1500 + this.rnd() * 3500) / this.fast;
        this.send(p, { t: 'reveal', round: this.round, of: this.rounds, picks: p.left, cat: this.q.cat, set: Gear.THEME[this.q.cat], prompt: this.q.prompt, results, deep, offer: p.offer, kit: p.kit, ms: this.left });
      });
      this.shownFor = 0;
    }
    pick(p, i) {
      if (this.phase !== 'pick' || p.picked || !p.offer || !Number.isInteger(i) || !p.offer[i]) return;
      Gear.equip(p.kit, p.offer[i]); p.offer[i] = null; p.left--; p.picked = p.left <= 0;
      this.send(p, { t: 'picked', i, kit: p.kit, left: p.left });
      if (!p.picked) { if (p.bot) this.botPick(p); return; }
      this.progress(); this.maybeAdvance();
    }
    botAnswer(p) { const a = Bots.answer(this.q, this.rnd); if (a) this.answer(p, a); if (!p.ans) this.skip(p); }
    botPick(p) { const open = p.offer.map((o, i) => i).filter(i => p.offer[i]); this.pick(p, open[Bots.pick(p.kit, open.map(i => p.offer[i]), this.rnd)]); }
    maybeAdvance() {
      const wait = 900 / this.fast;
      // Nobody waits for a bot: once every person is done, the bots finish at once.
      if (!this.hurry && this.humans.length) {
        this.hurry = true;
        if (this.phase === 'question' && this.humans.every(p => p.ans || p.pass)) this.players.forEach(p => { if (p.bot && !p.ans && !p.pass) this.botAnswer(p); });
        if (this.phase === 'pick' && this.humans.some(p => p.offer) && this.humans.every(p => p.picked || !p.offer)) this.players.forEach(p => { if (p.bot && p.offer && !p.picked) this.botPick(p); });
        this.hurry = false;
      }
      if (this.phase === 'question' && this.players.every(p => p.ans || p.pass)) this.left = Math.min(this.left, wait);
      if (this.phase === 'pick' && this.humans.some(p => p.offer) && this.players.every(p => p.picked || !p.offer)) {
        // Always leave long enough to read what everyone said.
        this.left = Math.min(this.left, Math.max(wait, 2500 / this.fast - this.shownFor));
      }
    }

    tick(ms) {
      if (this.phase === 'lobby' || this.phase === 'end') return;
      if (this.phase === 'arena') return this.tickArena(ms);
      this.left -= ms; this.shownFor = (this.shownFor || 0) + ms;
      for (const p of this.players) {
        if (!p.bot || this.left > p.botAt) continue;
        if (this.phase === 'question' && !p.ans && !p.pass) this.botAnswer(p);
        else if (this.phase === 'pick' && p.offer && !p.picked) this.botPick(p);
      }
      if (this.left > 0) return;
      if (this.phase === 'question') this.reveal();
      else if (this.phase === 'pick') {
        this.players.forEach(p => { while (p.offer && !p.picked) this.botPick(p); });
        if (this.round < this.rounds) this.question(); else this.armory();
      } else if (this.phase === 'armory') this.arena();
      else if (this.phase === 'won') { if (this.players.some(p => p.wins >= TO_WIN) || this.fight >= FIGHTS) this.finish(); else this.armory(); }
    }
    /* Best of three. Two round wins take the match; if three krill win one each, knockouts then damage decide. */
    standings() { return this.players.slice().sort((a, b) => b.wins - a.wins || b.kills - a.kills || b.dealt - a.dealt); }
    armory() {
      this.enter('armory', ARMORY_MS * this.fast); this.fight++;
      const map = Maps.MAPS[this.maps[this.fight - 1]];
      this.all({ t: 'armory', ms: this.left, fight: this.fight, of: FIGHTS, map: { id: map.id, name: map.name, note: map.note },
        kits: this.standings().map(p => ({ id: p.id, kit: p.kit, wins: p.wins, kills: p.kills })) });
    }
    arena() {
      const map = this.maps[this.fight - 1], seats = this.players.slice().sort(() => this.rnd() - .5);
      this.phase = 'arena'; this.players.forEach(p => { p.mem = {}; }); this.sim = new S.Sim(seats, this.rnd, Maps.MAPS[map]); this.sendArena(Maps.MAPS[map]);
    }
    sendArena(map) {
      this.acc = 0; this.snapN = 0;
      this.all({ t: 'arena', fight: this.fight, map: map.id, mapName: map.name, layout: this.sim.layout, practice: this.sim.practice, kits: this.sim.players.map(p => ({ id: p.id, kit: p.kit, speed: p.st.speed })) });
    }
    /* A tank with floating targets, for trying things out. */
    practice() {
      this.players = this.humans; this.players[0].kit = Gear.newKit(); this.fight = 0;
      ['Target', 'Drifter', 'Sparring'].forEach((n, i) => { const p = this.make(n, true); p.kit.weapon = i === 2 ? { id: 'bubble', tier: 0 } : null; p.mem = { dummy: true }; this.players.push(p); });
      this.roster(); this.phase = 'arena'; this.sim = new S.Sim(this.players, this.rnd, Maps.PRACTICE, true); this.sim.countdown = 0;
      this.sim.players.forEach((p, i) => { p.x = [0, 210, -150, 330][i]; p.y = [120, -90, -200, -330][i]; });
      this.sendArena(Maps.PRACTICE);
    }
    spar(on) { this.players[3].mem = on ? {} : { dummy: true }; Object.assign(this.sim.players[3].input, { mx: 0, my: 0, fire: false }); }
    wear(kit) {
      const p = this.players[0]; p.kit = kit; const s = this.sim.players[0]; this.sim.dress(s, kit);
      this.send(p, { t: 'kit', id: p.id, kit, speed: s.st.speed });
    }
    input(p, m) {
      if (this.phase !== 'arena' || p.bot) return;
      const s = this.sim.players.find(o => o.id === p.id), n = v => (Number.isFinite(v) ? v : 0);
      if (!s) return;
      const i = s.input;
      i.mx = Math.max(-1, Math.min(1, n(m.x))); i.my = Math.max(-1, Math.min(1, n(m.y))); i.aim = S.wrap(n(m.a));
      i.fire = !!m.f;
      // Presses are latched until the next simulation step uses them.
      if (m.d) i.dash = true; if (m.q) i.a0 = true; if (m.e) i.a1 = true;
    }
    tickArena(ms) {
      const DT = 1 / 60;
      if (this.sim.practice) { const d = this.sim.players[2]; d.input.mx = this.sim.t % 5 < 2.5 ? .5 : -.5; }
      // Once every person is out, hurry the bots along.
      const watching = !this.sim.practice && this.humans.length && this.humans.every(p => this.sim.players.find(o => o.id === p.id).out);
      this.acc = Math.min(this.acc + ms / 1000 * (watching ? 2.5 : 1), .25);
      let snap = false;
      while (this.acc >= DT) {
        this.acc -= DT;
        if (this.sim.countdown <= 0) for (const p of this.players) if (p.bot) Bots.think(this.sim, this.sim.players.find(o => o.id === p.id), DT, p.mem);
        this.sim.step(DT);
        if (++this.snapN % 2 === 0) snap = true;
        if (this.sim.over) break;
      }
      for (const d of this.sim.deaths.splice(0)) { const p = this.players.find(o => o.id === d.id); if (p) this.send(p, { t: 'dead', ...d }); }
      if (snap || this.sim.over) { const s = this.sim.snapshot(); s.t = 's'; this.all(s); }
      if (this.sim.over) this.roundOver();
    }
    roundOver() {
      const win = this.players.find(p => p.id === this.sim.outOrder[this.sim.outOrder.length - 1]);
      for (const s of this.sim.players) { const p = this.players.find(o => o.id === s.id); p.kills += s.kills; p.dealt += Math.round(s.dealt); }
      win.wins++; this.enter('won', WIN_MS * this.fast);
      this.all({ t: 'won', id: win.id, fight: this.fight, wins: win.wins, last: win.wins >= TO_WIN || this.fight >= FIGHTS });
    }
    finish() {
      this.phase = 'end';
      this.ranking = this.standings().map(p => ({ id: p.id, wins: p.wins, kills: p.kills, dealt: p.dealt, kit: p.kit }));
      this.all({ t: 'end', ranking: this.ranking });
    }
    /* A message from a player. Everything in it is untrusted. */
    receive(id, m) {
      const p = this.players.find(o => o.id === id);
      if (!p || !m || typeof m !== 'object') return;
      if (m.t === 'ans') this.answer(p, m.text);
      else if (m.t === 'skip') this.skip(p);
      else if (m.t === 'pick') this.pick(p, m.i);
      else if (m.t === 'in') this.input(p, m);
    }
  }

  const api = { Host, ROUNDS, LENGTHS, FIGHTS, MAX, COLORS, cleanName };
  root.KrillHost = api;
  if (node) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
