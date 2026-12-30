/* The arena simulation. Runs only on the host; knows nothing about the screen or network. */
(function (root) {
  const Gear = typeof module !== 'undefined' ? require('./gear.js') : root.KrillGear;
  const Maps = typeof module !== 'undefined' ? require('./maps.js') : root.KrillMaps;
  const { GEAR, POWER, PINCERS, soft } = Gear;
  const R = 900, PR = 22, PAD = 7, LIVES = 2, TAU = Math.PI * 2;
  const hyp = Math.hypot;

  /* Shared with the client, which uses it to predict its own movement. */
  function steer(v, mx, my, speed, dt) {
    const k = 1 - Math.exp(-11 * dt);
    v.vx += (mx * speed - v.vx) * k; v.vy += (my * speed - v.vy) * k;
  }
  function collide(p, corals) {
    for (const c of corals) {
      if (c.gone) continue;
      const n = Maps.near(c, p.x, p.y), dx = p.x - n.x, dy = p.y - n.y, d = hyp(dx, dy) || 1, m = c.r + PR + PAD;
      if (d >= m) continue;
      p.x = n.x + dx / d * m; p.y = n.y + dy / d * m;
      const into = (p.vx * dx + p.vy * dy) / d; // stop dead against it, but keep sliding along
      if (into < 0) { p.vx -= dx / d * into; p.vy -= dy / d * into; }
    }
    const d = hyp(p.x, p.y);
    if (d > R - PR) { p.x *= (R - PR) / d; p.y *= (R - PR) / d; }
  }

  /* The safe water: holds, then closes to nothing, so a match always ends. */
  function zoneAt(t) {
    if (t < 30) return R;
    if (t < 110) return R - (R - 170) * (t - 30) / 80;
    if (t < 135) return 170;
    return Math.max(0, 170 - (t - 135) * 8);
  }

  class Sim {
    constructor(players, rnd = Math.random, map = Maps.MAPS[0], practice = false) {
      this.rnd = rnd; this.practice = practice; this.layout = map.make(rnd); this.corals = this.layout.corals; this.t = 0; this.events = []; this.deaths = []; this.shots = []; this.fields = [];
      this.nextId = 1; this.over = false; this.outOrder = []; this.countdown = 3;
      this.players = players.map((p, i) => {
        const a = i / players.length * TAU;
        return {
          id: p.id, ...outfit(p.kit), x: Math.cos(a) * 640, y: Math.sin(a) * 640, vx: 0, vy: 0, aim: a + Math.PI,
          hp: Gear.stats(p.kit).hp, lives: LIVES, kills: 0, dealt: 0, cool: 0, dashCd: 0, dashT: 0, dx: 0, dy: 0, cds: [0, 0],
          inv: 0, ink: 0, shield: 0, stun: 0, hits: 0, saved: false, venom: 0, venomBy: null, venomDps: 0, stung: 0, respawn: 0, out: false, lastHit: null, lastHitT: -99, log: [], ticks: {}, tickT: 0,
          input: { mx: 0, my: 0, aim: a + Math.PI, fire: false, dash: false, a0: false, a1: false },
        };
      });
      this.players.forEach(p => collide(p, this.corals));
    }

    /* Swap what someone is wearing, in the practice tank. */
    dress(p, kit) { Object.assign(p, outfit(kit)); p.hp = p.st.hp; p.cds = [0, 0]; p.cool = 0; }
    get zone() { return this.practice ? R : zoneAt(this.t); }
    alive(p) { return !p.out && p.respawn <= 0; }
    ev(...e) { this.events.push(e.map(v => typeof v === 'number' ? Math.round(v * 10) / 10 : v)); }

    step(dt) {
      if (this.over) return;
      if (this.countdown > 0) { this.countdown -= dt; return; }
      this.t += dt;
      for (const p of this.players) if (!p.out) this.stepPlayer(p, dt);
      this.stepShots(dt); this.stepFields(dt); this.stepMap(dt);
      const left = this.players.filter(p => !p.out);
      if (left.length <= 1 && !this.practice) {
        this.over = true;
        if (left[0]) this.outOrder.push(left[0].id);
      }
    }

    stepPlayer(p, dt) {
      if (p.respawn > 0) { p.respawn -= dt; if (p.respawn <= 0) this.spawn(p); return; }
      const i = p.input, st = p.st;
      for (const k of ['cool', 'dashCd', 'dashT', 'inv', 'ink', 'shield', 'stun', 'venom', 'stung']) p[k] = Math.max(0, p[k] - dt);
      p.cds = p.cds.map(c => Math.max(0, c - dt));
      p.hp = Math.min(st.hp, p.hp + st.regen * dt);
      if (p.venom > 0) { this.hurt(p, p.venomDps * dt, p.venomBy, false, true, 'venom'); if (!this.alive(p)) return; }
      if ((p.tickT -= dt) <= 0) { // steady damage is reported in lumps, so the number on screen makes sense
        p.tickT = .4;
        for (const k in p.ticks) { const [how, by] = k.split('|'); if (p.ticks[k] >= 1) this.ev('tick', p.x, p.y, p.ticks[k], p.id, +by, how); }
        p.ticks = {};
      }
      const stunned = p.stun > 0;
      let m = hyp(i.mx, i.my); const mx = m > 1 ? i.mx / m : i.mx, my = m > 1 ? i.my / m : i.my;
      if (!stunned) p.aim = i.aim;

      if (i.dash && !stunned && p.dashCd <= 0) {
        const a = m > .1 ? Math.atan2(my, mx) : p.aim;
        p.dx = Math.cos(a) * 950; p.dy = Math.sin(a) * 950;
        p.dashT = .16; p.rammed = new Set(); p.dashCd = 2.6 * (1 - st.dash); p.inv = Math.max(p.inv, .16);
        this.ev('dash', p.x, p.y, p.id);
      }
      i.dash = false;
      if (p.dashT > 0) { p.vx = p.dx; p.vy = p.dy; }
      else steer(p, stunned ? 0 : mx, stunned ? 0 : my, st.speed * (p.ink > 0 ? 1.25 : 1), dt);
      const [cx, cy] = Maps.push(this.layout, p.x, p.y, this.t);
      p.x += (p.vx + cx) * dt; p.y += (p.vy + cy) * dt;
      if (p.dashT > 0 && p.sets.tide >= 3) for (const o of this.players) {
        if (o === p || !this.alive(o) || p.rammed.has(o.id) || hyp(o.x - p.x, o.y - p.y) > PR * 2 + 16) continue;
        p.rammed.add(o.id); this.hurt(o, 30 * p.wp, p, false, false, 'ram'); o.vx += p.dx * .5; o.vy += p.dy * .5; this.ev('ram', o.x, o.y);
      }
      collide(p, this.corals);

      if (!stunned) {
        if (i.a0) this.useAbility(p, 0);
        if (i.a1) this.useAbility(p, 1);
        if (i.fire && p.cool <= 0) this.fire(p);
      }
      i.a0 = i.a1 = false;

      if (hyp(p.x, p.y) > this.zone) this.hurt(p, (16 + this.t * .2) * dt, null, true, true, 'zone');
    }

    fire(p) {
      p.inv = 0; // attacking ends the grace period after coming back
      const w = p.weapon, dmg = w.dmg * p.wp * (1 + p.st.dmg);
      p.cool = w.cd / (1 + p.st.rate);
      if (p.ink > 0) p.ink = Math.min(p.ink, .15); // attacking gives you away
      if (w.kind === 'melee') {
        this.ev('swipe', p.x, p.y, p.aim, p.id);
        for (const o of this.players) {
          if (o === p || !this.alive(o)) continue;
          const d = hyp(o.x - p.x, o.y - p.y), off = Math.abs(wrap(Math.atan2(o.y - p.y, o.x - p.x) - p.aim));
          if (d < w.range + PR && (off < 1.05 || d < PR * 2) && !this.blocked(p, o)) {
            this.hurt(o, dmg, p, false, false, p.wid); o.vx += Math.cos(p.aim) * 330; o.vy += Math.sin(p.aim) * 330;
          }
        }
        return;
      }
      if (w.kind === 'zap') {
        let best = null, bs = 1e9;
        for (const o of this.players) {
          if (o === p || !this.alive(o)) continue;
          const d = hyp(o.x - p.x, o.y - p.y), off = Math.abs(wrap(Math.atan2(o.y - p.y, o.x - p.x) - p.aim));
          if (d < w.range + PR && off < .55 && d + off * 200 < bs && !this.blocked(p, o)) { best = o; bs = d + off * 200; }
        }
        if (best) { this.ev('zap', p.x, p.y, best.x, best.y); this.hurt(best, dmg, p, false, false, p.wid); }
        else this.ev('zap', p.x, p.y, p.x + Math.cos(p.aim) * w.range * .5, p.y + Math.sin(p.aim) * w.range * .5);
        return;
      }
      const n = w.n || 1;
      for (let k = 0; k < n; k++) {
        const a = p.aim + (n > 1 ? (k / (n - 1) - .5) * w.spread : (this.rnd() - .5) * (w.spread || 0));
        this.shots.push({
          id: this.nextId++, kind: p.wid, own: p, x: p.x + Math.cos(a) * 28, y: p.y + Math.sin(a) * 28,
          vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed, r: w.r, life: w.life, max: w.life, dmg, w, hit: new Set(),
        });
      }
      this.ev('shot', p.x, p.y, p.wid);
    }

    blocked(a, b) { // is there coral between two points?
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy || 1;
      return this.corals.some(c => {
        if (c.gone) return false;
        if (c.hx != null) { // a wall: do the two lines cross?
          const k = dx * c.hy - dy * c.hx, ex = c.x - a.x, ey = c.y - a.y;
          if (!k) return false;
          const u = (ex * c.hy - ey * c.hx) / k, v = (ex * dy - ey * dx) / k;
          return u >= 0 && u <= 1 && Math.abs(v) <= 1;
        }
        const u = Math.max(0, Math.min(1, ((c.x - a.x) * dx + (c.y - a.y) * dy) / L));
        return hyp(a.x + dx * u - c.x, a.y + dy * u - c.y) < c.r;
      });
    }

    useAbility(p, slot) {
      const it = p.kit.abilities[slot];
      if (!it || p.cds[slot] > 0) return;
      const pw = POWER[it.tier], len = soft(pw);
      p.cds[slot] = GEAR[it.id].cd * (1 - p.st.cdr);
      this.ev('cast', p.x, p.y, it.id, p.id);
      if (it.id === 'ink') p.ink = 2.2 * len;
      if (it.id === 'puff') p.shield = 1.5 * len;
      if (it.id === 'kelp') p.hp = Math.min(p.st.hp, p.hp + 55 * pw);
      if (it.id === 'mine') this.fields.push({ id: this.nextId++, kind: 'mine', own: p, x: p.x, y: p.y, t: 0, life: 25, r: 130, pw });
      if (it.id === 'whirl') {
        this.fields.push({ id: this.nextId++, kind: 'whirl', own: p, x: p.x + Math.cos(p.aim) * 190, y: p.y + Math.sin(p.aim) * 190, t: 0, life: 3, r: 190, pw });
      }
      if (it.id === 'shock') {
        for (const o of this.players) {
          if (o !== p && this.alive(o) && o.inv <= 0 && o.shield <= 0 && hyp(o.x - p.x, o.y - p.y) < 210) {
            o.stun = .7 * len; this.hurt(o, 14 * pw, p, false, false, 'shock');
          }
        }
      }
    }

    stepShots(dt) {
      for (const s of this.shots) {
        s.life -= dt;
        if (s.w.back && s.life < s.max * .55) { // turn round and chase the thrower
          if (!s.turned) { s.turned = true; s.hit.clear(); }
          const a = Math.atan2(s.own.y - s.y, s.own.x - s.x);
          s.vx = Math.cos(a) * s.w.speed; s.vy = Math.sin(a) * s.w.speed;
          if (hyp(s.own.x - s.x, s.own.y - s.y) < 30) s.life = 0;
        }
        if (s.w.home) {
          let t = null, bd = 420;
          for (const o of this.players) if (o !== s.own && this.alive(o) && o.ink <= 0) { const d = hyp(o.x - s.x, o.y - s.y); if (d < bd) { bd = d; t = o; } }
          if (t) {
            const a = Math.atan2(s.vy, s.vx), d = wrap(Math.atan2(t.y - s.y, t.x - s.x) - a);
            const n = a + Math.max(-s.w.home * dt, Math.min(s.w.home * dt, d));
            s.vx = Math.cos(n) * s.w.speed; s.vy = Math.sin(n) * s.w.speed;
          }
        }
        // Fast shots move further than a krill is wide in one tick, so sweep in small steps.
        const n = Math.ceil(hyp(s.vx, s.vy) * dt / 14) || 1;
        for (let k = 0; k < n && s.life > 0; k++) {
          s.x += s.vx * dt / n; s.y += s.vy * dt / n;
          if (hyp(s.x, s.y) > R || (!s.turned && this.struck(s))) { this.endShot(s); break; }
          for (const o of this.players) {
            if (o === s.own || !this.alive(o) || s.hit.has(o.id) || hyp(o.x - s.x, o.y - s.y) > PR + s.r) continue;
            s.hit.add(o.id);
            if (s.w.blast) { this.endShot(s); break; }
            this.hurt(o, s.dmg, s.own, false, false, s.kind);
            if (!s.w.pierce) { s.life = 0; break; }
          }
        }
        if (s.life <= 0 && s.w.blast && !s.done) this.endShot(s);
      }
      this.shots = this.shots.filter(s => s.life > 0);
    }

    /* Does this shot hit an obstacle? A powder keg goes up when it does. */
    struck(s) {
      const c = this.corals.find(o => !o.gone && Maps.gapTo(o, s.x, s.y) < (o.kind === 'keg' ? s.r : 0));
      if (c && c.kind === 'keg') this.blow(c, s.own);
      return !!c;
    }
    blow(c, own) {
      c.gone = 18; this.explode(c.x, c.y, 165, 85, own, 'keg');
      for (const o of this.corals) if (o.kind === 'keg' && !o.gone && hyp(o.x - c.x, o.y - c.y) < 165) this.blow(o, own);
    }

    stepMap(dt) {
      for (const c of this.corals) {
        if (!c.gone) continue;
        c.gone -= dt; // kegs wash back in once nobody is in the way
        if (c.gone <= 0) c.gone = this.players.some(p => hyp(p.x - c.x, p.y - c.y) < c.r + PR + PAD + 6) ? 1 : 0;
      }
      for (const v of this.layout.vents || []) {
        if (Maps.ventAt(v, this.t) < 1) continue;
        for (const p of this.players) {
          const dx = p.x - v.x, dy = p.y - v.y, d = hyp(dx, dy) || 1;
          if (this.alive(p) && d < v.r + 8) { this.hurt(p, 95 * dt, null, false, true, 'vent'); p.vx += dx / d * 900 * dt; p.vy += dy / d * 900 * dt; }
        }
      }
      for (const j of this.layout.jellies || []) {
        const at = Maps.jellyAt(j, this.t);
        for (const p of this.players) {
          const dx = p.x - at.x, dy = p.y - at.y, d = hyp(dx, dy) || 1;
          if (!this.alive(p) || p.stung > 0 || p.inv > 0 || d > j.r + PR) continue;
          p.stung = 1.2; p.vx += dx / d * 420; p.vy += dy / d * 420; this.ev('sting', p.x, p.y); this.hurt(p, 32, null, false, false, 'jellyfish');
        }
      }
    }

    endShot(s) {
      s.life = 0; s.done = true;
      if (s.w.blast) this.explode(s.x, s.y, s.w.blast, s.dmg, s.own, s.kind); else this.ev('pop', s.x, s.y);
    }

    explode(x, y, r, dmg, own, how) {
      this.ev('boom', x, y, r);
      for (const o of this.players) {
        if (o === own || !this.alive(o)) continue;
        const d = hyp(o.x - x, o.y - y);
        if (d < r + PR) {
          this.hurt(o, dmg * (1 - .45 * Math.min(1, d / r)), own, false, false, how);
          o.vx += (o.x - x) / (d || 1) * 260; o.vy += (o.y - y) / (d || 1) * 260;
        }
      }
    }

    stepFields(dt) {
      for (const f of this.fields) {
        f.t += dt; f.life -= dt;
        for (const o of this.players) {
          if (o === f.own || !this.alive(o) || f.life <= 0) continue;
          const dx = f.x - o.x, dy = f.y - o.y, d = hyp(dx, dy) || 1;
          if (f.kind === 'mine' && f.t > .7 && d < 62) { f.life = 0; this.explode(f.x, f.y, f.r, 55 * f.pw, f.own, 'mine'); }
          if (f.kind === 'whirl' && d < f.r) {
            const pull = 150 * dt; o.x += dx / d * Math.min(d, pull); o.y += dy / d * Math.min(d, pull); collide(o, this.corals);
            this.hurt(o, 22 * f.pw * dt, f.own, false, true, 'whirl');
          }
        }
      }
      this.fields = this.fields.filter(f => f.life > 0);
    }

    hurt(p, amt, src, raw, tickly, how) {
      if (!this.alive(p)) return;
      if (!raw) {
        if (p.inv > 0) return;
        if (p.shield > 0) { if (!tickly) this.ev('block', p.x, p.y); return; }
        let crit = false;
        if (src && !tickly && this.rnd() < src.st.crit) { amt *= 2; crit = true; }
        amt *= 1 - p.st.armor;
        if (!tickly) this.ev('hit', p.x, p.y, amt, p.id, src ? src.id : 0, crit ? 1 : 0, how);
      }
      this.note(p, Math.min(p.hp, amt), src, how, tickly);
      const real = Math.min(p.hp, amt);
      p.hp -= amt;
      if (src) {
        src.dealt += real; p.lastHit = src; p.lastHitT = this.t;
        if (this.alive(src)) {
          src.hp = Math.min(src.st.hp, src.hp + real * src.st.steal);
          // Thorns stop at 1 health, so nobody dies on their own winning blow.
          if (p.st.thorns && !raw) src.hp = Math.max(Math.min(1, src.hp), src.hp - real * p.st.thorns);
        }
      }
      if (src && src !== p && !tickly && !raw) this.combo(p, src, amt);
      if (p.hp > 0 && p.hp < p.st.hp * .3 && p.sets.fort >= 3 && !p.saved) { p.saved = true; p.shield = Math.max(p.shield, 2); this.ev('cast', p.x, p.y, 'puff', p.id); }
      if (p.hp <= 0 && this.alive(p)) this.kill(p, src || (this.t - p.lastHitT < 5 ? p.lastHit : null));
    }

    /* Remember what hurt someone, so they can be told what got them. */
    note(p, amt, src, how, tickly) {
      const by = src ? src.id : 0; let e = p.log.find(x => x.how === how && x.by === by);
      if (!e) p.log.push(e = { how, by, amt: 0, t: 0 });
      if (this.t - e.t > 8) e.amt = 0; // an old fight, not this one
      e.amt += amt; e.t = this.t;
      if (tickly) { const k = how + '|' + by; p.ticks[k] = (p.ticks[k] || 0) + amt; }
    }

    /* The three-piece bonuses that go off when a hit lands. */
    combo(p, src, amt) {
      if (src.sets.thorn >= 3) { p.venom = 3; p.venomBy = src; p.venomDps = Math.min(30, Math.max(p.venom > 0 ? p.venomDps : 0, amt * .16)); }
      if (src.sets.storm >= 3 && ++src.hits % 5 === 0) {
        this.ev('bolt', p.x, p.y);
        for (const o of this.players) if (o !== src && this.alive(o) && hyp(o.x - p.x, o.y - p.y) < 150) this.hurt(o, 24 * src.wp, src, false, true, 'bolt');
      }
    }

    kill(p, by) {
      p.hp = 0; if (!this.practice) p.lives--;
      if (by && by !== p) {
        by.kills++;
        if (by.sets.abyss >= 3 && this.alive(by)) { by.hp = Math.min(by.st.hp, by.hp + by.st.hp * .35); by.ink = Math.max(by.ink, 2); this.ev('cast', by.x, by.y, 'ink', by.id); }
      }
      const why = p.log.filter(e => this.t - e.t < 8).sort((a, b) => b.amt - a.amt).slice(0, 4).map(e => ({ how: e.how, by: e.by, amt: Math.max(1, Math.round(e.amt)) }));
      const last = p.log.reduce((a, b) => (!a || b.t >= a.t ? b : a), null), how = last ? last.how : 'zone';
      this.deaths.push({ id: p.id, by: by ? by.id : 0, how, why, lives: p.lives }); p.log = []; p.ticks = {};
      this.ev('kill', p.x, p.y, p.id, by ? by.id : 0, p.lives, how);
      if (p.lives <= 0) { p.out = true; this.outOrder.push(p.id); } else p.respawn = this.practice ? 1.5 : 4;
    }

    spawn(p) { // somewhere safe, as far from everybody as possible
      let best = null, bs = -1; const z = Math.max(60, this.zone * .82);
      for (let k = 0; k < 24; k++) {
        const a = this.rnd() * TAU, d = Math.sqrt(this.rnd()) * Math.min(z, R - 60);
        const c = { x: Math.cos(a) * d, y: Math.sin(a) * d }; collide(c, this.corals);
        const s = Math.min(...this.players.filter(o => o !== p && this.alive(o)).map(o => hyp(o.x - c.x, o.y - c.y)), 2000);
        if (s > bs) { bs = s; best = c; }
      }
      p.x = best.x; p.y = best.y; p.vx = p.vy = 0; p.hp = p.st.hp; p.respawn = 0; p.inv = 2.5;
      p.ink = p.shield = p.stun = p.dashT = p.venom = 0; p.saved = false; p.cool = 0;
      this.ev('spawn', p.x, p.y, p.id);
    }

    snapshot() {
      const r = Math.round, r2 = v => Math.round(v * 100) / 100, e = this.events; this.events = [];
      return {
        T: r2(this.t), c: r2(Math.max(0, this.countdown)), z: r(this.zone), e,
        p: this.players.map(p => [p.id, r(p.x), r(p.y), r(p.vx), r(p.vy), r2(p.aim), Math.ceil(p.hp), p.st.hp, p.lives, p.kills,
          (p.inv > 0 && p.dashT <= 0 ? 1 : 0) | (p.ink > 0 ? 2 : 0) | (p.shield > 0 ? 4 : 0) | (p.stun > 0 ? 8 : 0) | (p.dashT > 0 ? 16 : 0) | (p.out ? 32 : 0) | (p.respawn > 0 ? 64 : 0) | (p.venom > 0 ? 128 : 0),
          r2(p.dashCd), r2(p.cds[0]), r2(p.cds[1]), r2(Math.max(0, p.respawn))]),
        s: this.shots.map(s => [s.id, s.kind, r(s.x), r(s.y), r(s.vx), r(s.vy)]),
        k: this.corals.reduce((a, c, i) => { if (c.gone) a.push(i); return a; }, []),
        f: this.fields.map(f => [f.id, f.kind, r(f.x), r(f.y), r2(f.t), f.own.id]),
      };
    }
  }
  function outfit(kit) {
    const w = kit.weapon;
    return { kit, st: Gear.stats(kit), sets: Gear.combos(kit), weapon: w ? GEAR[w.id].w : PINCERS.w, wid: w ? w.id : 'none', wp: w ? POWER[w.tier] : 1 };
  }
  const wrap = a => { a = (a + Math.PI) % TAU; return (a < 0 ? a + TAU : a) - Math.PI; };

  const api = { Sim, steer, collide, zoneAt, wrap, R, PR, LIVES };
  root.KrillSim = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
