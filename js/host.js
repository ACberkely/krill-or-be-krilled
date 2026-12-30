/* Runs one match: lobby, ten questions with gear picks, armoury, arena, results.
 * It is driven by tick(ms) and talks to every player through send(id, msg), including the
 * person hosting, so the browser and the tests use exactly the same rules. */
(function (root) {
  const node = typeof module !== 'undefined';
  const need = (f, g) => (node ? require(f) : root[g]);
  const Gear = need('./gear.js', 'KrillGear'), Bots = need('./bots.js', 'KrillBots');
  const A = need('./answers.js', 'KrillAnswers'), S = need('./sim.js', 'KrillSim'), QS = need('./questions.js', 'KRILL_QUESTIONS');
  const ROUNDS = 10, MAX = 8, ANSWER_MS = 25000, PICK_MS = 18000, SHOW_MS = 6000, ARMORY_MS = 9000;
  const COLORS = ['#ff6b4a', '#4fd1ff', '#d8ff5e', '#ff8fd0', '#a98bff', '#ffc23d', '#3fe0a0', '#f3f0e6'];
  const cleanName = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim().slice(0, 14) || 'Krill';

  class Host {
    constructor({ send, code = null, rnd = Math.random, fast = 1 }) {
      Object.assign(this, { sendRaw: send, code, rnd, fast });
      this.players = []; this.bots = 3; this.phase = 'lobby'; this.nextId = 1; this.used = []; this.left = 0;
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
      if (this.phase === 'pick' && p.offer && !p.picked) this.pick(p, Bots.pick(p.kit, p.offer, this.rnd));
      this.maybeAdvance();
    }
    publicPlayers() { return this.players.map(p => ({ id: p.id, name: p.name, color: p.color, bot: p.bot })); }
    roster() { this.all({ t: 'roster', players: this.publicPlayers() }); }
    lobbyIfOpen() { if (this.phase === 'lobby') this.lobby(); else this.roster(); }
    lobby() { this.players.forEach(p => this.send(p, { t: 'lobby', you: p.id, code: this.code, bots: this.bots, players: this.publicPlayers() })); }
    setBots(n) { this.bots = Math.max(0, Math.min(MAX - 1, n | 0)); if (this.phase === 'lobby') this.lobby(); }

    start() {
      if (this.phase !== 'lobby' || this.humans.length + this.bots < 2) return false;
      const names = Bots.NAMES.slice().sort(() => this.rnd() - .5);
      for (let k = 0; k < this.bots && this.players.length < MAX; k++) this.players.push(this.make(names[k], true));
      this.players.forEach(p => { p.kit = Gear.newKit(); p.tiers = []; p.mem = {}; });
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
      if (this.used.length > QS.length - 1) this.used = this.used.slice(-ROUNDS);
      let pool = QS.map((_, i) => i).filter(i => !this.used.includes(i));
      const last = this.q && this.q.cat, varied = pool.filter(i => QS[i].cat !== last);
      if (varied.length) pool = varied;
      const i = pool[Math.floor(this.rnd() * pool.length)];
      this.used.push(i); this.q = QS[i];
      this.enter('question', ANSWER_MS);
      this.players.forEach(p => {
        p.ans = null; p.picked = false; p.offer = null;
        if (p.bot) p.botAt = this.left * (.2 + this.rnd() * .6);
      });
      this.all({ t: 'q', round: this.round, of: ROUNDS, prompt: this.q.prompt, cat: this.q.cat, ms: this.left });
    }
    answer(p, text) {
      if (this.phase !== 'question' || p.ans) return;
      const typed = String(text == null ? '' : text).slice(0, 60), e = A.match(this.q, typed);
      if (!e) return this.send(p, { t: 'no', text: typed });
      p.ans = { name: e.name, tier: e.tier };
      this.send(p, { t: 'yes', name: e.name, tier: e.tier });
      this.progress(); this.maybeAdvance();
    }
    progress() { this.all({ t: 'done', ids: this.players.filter(p => (this.phase === 'question' ? p.ans : p.picked || !p.offer)).map(p => p.id) }); }

    reveal() {
      this.players.forEach(p => { p.tiers.push(p.ans ? p.ans.tier : -1); p.offer = p.ans ? Gear.offer(p.kit, p.ans.tier, this.rnd) : null; });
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
        this.send(p, { t: 'reveal', round: this.round, of: ROUNDS, prompt: this.q.prompt, results, deep, offer: p.offer, kit: p.kit, ms: this.left });
      });
      this.shownFor = 0;
    }
    pick(p, i) {
      if (this.phase !== 'pick' || p.picked || !p.offer || !p.offer[i]) return;
      Gear.equip(p.kit, p.offer[i]); p.picked = true;
      this.send(p, { t: 'picked', i, kit: p.kit });
      this.progress(); this.maybeAdvance();
    }
    maybeAdvance() {
      const wait = 1200 / this.fast;
      if (this.phase === 'question' && this.players.every(p => p.ans)) this.left = Math.min(this.left, wait);
      if (this.phase === 'pick' && this.humans.some(p => p.offer) && this.players.every(p => p.picked || !p.offer)) {
        // Always leave long enough to read what everyone said.
        this.left = Math.min(this.left, Math.max(wait, 3500 / this.fast - this.shownFor));
      }
    }

    tick(ms) {
      if (this.phase === 'lobby' || this.phase === 'end') return;
      if (this.phase === 'arena') return this.tickArena(ms);
      this.left -= ms; this.shownFor = (this.shownFor || 0) + ms;
      for (const p of this.players) {
        if (!p.bot || this.left > p.botAt) continue;
        if (this.phase === 'question' && !p.ans) {
          const a = Bots.answer(this.q, this.rnd);
          if (a) this.answer(p, a); else p.botAt = -1;
        } else if (this.phase === 'pick' && p.offer && !p.picked) this.pick(p, Bots.pick(p.kit, p.offer, this.rnd));
      }
      if (this.left > 0) return;
      if (this.phase === 'question') this.reveal();
      else if (this.phase === 'pick') {
        this.players.forEach(p => { if (p.offer && !p.picked) this.pick(p, 0); });
        if (this.round < ROUNDS) this.question(); else this.armory();
      } else if (this.phase === 'armory') this.arena();
    }
    armory() {
      this.enter('armory', ARMORY_MS);
      this.all({ t: 'armory', ms: this.left, kits: this.players.map(p => ({ id: p.id, kit: p.kit, tiers: p.tiers })) });
    }
    arena() {
      this.phase = 'arena'; this.sim = new S.Sim(this.players, this.rnd); this.acc = 0; this.snapN = 0;
      this.all({ t: 'arena', corals: this.sim.corals, kits: this.sim.players.map(p => ({ id: p.id, kit: p.kit, speed: p.st.speed })) });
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
      this.acc = Math.min(this.acc + ms / 1000, .25);
      let snap = false;
      while (this.acc >= DT) {
        this.acc -= DT;
        if (this.sim.countdown <= 0) for (const p of this.players) if (p.bot) Bots.think(this.sim, this.sim.players.find(o => o.id === p.id), DT, p.mem);
        this.sim.step(DT);
        if (++this.snapN % 2 === 0) snap = true;
        if (this.sim.over) break;
      }
      if (snap || this.sim.over) { const s = this.sim.snapshot(); s.t = 's'; this.all(s); }
      if (this.sim.over) this.finish();
    }
    finish() {
      this.phase = 'end';
      const order = this.sim.outOrder.slice().reverse();
      this.ranking = order.map(id => { const s = this.sim.players.find(p => p.id === id); return { id, kills: s.kills, dealt: Math.round(s.dealt), kit: s.kit }; });
      this.all({ t: 'end', ranking: this.ranking });
    }
    /* A message from a player. Everything in it is untrusted. */
    receive(id, m) {
      const p = this.players.find(o => o.id === id);
      if (!p || !m || typeof m !== 'object') return;
      if (m.t === 'ans') this.answer(p, m.text);
      else if (m.t === 'pick') this.pick(p, m.i);
      else if (m.t === 'in') this.input(p, m);
    }
  }

  const api = { Host, ROUNDS, MAX, COLORS, cleanName };
  root.KrillHost = api;
  if (node) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
