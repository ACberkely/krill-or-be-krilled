/* Small synthesised sound effects; no audio files. */
(function (root) {
  let ac = null, out = null, muted = false; const last = {};
  try { muted = localStorage.getItem('krill-muted') === '1'; } catch (e) { /* storage may be blocked */ }
  // [wave, start Hz, end Hz, seconds, volume, noise]
  const FX = {
    click: ['triangle', 420, 620, .06, .15], right: ['triangle', 420, 940, .22, .25], wrong: ['sawtooth', 190, 120, .18, .1], tick: ['square', 880, 880, .03, .05],
    pick: ['triangle', 330, 1100, .28, .22], reveal: ['sine', 200, 520, .4, .2], shot: ['sine', 700, 260, .08, .12], heavy: ['sawtooth', 320, 90, .2, .12],
    hit: ['square', 240, 110, .07, .1], ouch: ['sawtooth', 200, 70, .14, .18], boom: ['sine', 130, 34, .45, .5, 1], swipe: ['triangle', 900, 200, .1, .12, 1], zap: ['sawtooth', 1500, 300, .08, .07],
    block: ['triangle', 1200, 900, .1, .15], dash: ['sine', 260, 720, .13, .14, 1], cast: ['sine', 300, 800, .3, .18], kill: ['sawtooth', 420, 50, .5, .25, 1], go: ['square', 520, 1040, .35, .14], win: ['triangle', 520, 1560, .8, .3],
  };
  function start() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    try { ac = new (root.AudioContext || root.webkitAudioContext)(); out = ac.createGain(); out.gain.value = muted ? 0 : .7; out.connect(ac.destination); } catch (e) { ac = null; }
  }
  ['pointerdown', 'keydown'].forEach(e => addEventListener(e, start, { passive: true }));
  function play(k, v = 1) {
    const f = FX[k]; if (!ac || muted || v < .03 || !f || ac.state !== 'running') return;
    const now = ac.currentTime; if (now - (last[k] || 0) < .03) return; last[k] = now;
    const g = ac.createGain(); g.gain.setValueAtTime(f[4] * v, now); g.gain.exponentialRampToValueAtTime(.0008, now + f[3]); g.connect(out);
    const o = ac.createOscillator(); o.type = f[0]; o.frequency.setValueAtTime(f[1], now); o.frequency.exponentialRampToValueAtTime(f[2], now + f[3]); o.connect(g); o.start(now); o.stop(now + f[3]);
    if (f[5]) {
      const b = ac.createBuffer(1, ac.sampleRate * f[3], ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * .5;
      const n = ac.createBufferSource(), lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; n.buffer = b; n.connect(lp); lp.connect(g); n.start(now);
    }
  }
  root.KrillSound = { play, get muted() { return muted; }, toggle() { muted = !muted; if (out) out.gain.value = muted ? 0 : .7; try { localStorage.setItem('krill-muted', muted ? '1' : '0'); } catch (e) { /* fine */ } } };
})(window);
