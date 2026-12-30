/* The 3D view: the sinking sea behind the quiz, and the arenas. If the browser can't do
 * WebGL this file does nothing and js/scene.js draws a simpler flat version instead. */
(function (root) {
  const T = root.THREE, K = root.KrillModels; if (!T || !K || /[?&]flat\b/.test(location.search)) return;
  const S = root.KrillSim, Maps = root.KrillMaps, Gear = root.KrillGear, { TIERS } = Gear, { uni, wet, G, mesh, glow, prop, tint } = K, TAU = Math.PI * 2;
  let gl; const old = document.getElementById('sea'), cv = old.cloneNode();
  try { gl = new T.WebGLRenderer({ canvas: cv, antialias: true, powerPreference: 'high-performance' }); } catch (e) { return; }
  old.replaceWith(cv);
  gl.shadowMap.enabled = true; gl.shadowMap.type = T.PCFSoftShadowMap; 
  const over = document.createElement('canvas'); over.id = 'over'; over.setAttribute('aria-hidden', 'true'); cv.after(over); const c = over.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), cam = new T.PerspectiveCamera(36, 1, 10, 6000);
  let W = 0, H = 0, t = 0, mode = 'home', depth = 0, goal = 0, crew = [], me = 0, A = null, shake = 0, hurtFlash = 0, quality = 2, slow = 0, frames = 0, point = { x: 0, y: 0 };
  const PR = [.7, 1, 1.4, 2];
  function resize() {
    W = innerWidth; H = innerHeight; const d = devicePixelRatio || 1; gl.setPixelRatio(Math.min(d, PR[quality + 1] || 2)); gl.setSize(W, H, false);
    const q = Math.min(2, d); over.width = W * q; over.height = H * q; c.setTransform(q, 0, 0, q, 0, 0); cam.aspect = W / H; cam.updateProjectionMatrix();
  }
  addEventListener('resize', resize); addEventListener('pointermove', e => { point = { x: e.clientX / W - .5, y: e.clientY / H - .5 }; }, { passive: true });

  /* ---- particles: one glowing pool and one cloudy pool per scene ---- */
  class Sparks {
    constructor(scene, n, add) {
      this.n = n; this.i = 0; this.p = Array.from({ length: n }, () => ({ life: 0 })); const g = this.g = new T.BufferGeometry();
      for (const [k, w] of [['position', 3], ['aCol', 4], ['aSize', 1]]) { const a = new T.BufferAttribute(new Float32Array(n * w), w); a.setUsage(T.DynamicDrawUsage); g.setAttribute(k, a); }
      const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: add, blending: add ? T.AdditiveBlending : T.NormalBlending, uniforms: { map: { value: K.dot }, uS: { value: 1 } },
        vertexShader: 'attribute vec4 aCol;attribute float aSize;varying vec4 vC;uniform float uS;void main(){vC=aCol;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=aSize*uS/-p.z;}',
        fragmentShader: `uniform sampler2D map;varying vec4 vC;void main(){float a=texture2D(map,gl_PointCoord).a;${add ? 'a=pow(a,.8);' : 'a=smoothstep(.02,.5,a);'}gl_FragColor=vec4(${add ? 'vC.rgb' : 'pow(vC.rgb,vec3(.4545))'},vC.a*a*${add ? '1.' : '.62'});}` });
      this.m = new T.Points(g, m); this.m.frustumCulled = false; this.m.renderOrder = add ? 6 : 5; scene.add(this.m); this.col = new Map();
    }
    add(x, y, z, vx, vy, vz, size, life, col, drag = 3, grow = 0) {
      if (!this.col.has(col)) this.col.set(col, new T.Color(col)); const p = this.p[this.i = (this.i + 1) % this.n]; Object.assign(p, { x, y, z, vx, vy, vz, size, life, max: life, c: this.col.get(col), drag, grow });
    }
    burst(x, y, z, n, col, sp, size, life = .6) { for (let k = 0; k < n; k++) { const a = Math.random() * TAU, u = Math.random() * 1.4 - .4, v = sp * (.25 + Math.random() * .75); this.add(x, y, z, Math.cos(a) * v, u * v * .7, Math.sin(a) * v, size * (.5 + Math.random() * .8), life * (.5 + Math.random() * .7), col); } }
    step(dt) {
      const { position: P, aCol: C, aSize: Z } = this.g.attributes; let n = 0;
      for (const p of this.p) { if (p.life <= 0) continue; p.life -= dt; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vy *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const f = Math.max(0, p.life / p.max); P.setXYZ(n, p.x, p.y, p.z); C.setXYZW(n, p.c.r, p.c.g, p.c.b, Math.min(1, f * 1.8)); Z.setX(n++, p.size * (1 + p.grow * (1 - f))); }
      this.g.setDrawRange(0, n); P.needsUpdate = C.needsUpdate = Z.needsUpdate = true; this.m.material.uniforms.uS.value = gl.domElement.height / (2 * Math.tan(cam.fov * Math.PI / 360));
    }
  }

  /* ================= the sea, for the menus and the quiz ================= */
  const sea = new T.Scene(), back = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { t: uni.uTime, d: { value: 0 }, asp: { value: 1 }, y0: { value: 0 }, home: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,1.,1.);}',
    // Flat bands of colour with rocky silhouettes sliding past at the sides.
    fragmentShader: `varying vec2 u;uniform float t,d,asp,y0,home;${K.NOISE}
      vec3 ramp(vec3 a,vec3 b,vec3 e,vec3 g,float x){return x<.33?mix(a,b,x*3.):x<.66?mix(b,e,(x-.33)*3.):mix(e,g,(x-.66)*3.);}
      float bump(float y,float s){float k=floor(y),f=fract(y)*2.-1.;float a=h21(vec2(k,s));return (.45+.55*a)*sqrt(max(0.,1.-f*f));}
      void main(){float x=(u.x-.5)*asp,wav=sin(x*3.2+t*.35)*.018;
      vec3 a=ramp(vec3(.23,.80,.83),vec3(.10,.50,.74),vec3(.13,.27,.60),vec3(.12,.13,.36),d),b=ramp(vec3(.05,.52,.65),vec3(.04,.28,.52),vec3(.06,.13,.38),vec3(.04,.05,.19),d);
      float band=clamp(floor((1.-u.y+wav)*5.)/4.,0.,1.); vec3 col=mix(a,b,band);
      float day=1.-smoothstep(.1,.5,d); float ry=u.x*asp-(1.-u.y)*.55; float ray=step(.55,vn(vec2(ry*3.1+t*.05,2.)))*(1.-smoothstep(.2,.95,1.-u.y)); col=mix(col,vec3(.85,1.,.95),ray*day*.16);
      for(int i=0;i<3;i++){float fi=float(i),sc=2.6-fi*.7,y=u.y-y0*(.35+fi*.3),side=x<0.?0.:1.;float w=(.30-.10*fi)*max(.25,min(1.,asp*.62));
        float e=asp*.5-abs(x)-w*bump(y*sc+side*.5+fi*.37,side*7.+fi*3.)-w*.22; float on=step(e,0.)*(1.-home); vec3 rk=mix(b,a,.30-.2*fi)*(.80-.14*fi); col=mix(col,rk,on); col=mix(col,rk*1.25,on*step(-.012,e)); }
      float hill=.13+.05*sin(x*2.3+1.)+.03*sin(x*5.1); col=mix(col,b*.85,home*step(u.y,hill+.1)); 
      gl_FragColor=vec4(col,1.);
      #include <colorspace_fragment>
      }` }));
  back.frustumCulled = false; back.renderOrder = -10; sea.add(back);
  const seaSun = new T.DirectionalLight('#fffaf0', 2.3), seaBack = new T.DirectionalLight('#9fe6ff', .4), seaHemi = new T.HemisphereLight('#ffffff', '#8fc4d4', 1.3); seaSun.position.set(.6, 1.6, 1); seaBack.position.set(-.6, .4, -1); sea.add(seaSun, seaBack, seaHemi);
  sea.fog = new T.Fog('#0a5a72', 1500, 4200);
  const seaSparks = new Sparks(sea, 260, true); let descended = 0;
  const SEA = [['#3bc6cc', '#0a6a80'], ['#0a6a92', '#063d5c'], ['#08305e', '#041c38'], ['#04101f', '#01060d']].map(a => a.map(x => new T.Color(x)));

  // shoals of little fish
  const fishG = K.merge([[G.ball(10, 12, 8), '#ffffff', [0, 0, 0], [0, 0, 0], [1.5, .85, .45]], [G.cone(7, 11, 4), '#dfefff', [-17, 0, 0], [0, 0, -Math.PI / 2], [1, 1, .3]], [G.ball(1.8, 6, 5), '#0a1a24', [9, 2, 4]], [G.ball(1.8, 6, 5), '#0a1a24', [9, 2, -4]]]);
  const shoals = [['#ffc23d', 16, .05, 0], ['#ff8f6b', 12, .3, 5], ['#7fe3ff', 18, .5, 11]].map(([col, n, at, o]) => { const m = new T.InstancedMesh(fishG, wet(K.toon({ vertexColors: true, color: col, roughness: .3 }))), q = Array.from({ length: n }, (_, i) => [Math.sin(i * 7.1) * 130, Math.cos(i * 4.7) * 62, Math.sin(i * 3.3) * 70, i]); m.frustumCulled = false; sea.add(m); return { m, q, at, o }; });
  const seaJellies = [['#ff9ad5', -330, -200, .42], ['#8fd8ff', 380, -330, .55], ['#c5a2ff', -120, -520, .7], ['#7dffd0', 300, -180, .84]].map(([col, x, z, at]) => { const j = K.jelly(col, 46); j.position.set(x, 0, z); sea.add(j); return { j, x, at }; });
  const stars = Array.from({ length: 60 }, () => [Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random()]);
  // the reef that the title screen sits on
  const shelf = new T.Group(); sea.add(shelf); { let s = 99; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const sand = new T.Mesh(K.lump(900, 4, .02, rnd), wet(K.toon({ color: '#f3d58c', roughness: 1 }))); sand.scale.set(1.6, .3, .7); sand.position.set(0, -500, -160); shelf.add(sand);
    [['coral', -640, 56, -90], ['tube', -520, 70, -210], ['brain', -400, 44, 0], ['coral', 660, 76, -60], ['brain', 540, 60, -190], ['tube', 780, 86, -210], ['coral', 60, 50, -260], ['rock', 250, 70, -280], ['brain', -90, 32, -60], ['coral', 440, 40, 20], ['rock', -780, 100, -160], ['tube', 160, 34, -30]].forEach(([kind, x, r, z]) => { const p = prop({ kind, r, x: 1, y: 0 }, rnd); p.position.set(x, -236 - Math.abs(x) * .035 - (z + 60) * .02, z); p.rotation.y = rnd() * 6; shelf.add(p); }); }
  const ducl = [K.krill('#ff6b4a', { weapon: { id: 'lance', tier: 4 }, shell: { id: 'spike', tier: 2 }, fins: null }), K.krill('#4fd1ff', { weapon: { id: 'claw', tier: 5 }, shell: null, fins: { id: 'fly', tier: 3 } })]; ducl.forEach(d => sea.add(d)); const clash = [glow('#ffe9a0', 150, .8), glow('#ffffff', 70, .9)]; clash.forEach(g => sea.add(g));
  let crewM = [];
  function setCrew(list, id) {
    me = id; const key = list.map(p => [p.id, p.color, p.kit ? JSON.stringify([p.kit.weapon, p.kit.shell, p.kit.fins]) : ''].join()).join('|'); crew = list; if (key === setCrew.key) return; setCrew.key = key;
    crewM.forEach(m => { sea.remove(m); free(m); }); crewM = list.map(p => { const m = K.krill(p.color, p.kit); sea.add(m); return m; });
  }
  // Gear shapes are shared, and three uploads them again if they are still needed.
  function free(o) { o.traverse(m => { if (m.isMesh) m.geometry.dispose(); }); o.userData.main.dispose(); }

  function drawSea(dt) {
    const home = mode === 'home'; depth += (goal - depth) * Math.min(1, dt * 1.3); const f = Math.min(2.999, depth * 3), i = Math.floor(f), fog = SEA[i][1].clone().lerp(SEA[i + 1][1], f - i);
    back.material.uniforms.d.value = depth; back.material.uniforms.asp.value = W / H; sea.fog.color.copy(fog); uni.uCaustic.value = .4 * (1 - depth); uni.uRim.value.copy(SEA[i][0]).lerp(SEA[i + 1][0], f - i).lerp(new T.Color('#4fe0ff'), depth * .5); uni.uRimPow.value = .5;
    seaSun.intensity = 2.3 - depth * .3;
    const px = calm.matches ? 0 : point.x * 24, py = calm.matches ? 0 : -point.y * 14; cam.clearViewOffset(); cam.fov = 36; cam.position.set(px, py, 900); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
    const vh = 2 * 900 * Math.tan(Math.PI / 10), vw = vh * W / H, u = vh / H; // u: world units per screen pixel at z = 0
    descended += dt * (home ? 0 : 16) + Math.max(0, goal - depth) * dt * 900;
    back.material.uniforms.y0.value = descended * .0011; back.material.uniforms.home.value = home ? 1 : 0;
    shelf.visible = home; shelf.position.y = (vh / 2 - 332) * -.6 - (W <= 900 ? vh * .3 : 0); shelf.scale.setScalar(Math.max(.72, Math.min(1.3, vw / 1100)));
    const o = new T.Object3D(); for (const s of shoals) { const near = home ? s.o !== 11 : Math.abs(depth - s.at) < .3; s.m.visible = near; if (!near) continue; const span = vw * 2.6, cx = ((t * 62 + s.o * 240) % span) - span / 2, cy = (home ? .24 : .2) * vh * Math.sin(s.o + 1) + (s.at - depth) * -900 * (home ? 0 : 1); s.q.forEach(([x, y, z, k], n) => { o.position.set(cx + x + Math.sin(t * 1.3 + k) * 9, cy + y + Math.sin(t * 1.7 + k * 2) * 7, -330 + z); o.rotation.set(0, Math.sin(t * 9 + k) * .24, Math.cos(t * 1.7 + k * 2) * .1); o.updateMatrix(); s.m.setMatrixAt(n, o.matrix); }); s.m.instanceMatrix.needsUpdate = true; }
    for (const { j, x, at } of seaJellies) { const d = depth - at; j.visible = !home && Math.abs(d) < .3; if (j.visible) { j.userData.pose(t + x); j.position.y = d * 1700 + Math.sin(t * .8 + x) * 24; j.position.x = Math.sign(x) * Math.min(Math.abs(x) + vw * .16, vw * .56); } }
    if (Math.random() < dt * 18) { const z = Math.random() * 500 - 350; if (depth < .55) seaSparks.add((Math.random() - .5) * vw * 1.4, -vh * .7, z, 0, 60 + Math.random() * 60, 0, 6 + Math.random() * 9, 8, '#b9fbff', 0); else seaSparks.add((Math.random() - .5) * vw * 1.3, (Math.random() - .5) * vh, z, (Math.random() - .5) * 14, 8 + Math.random() * 12, 0, 6 + Math.random() * 12, 5, ['#d8ff5e', '#5ff0ff', '#ff9ad5'][Math.random() * 3 | 0], 0); }
    ducl.forEach(d => { d.visible = home; }); clash.forEach(g => { g.visible = home; });
    if (home) {
      const wide = W > 900, x = wide ? vw * .235 : 0, y = wide ? -vh * .0 : vh / 2 - Math.min(170, H * .2) * u, s = wide ? Math.min(2.45, vw / 520) : Math.min(1.25, vw / 330), lunge = Math.pow(Math.max(0, Math.sin(t * 1.5)), 6), gap = s * (86 - lunge * 14);
      ducl[0].position.set(x - gap, y + Math.sin(t * 1.6) * 7 * s, 0); ducl[1].position.set(x + gap, y - Math.sin(t * 1.6) * 6 * s, 0); ducl[0].rotation.set(.5, -.34, .1); ducl[1].rotation.set(.5, Math.PI + .38, -.06); ducl.forEach((d, k) => { d.scale.setScalar(s); d.userData.pose(t + k * 2, .15 + lunge * .6, 0); });
      clash.forEach((g, k) => { g.position.set(x, y, 60 * s); const z = s * (60 + lunge * 150) * (k ? .45 : 1); g.scale.set(z, z, 1); g.material.opacity = .25 + lunge * .7; }); if (lunge > .9 && dt) for (let k = 0; k < 3; k++) seaSparks.burst(x, y, 60 * s, 1, k ? '#ffd76a' : '#ffffff', 330 * s, 9 * s, .7);
    }
    c.clearRect(0, 0, W, H); const hide = home || !crew.length || H < 560 || (W < 800 && document.getElementById('ui').className === 'reveal'); crewM.forEach(m => { m.visible = !hide; });
    if (!hide) { const n = crew.length, few = n <= 3 && mode === 'end', sp = Math.min(few ? 190 : 150, (W - 20) / n), s = Math.min(few ? 1.7 : 1.3, sp / 105) * u; crewM.forEach((m, k) => { const sx = W / 2 + (k - (n - 1) / 2) * sp, sy = H - (few ? 74 : 62) - 4; m.position.set((sx - W / 2) * u + px * 0, (H / 2 - sy) * u + Math.sin(t * 1.7 + k * 1.3) * 6 * u, 0); m.rotation.set(.42, -.5 + Math.sin(t * .7 + k) * .12, .05 * Math.sin(t + k)); m.scale.setScalar(s); m.userData.pose(t + k, .12, 0); if (sp > 74) { c.font = '700 13px Atkinson,sans-serif'; c.textAlign = 'center'; c.lineWidth = 4; c.lineJoin = 'round'; c.strokeStyle = 'rgba(4,22,31,.7)'; c.strokeText(crew[k].name, sx, H - 10); c.fillStyle = crew[k].id === me ? '#fff' : '#d5ecee'; c.fillText(crew[k].name, sx, H - 10); } }); }
    seaSparks.step(dt); gl.shadowMap.autoUpdate = false; gl.render(sea, cam);
  }

  /* ================= the arenas ================= */
  const LOOK = {
    reef: { sand: ['#ffe19a', '#f7cf7e', '#8fe0bd'], sky: '#c9fbff', ground: '#8fd6d0', hemi: 1.15, sun: '#fff0c4', sunI: 2.9, fog: '#22a9bd', caustic: .62, rim: '#7ff0ff', rimP: .5, rock: '#7f8fb0', grass: ['#35c97a', '#ff6f9c', '#4fdca8'], mote: '#dffcff' },
    wreck: { sand: ['#c7d08f', '#aabf82', '#6fae95'], sky: '#a9e6e0', ground: '#7fb8ac', hemi: 1, sun: '#ffe2b0', sunI: 2.9, fog: '#2a8a8a', caustic: .4, rim: '#8fe8d8', rimP: .55, rock: '#5f8580', grass: ['#4a9a6a', '#7aa05a', '#3d8a78'], mote: '#e6f0c8' },
    vents: { sand: ['#8a6f92', '#775f84', '#c9685a'], sky: '#c9a8c8', ground: '#b0788a', hemi: 1.1, sun: '#ffd0a0', sunI: 2.7, fog: '#5e2f56', caustic: .14, rim: '#ff8a5a', rimP: .8, rock: '#5a4a72', grass: ['#e0607a', '#ff8a5a', '#a55a9a'], mote: '#ff9a5a' },
    current: { sand: ['#a5e3ea', '#86cfe0', '#f0f3c9'], sky: '#d6f4ff', ground: '#8cc6e0', hemi: 1.1, sun: '#fff8e6', sunI: 2.7, fog: '#2c8fc4', caustic: .55, rim: '#b0f0ff', rimP: .6, rock: '#6f93b8', grass: ['#3aa0a0', '#4fc0b0', '#7ad0d8'], mote: '#ffffff' },
    abyss: { sand: ['#4a5fa8', '#405296', '#6a5fc0'], sky: '#7f9bff', ground: '#6a7fd0', hemi: .95, sun: '#9fb8ff', sunI: 1.25, fog: '#1b2560', caustic: .1, rim: '#5fc8ff', rimP: 1.05, rock: '#39488a', grass: ['#3f6aff', '#8a4fe0', '#2fc0c0'], mote: '#7df0ff' },
  };
  const ringG = new T.RingGeometry(.86, 1, 56); ringG.rotateX(-Math.PI / 2); const discG = new T.CircleGeometry(1, 40); discG.rotateX(-Math.PI / 2); const arcG = new T.RingGeometry(.45, 1, 28, 1, -1.05, 2.1); arcG.rotateX(-Math.PI / 2); arcG.scale(1, 1, 1);
  const flat = (geo, col, op = 1, add = true) => { const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: op, blending: add ? T.AdditiveBlending : T.NormalBlending, depthWrite: false, side: T.DoubleSide, fog: false })); m.renderOrder = 4; return m; };
  const Y = 26, shotM = {
    bubble: () => { const o = new T.Group(), b = new T.Mesh(G.ball(8, 14, 10), K.toon({ color: '#bff4ff', transparent: true, opacity: .55, roughness: .05, emissive: '#4fc8ff', emissiveIntensity: .7 })); o.add(b, glow('#8fe8ff', 34, .55)); return o; },
    none: () => { const o = new T.Group(); o.add(new T.Mesh(G.ball(5.5, 10, 8), new T.MeshBasicMaterial({ color: '#ffe3c2' })), glow('#ffd9a8', 24, .5)); return o; },
    urchin: () => { const o = new T.Group(), m = new T.Mesh(G.cone(3.2, 26, 7), new T.MeshBasicMaterial({ color: '#ecd0ff' })); m.rotation.z = -Math.PI / 2; o.add(m, glow('#c77dff', 34, .6)); return o; },
    lance: () => { const o = new T.Group(), m = new T.Mesh(G.cone(7, 62, 10), new T.MeshBasicMaterial({ color: '#ffffff' })), tr = new T.Mesh(G.cone(11, 170, 10), new T.MeshBasicMaterial({ color: '#7fdcff', transparent: true, opacity: .38, blending: T.AdditiveBlending, depthWrite: false })); m.rotation.z = -Math.PI / 2; tr.rotation.z = Math.PI / 2; tr.position.x = -90; o.add(m, tr, glow('#a8ecff', 90, .75)); return o; },
    torp: () => { const o = K.item('torp', 4); o.scale.setScalar(.95); o.add(glow('#e8ff7a', 80, .6)); return o; },
    star: () => { const o = new T.Group(), s = K.item('star', 4); s.position.x = -14 * 1.15; s.scale.setScalar(1.15); const spin = new T.Group(); spin.add(s); o.add(spin, glow('#ffc86a', 74, .55)); o.userData.spin = spin; return o; },
  };

  function startArena(msg, roster) {
    endArena(); mode = 'arena'; const L = LOOK[msg.map] || LOOK.reef, sc = new T.Scene(), rnd = Math.random; A = { sc, L, msg, map: msg.layout, corals: msg.layout.corals, info: new Map(), snaps: [], texts: [], from: new Map(), fx: [], shots: new Map(), fields: new Map(), krill: new Map(), vents: [], jellies: [], me: null, flash: new Map(), cx: 0, cz: 0, T: 0 };
    sc.background = new T.Color(L.fog); sc.fog = new T.Fog(L.fog, 1700, 3600); uni.uRim.value.set(L.rim); uni.uRimPow.value = L.rimP; uni.uCaustic.value = L.caustic;
    sc.add(new T.HemisphereLight('#ffffff', L.ground, 1.5)); const sun = A.sun = new T.DirectionalLight(L.sun, 2.2); sun.castShadow = quality > 0; sun.shadow.mapSize.set(quality > 1 ? 2048 : 1024, quality > 1 ? 2048 : 1024); Object.assign(sun.shadow.camera, { left: -900, right: 900, top: 700, bottom: -700, near: 100, far: 2400 }); sun.shadow.bias = -.0006; sun.shadow.normalBias = 1.5; sc.add(sun, sun.target); const rim = new T.DirectionalLight(L.rim, .35); rim.position.set(.4, .5, -1); sc.add(rim); gl.shadowMap.autoUpdate = true;
    if (msg.map === 'abyss') { A.lamp = new T.PointLight('#bfe8ff', 1.4, 520, .6); sc.add(A.lamp); }
    // seabed: flat inside, rising into a rough rim
    const N = 128, RR = [0, .12, .24, .36, .48, .6, .72, .84, .95, 1, 1.03, 1.08, 1.14, 1.22, 1.34, 1.55, 1.9, 2.5], pos = [], idx = []; const hgt = (x, z) => { const d = Math.hypot(x, z) / S.R, w = Math.sin(x * .013 + 2) * Math.cos(z * .017) * 3; return d < 1 ? w * .7 - 1.5 : w + Math.min(1, (d - 1) / .24) ** .8 * 150 * (.75 + .35 * Math.sin(Math.atan2(z, x) * 9) + .15 * Math.sin(Math.atan2(z, x) * 23)) + Math.max(0, d - 1.24) * 60; };
    RR.forEach((r, i) => { for (let k = 0; k <= N; k++) { const a = k / N * TAU, x = Math.cos(a) * r * S.R, z = Math.sin(a) * r * S.R; pos.push(x, hgt(x, z), z); if (i && k < N) { const p = (i - 1) * (N + 1) + k, q = i * (N + 1) + k; idx.push(p, p + 1, q, p + 1, q + 1, q); } } });
    const fg = new T.BufferGeometry(); fg.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); fg.setIndex(idx); fg.computeVertexNormals(); if (fg.attributes.normal.getY(200) < 0) { fg.setIndex(idx.map((v, i) => idx[i - i % 3 + [0, 2, 1][i % 3]])); fg.computeVertexNormals(); }
    A.floorU = { uD: { value: new T.Color(L.fog).lerp(new T.Color(L.rock), .5) }, uA: { value: new T.Color(L.sand[0]) }, uB: { value: new T.Color(L.sand[1]) }, uC: { value: new T.Color(L.sand[2]) }, uZone: { value: S.R }, uR: { value: S.R } }; const floor = new T.Mesh(fg, wet(new T.MeshLambertMaterial({ color: '#ffffff' }), { floor: A.floorU, rim: 0 })); floor.receiveShadow = true; sc.add(floor);
    A.hgt = hgt;
    // scenery nobody bumps into
    const o = new T.Object3D(), many = (geo, mat, n, put, shadow) => { const m = new T.InstancedMesh(geo, mat, n); let k = 0; for (let i = 0; i < n; i++) if (put(i) !== false) { o.updateMatrix(); m.setMatrixAt(k, o.matrix); m.setColorAt(k++, new T.Color(put.col || '#ffffff')); } m.count = k; m.castShadow = !!shadow; m.receiveShadow = true; m.frustumCulled = false; sc.add(m); if (shadow) { const l = new T.InstancedMesh(geo, K.INK, k); l.instanceMatrix = m.instanceMatrix; l.frustumCulled = false; sc.add(l); } return m; };
    const clear = (x, z, r) => A.corals.every(q => Maps.gapTo(q, x, z) > r) && !(A.map.vents || []).some(v => Math.hypot(v.x - x, v.y - z) < v.r + r);
    const rockG = K.lump(40, 1, .2, rnd); const putRock = i => { const inner = i < 84, a = (inner ? i / 84 : (i - 84) / 40) * TAU + rnd() * .02, s = inner ? 1.15 + rnd() * .35 : 1.2 + rnd() * .9, d = S.R + (inner ? 24 + s * 16 : 100 + rnd() * 20); o.position.set(Math.cos(a) * d, inner ? 16 : 50, Math.sin(a) * d); o.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6); o.scale.set(s, s * .85, s); putRock.col = tint(L.rock, rnd() * .3 - .2); }; many(rockG, wet(K.toon({ roughness: .9, flatShading: true })), 124, putRock, true);
    const putPeb = () => { const a = rnd() * TAU, d = Math.sqrt(rnd()) * S.R * .98, s = .1 + rnd() * .22; o.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); o.rotation.set(rnd() * 6, rnd() * 6, 0); o.scale.set(s, s * .6, s); putPeb.col = tint(L.rock, rnd() * .5 - .1); if (!clear(o.position.x, o.position.z, 0)) return false; }; many(rockG, wet(K.toon({ roughness: .9, flatShading: true })), 60, putPeb);
    const blade = K.merge([0, 1, 2, 3, 4, 5, 6].map(i => [G.ball(5, 7, 6), tint('#ffffff', -.12 * (i % 3)), [Math.cos(i * 2.4) * 8, 17 + (i % 3) * 6, Math.sin(i * 2.4) * 8], [Math.sin(i) * .3, i, Math.cos(i) * .3], [.85, 4 + (i % 3) * 1.2, .3]])), swayM = wet(K.toon({ vertexColors: true, roughness: .8, side: T.DoubleSide }), { sway: .16 });
    const putGrass = i => { const rimSide = i % 3 === 0, a = rnd() * TAU, d = rimSide ? S.R + 20 + rnd() * 130 : Math.sqrt(rnd()) * S.R * .96, s = (rimSide ? 1.4 : .55) + rnd() * .6; o.position.set(Math.cos(a) * d, rimSide ? hgt(Math.cos(a) * d, Math.sin(a) * d) - 4 : -2, Math.sin(a) * d); o.rotation.set(0, rnd() * 6, 0); o.scale.set(s, s * (.8 + rnd() * .5), s); putGrass.col = tint(L.grass[i % 3 ? (rnd() * 3) | 0 : 0], rnd() * .2 - .1); if (!rimSide && !clear(o.position.x, o.position.z, 6)) return false; }; many(blade, swayM, 110, putGrass);
    const kelpG = K.merge([[G.tube(Array.from({ length: 9 }, (_, i) => [Math.sin(i * 1.3) * 2, i * 24, Math.cos(i * 1.3) * 2]), 2.4, 20, 5), '#c9f0cf'], ...Array.from({ length: 9 }, (_, i) => [G.ball(9, 9, 6), i % 2 ? '#ffffff' : '#d9ffe0', [Math.sin(i * 1.3) * 7, 12 + i * 21, Math.cos(i * 1.3) * 4], [.2, i * 1.1, Math.sin(i * 1.3) * .7], [1.1, 1.5, .28]])]), putKelp = () => { const a = rnd() * TAU, d = S.R + 70 + rnd() * 210; if (Math.sin(a) > .45) return false; const s = .7 + rnd() * .7; o.position.set(Math.cos(a) * d, hgt(Math.cos(a) * d, Math.sin(a) * d) - 8, Math.sin(a) * d); o.rotation.set(0, rnd() * 6, 0); o.scale.setScalar(s); putKelp.col = tint(L.grass[0], rnd() * .2 - .15); }; many(kelpG, wet(K.toon({ vertexColors: true, roughness: .7, side: T.DoubleSide }), { sway: .13 }), 90, putKelp);
    // the near side is only planted for shift lock, because from above it would hide the fight
    const putNear = i => { const a = .4 + (i / 44) * 2.35 + rnd() * .04, d = S.R + 110 + rnd() * 170; o.position.set(Math.cos(a) * d, hgt(Math.cos(a) * d, Math.sin(a) * d) - 8, Math.sin(a) * d); o.rotation.set(0, rnd() * 6, 0); o.scale.setScalar(.7 + rnd() * .7); putNear.col = tint(L.grass[0], rnd() * .2 - .15); }; A.behind = many(kelpG, wet(K.toon({ vertexColors: true, roughness: .7, side: T.DoubleSide }), { sway: .13 }), 44, putNear);
    for (let i = 0; i < 11; i++) { const a = i / 11 * TAU + rnd() * .3, d = S.R + 150 + rnd() * 80, big = prop({ kind: { reef: ['coral', 'tube', 'brain'], wreck: ['rock', 'crate', 'rock'], vents: ['basalt'], current: ['pillar', 'rock'], abyss: ['crystal', 'shroom'] }[msg.map || 'reef'][i % (msg.map === 'vents' ? 1 : msg.map === 'current' || msg.map === 'abyss' ? 2 : 3)], r: 60 + rnd() * 50, x: 1, y: 0 }, rnd); if (Math.sin(a) > .6) continue; big.position.set(Math.cos(a) * d, hgt(Math.cos(a) * d, Math.sin(a) * d) - 12, Math.sin(a) * d); big.rotation.y = rnd() * 6; sc.add(big); }
    if (msg.map === 'reef') for (let i = 0; i < 14; i++) { const a = rnd() * TAU, d = rnd() * S.R * .9, s = K.item('star', (i % 4) + 1); s.position.set(Math.cos(a) * d - 14 * .8, 1, Math.sin(a) * d); s.scale.set(.8, .4, .8); sc.add(s); }
    A.corals.forEach(q => { const p = prop(q, rnd); fit(p, q); p.position.set(q.x, 0, q.y); if (q.kind !== 'hull') p.rotation.y = rnd() * 6; sc.add(p); q.model = p; });
    for (const v of A.map.vents || []) { const g = new T.Group(); g.position.set(v.x, 0, v.y); const lip = mesh(Array.from({ length: 13 }, (_, i) => { const a = i / 13 * TAU; return [K.lump(15 + (i % 3) * 5, 1, .2, rnd), tint('#4a4050', (i % 4) * .06), [Math.cos(a) * (v.r + 4), 1, Math.sin(a) * (v.r + 4)], [0, 0, 0], [1, .55, 1]]; }), K.FLAT); const hot = flat(discG, '#ff6a1f', .2), core = flat(discG, '#ffd98a', 0); hot.scale.set(v.r, 1, v.r); hot.position.y = 2; core.scale.set(v.r * .55, 1, v.r * .55); core.position.y = 3; const cg = G.cyl(v.r * .92, v.r * .7, 230, 28, true), cc = []; for (let i = 0; i < cg.attributes.position.count; i++) { const k = cg.attributes.position.getY(i) > 0 ? 0 : 1; cc.push(k, k, k); } cg.setAttribute('color', new T.Float32BufferAttribute(cc, 3)); const col = new T.Mesh(cg, new T.MeshBasicMaterial({ vertexColors: true, color: '#ff8a3a', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })); col.position.y = 115; g.add(lip, hot, core, col); sc.add(g); A.vents.push({ v, hot, core, col }); }
    (A.map.jellies || []).forEach((j, i) => { const m = K.jelly(['#8fd8ff', '#ff9ad5', '#a6ffcf'][i % 3], j.r), pool = flat(discG, ['#2f8fd0', '#c04a90', '#30b080'][i % 3], .2); pool.material.map = null; pool.scale.set(150, 1, 150); sc.add(m); const s = glow(['#5fc0ff', '#ff7ac5', '#6fffb5'][i % 3], 380, .2); sc.add(s); A.jellies.push({ j, m, s }); });
    A.hot = new Sparks(sc, 900, true); A.fog = new Sparks(sc, 260, false);
    // the closing wall of bad water
    A.wall = new T.Mesh(new T.CylinderGeometry(1, 1, 1, 90, 1, true), new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { t: uni.uTime }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: `varying vec2 u;uniform float t;${K.NOISE}void main(){float n=vn(vec2(u.x*70.,u.y*3.-t*1.2))*vn(vec2(u.x*31.+t*.3,u.y*2.+t*.5));gl_FragColor=vec4(vec3(1.,.16,.42)*(n*1.6+.25),pow(1.-u.y,1.7)*.75);}` })); A.wall.renderOrder = 5; sc.add(A.wall);
    for (const k of msg.kits) { const p = roster.find(q => q.id === k.id) || { name: '?', color: '#ffffff' }; A.info.set(k.id, { ...p, kit: k.kit, speed: k.speed }); dress(k.id); }
    A.selfRing = flat(ringG, '#ffffff', .5); A.selfRing.scale.setScalar(44); A.selfRing.position.y = 2; A.selfRing.visible = false; sc.add(A.selfRing); A.aimer = flat(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(.5, 0, 0), '#ffffff', .13); A.aimer.scale.set(170, 1, 4); sc.add(A.aimer);
  }
  /* Make a round obstacle look exactly as wide as it is, so you stop where it seems you should. */
  function fit(p, q) {
    if (q.hx != null) return; const d = []; p.updateMatrixWorld(true); const v = new T.Vector3();
    p.traverse(m => { if (!m.isMesh) return; const a = m.geometry.attributes.position; for (let i = 0; i < a.count; i += 3) { v.fromBufferAttribute(a, i).applyMatrix4(m.matrixWorld); if (v.y > 0 && v.y < 70) d.push(Math.hypot(v.x, v.z)); } });
    d.sort((a, b) => a - b); const k = q.r * 1.02 / (d[Math.floor(d.length * .95)] || q.r); p.scale.set(k, 1, k);
  }
  function dress(id, kit, speed) { const i = A && A.info.get(id); if (!i) return; if (kit) { i.kit = kit; i.speed = speed; } const oldM = A.krill.get(id); if (oldM) { A.sc.remove(oldM.m); oldM.m.userData.main.dispose(); } const m = K.krill(i.color, i.kit), bub = new T.Mesh(G.ball(46, 22, 16), wet(K.toon({ color: '#ffe27a', transparent: true, opacity: .22, emissive: '#ffcf4a', emissiveIntensity: .5, depthWrite: false }), { rim: 4 })); m.scale.setScalar(1.12); bub.visible = false; A.sc.add(m, bub); if (oldM) A.sc.remove(oldM.bub); A.krill.set(id, { m, bub, aim: 0, tilt: 0 }); }
  function endArena() { if (!A) return; A.sc.traverse(o => { if (o.geometry && o.isMesh && o.geometry !== ringG && o.geometry !== discG && o.geometry !== arcG) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); A.hot.g.dispose(); A.fog.g.dispose(); if (A.sun.shadow.map) A.sun.shadow.map.dispose(); gl.renderLists.dispose(); A = null; c.clearRect(0, 0, W, H); setCrew.key = null; }

  function snap(m) {
    if (!A) return; m.at = performance.now() / 1000; m.by = new Map(m.p.map(p => [p[0], p])); A.snaps.push(m); if (A.snaps.length > 12) A.snaps.shift();
    const mine = m.by.get(me); if (mine && !A.me) { A.me = { x: mine[1], y: mine[2], vx: 0, vy: 0 }; A.cx = A.me.x * .6; A.cz = A.me.y * .6; } m.e.forEach(event);
  }
  const fx = (m, life, step) => { m.userData.fx = 1; A.sc.add(m); A.fx.push({ m, life, max: life, step }); };
  const ring = (x, y, r, col, life = .35, op = .9, from = .35) => { const m = flat(ringG, col, op); m.position.set(x, 8, y); fx(m, life, f => { const s = r * (from + (1 - from) * (1 - (1 - f) ** 3)); m.scale.set(s, 1, s); m.material.opacity = op * (1 - f); }); };
  const flashAt = (x, y, col, size, life = .25, h = Y) => { const s = glow(col, size, 1); s.position.set(x, h, y); s.renderOrder = 6; fx(s, life, f => { s.material.opacity = 1 - f; const k = size * (.7 + f * .6); s.scale.set(k, k, 1); }); };
  function bolt(x, y, x2, y2, h2 = Y, h1 = Y, wide = 7) { // a crackling ribbon
    const pts = [], n = 9, L = Math.hypot(x2 - x, y2 - y, h2 - h1) || 1, nx = -(y2 - y) / L || .7, ny = (x2 - x) / L || .7; for (let k = 0; k <= n; k++) { const f = k / n, j = k % n ? (Math.random() - .5) * Math.min(46, L * .2) : 0; pts.push([x + (x2 - x) * f + nx * j, h1 + (h2 - h1) * f + (k % n ? Math.random() * 12 - 6 : 0), y + (y2 - y) * f + ny * j]); }
    for (const [w, col, op] of [[wide * 2.4, '#4fb8ff', .5], [wide * .7, '#ffffff', 1]]) { const v = [], ix = []; pts.forEach((p, k) => { v.push(p[0] + nx * w, p[1], p[2] + ny * w, p[0] - nx * w, p[1], p[2] - ny * w); if (k) ix.push(k * 2 - 2, k * 2 - 1, k * 2, k * 2 - 1, k * 2 + 1, k * 2); }); const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(v, 3)); g.setIndex(ix); const m = flat(g, col, op); fx(m, .16, f => { m.material.opacity = op * (1 - f); }); }
  }
  /* A damage number. When it's us getting hurt, it says what did it and points at who. */
  function label(x, y, amt, id, crit, how, src) {
    const n = Math.max(1, Math.round(amt)), mine = id === me, name = mine ? Gear.howName(how) : '', key = mine + how + src, old = A.texts.find(q => q.key === key && q.life > .45);
    if (old && mine) { old.n += n; old.s = `-${old.n} ${name}`; old.life = 1.1; } // one running total, not a pile of numbers
    else A.texts.push({ key, n, x: x + (mine ? 0 : Math.random() * 24 - 12), z: y, h: (mine ? 104 : 60) + (mine ? A.texts.filter(q => q.mine).length * 30 : 0), s: mine ? `-${n} ${name}` : String(n), col: mine ? '#ff7a7a' : crit ? '#ffe27a' : '#fff', big: crit && !mine, mine, life: mine ? 1.1 : .85 });
    if (mine && src && src !== me) A.from.set(src, 1);
  }
  /* The nearest direction with a rival in it, for thumbs, which can't aim as finely as a mouse. */
  function assist(aim) {
    if (!A || !A.me || !A.snaps.length) return aim; let best = null, bs = .5;
    for (const q of A.snaps[A.snaps.length - 1].p) { if (q[0] === me || q[10] & 98) continue; const dx = q[1] - A.me.x, dy = q[2] - A.me.y, d = Math.hypot(dx, dy), off = Math.abs(S.wrap(Math.atan2(dy, dx) - aim)); if (d < 620 && off + d / 4000 < bs) { bs = off + d / 4000; best = Math.atan2(dy, dx); } }
    return best == null ? aim : aim + S.wrap(best - aim) * .8;
  }
  function event(e) {
    const [k, x, y] = e, snd = root.KrillSound, near = A.me ? Math.max(0, 1 - Math.hypot(x - A.me.x, y - A.me.y) / 900) : .4, col = id => (A.info.get(id) || { color: '#ffffff' }).color, H1 = A.hot, F1 = A.fog;
    if (k === 'hit') { const [, , , amt, id, src, crit, how] = e; A.flash.set(id, t + .1); H1.burst(x, Y, y, crit ? 16 : 8, crit ? '#ffe27a' : '#ffffff', 330, 11, .4); H1.burst(x, Y, y, 6, col(id), 240, 15, .55); if (crit) flashAt(x, y, '#ffe27a', 130, .18); if (id === me || src === me) label(x, y, amt, id, crit, how, src); if (id === me) { hurtFlash = Math.min(.5, hurtFlash + amt / 160); shake = Math.min(12, shake + amt / 5); } snd.play(id === me ? 'ouch' : 'hit', src === me || id === me ? 1 : near * .5); }
    else if (k === 'tick') { const [, , , amt, id, src, how] = e; if (id === me || src === me) label(x, y, amt, id, 0, how, src); if (id === me) { hurtFlash = Math.min(.4, hurtFlash + .12); snd.play('ouch', .5); } }
    else if (k === 'pop') H1.burst(x, Y, y, 5, '#bff4ff', 130, 9, .35);
    else if (k === 'block') { ring(x, y, 62, '#ffe27a', .25); H1.burst(x, Y, y, 10, '#ffe27a', 240, 10, .3); snd.play('block', near); }
    else if (k === 'boom') { ring(x, y, e[3] * 1.12, '#ffb84d', .4, .6); ring(x, y, e[3] * .7, '#ffffff', .3); flashAt(x, y, '#ffcf80', e[3] * 4.2, .32, 40); H1.burst(x, Y, y, 46, '#ff9a3d', 620, 26, .7); H1.burst(x, Y, y, 20, '#fff0b0', 400, 16, .5); for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, v = 120 + Math.random() * 130; F1.add(x, Y, y, Math.cos(a) * v, 60 + Math.random() * 60, Math.sin(a) * v, 80, 1.1, '#3a3f4a', 3, .8); } shake = Math.min(13, shake + 8 * near); snd.play('boom', near); }
    else if (k === 'swipe') { const m = flat(arcG, '#ffffff', .85); m.position.set(x, Y, y); m.rotation.y = -e[3]; const o = A.krill.get(e[4]); if (o) o.m.userData.kick = 1; fx(m, .2, f => { const s = 128 * (.6 + .4 * Math.min(1, f * 2)); m.scale.set(s, 1, s); m.material.opacity = .8 * (1 - f) ** 1.5; m.rotation.y = -e[3] + (.5 - f) * .7; }); for (let i = 0; i < 9; i++) { const a = e[3] + (i / 8 - .5) * 2; H1.add(x + Math.cos(a) * 105, Y, y + Math.sin(a) * 105, Math.cos(a) * 190, 20, Math.sin(a) * 190, 13, .3, '#d5f6ff'); } snd.play('swipe', near); }
    else if (k === 'zap') { bolt(x, y, e[3], e[4]); flashAt(e[3], e[4], '#8fe3ff', 100, .14); H1.burst(e[3], Y, e[4], 4, '#c9f6ff', 230, 10, .3); snd.play('zap', near * .6); }
    else if (k === 'bolt') { bolt(x + 30, y - 40, x, y, 4, 620, 13); flashAt(x, y, '#bfeaff', 420, .3, 40); ring(x, y, 155, '#8fe3ff', .4); H1.burst(x, 14, y, 26, '#c9f6ff', 420, 15, .5); snd.play('boom', near * .7); shake = Math.min(12, shake + 4 * near); }
    else if (k === 'shot') { flashAt(x, y, { urchin: '#d59bff', lance: '#a8ecff', torp: '#ffc86a', star: '#ffc86a' }[e[3]] || '#bff4ff', 62, .1); snd.play(e[3] === 'torp' || e[3] === 'lance' ? 'heavy' : 'shot', near * .5); }
    else if (k === 'dash') { for (let i = 0; i < 16; i++) H1.add(x + Math.random() * 30 - 15, Y + Math.random() * 20 - 10, y + Math.random() * 30 - 15, Math.random() * 90 - 45, Math.random() * 60, Math.random() * 90 - 45, 8 + Math.random() * 12, .7, '#d5fbff'); ring(x, y, 60, '#d5fbff', .3, .5); snd.play('dash', e[3] === me ? .8 : near * .3); }
    else if (k === 'ram') { ring(x, y, 80, '#66f0c0', .3); H1.burst(x, Y, y, 20, '#66f0c0', 420, 16, .5); snd.play('hit', near); }
    else if (k === 'sting') { ring(x, y, 60, '#ff9ad5', .3); H1.burst(x, Y, y, 16, '#ff9ad5', 260, 13, .5); snd.play('zap', near); }
    else if (k === 'cast') { const id = e[3], q = { ink: '#7a4fe0', kelp: '#7dff9b', shock: '#8fe3ff', puff: '#ffe27a', whirl: '#6fd8ff', mine: '#ffb84d' }[id] || '#ffffff'; ring(x, y, id === 'shock' ? 212 : 76, q, id === 'shock' ? .5 : .4); if (id === 'shock') { ring(x, y, 150, '#ffffff', .35); flashAt(x, y, q, 360, .3); } if (id === 'ink') for (let i = 0; i < 34; i++) { const a = Math.random() * TAU, v = Math.random() * 230; F1.add(x, Y + Math.random() * 20, y, Math.cos(a) * v, 20 + Math.random() * 40, Math.sin(a) * v, 90, 1.7, i % 3 ? '#160c26' : '#33205c', 2.5, 1); } if (id === 'kelp') for (let i = 0; i < 22; i++) H1.add(x + Math.random() * 60 - 30, 8, y + Math.random() * 60 - 30, 0, 70 + Math.random() * 80, 0, 13, .9, '#7dff9b', 1); snd.play('cast', near); }
    else if (k === 'kill') { flashAt(x, y, '#ffffff', 330, .22); ring(x, y, 150, col(e[3]), .6); H1.burst(x, Y, y, 60, col(e[3]), 520, 24, 1); H1.burst(x, Y, y, 24, '#ffffff', 340, 12, .7); for (let i = 0; i < 14; i++) H1.add(x + Math.random() * 60 - 30, Y, y + Math.random() * 60 - 30, 0, 90 + Math.random() * 130, 0, 14, 1.6, '#d5fbff', .8); shake = Math.min(14, shake + 9 * near); snd.play('kill', Math.max(.5, near)); if (root.onKrillKill) root.onKrillKill(e[3], e[4], e[5], e[6]); }
    else if (k === 'spawn') { ring(x, y, 80, '#e9fff4', .6); for (let i = 0; i < 26; i++) { const a = i / 26 * TAU; H1.add(x + Math.cos(a) * 34, 4, y + Math.sin(a) * 34, 0, 160 + Math.random() * 60, 0, 12, .8, '#c9fbff', 1.5); } }
  }

  /* Shift lock: the camera sits behind our krill, and comes closer if something is in the way. */
  const view = { k: 0, d: 330, look: new T.Vector3(), pos: new T.Vector3(), a: new T.Vector3(), b: new T.Vector3() };
  function chase(m, L, dt) {
    const fx = Math.cos(L.yaw), fz = Math.sin(L.yaw), sx = m.x - fz * 34, sz = m.y + fx * 34, cp = Math.cos(L.pitch), sp = Math.sin(L.pitch), top = Y + 46; let d = 330;
    for (let k = 40; k <= 330; k += 15) {
      const x = sx - fx * cp * k, z = sz - fz * cp * k, h = top + sp * k, out = Math.hypot(x, z) > S.R;
      if ((out && h < A.hgt(x, z) + 62) || A.corals.some(o => !o.gone && h < (o.hx != null ? 104 : o.r * 1.9 + 14) && Maps.gapTo(o, x, z) < 14)) { d = Math.max(60, k - 20); break; }
    }
    view.d += (d - view.d) * (d < view.d ? 1 - Math.exp(-22 * dt) : 1 - Math.exp(-4 * dt));
    view.a.set(sx - fx * cp * view.d, top + sp * view.d, sz - fz * cp * view.d); view.b.set(sx + fx * 60, top + 60 * -Math.tan(L.pitch), sz + fz * 60);
  }
  const lerpAngle = (a, b, f) => a + S.wrap(b - a) * f, P3 = new T.Vector3();
  const toScreen = (x, h, z) => { P3.set(x, h, z).project(cam); if (P3.z > 1) return [-9999, -9999]; return [(P3.x * .5 + .5) * W, (-P3.y * .5 + .5) * H]; };
  function drawArena(dt, input) {
    const now = performance.now() / 1000, n = A.snaps.length; if (!n) { gl.render(A.sc, cam); return; }
    // Draw slightly in the past so there is always a snapshot on each side to blend between.
    const at = now - .06; let i = n - 1; while (i > 0 && A.snaps[i].at > at) i--; const a = A.snaps[i], b = A.snaps[Math.min(n - 1, i + 1)], f = b === a ? 0 : Math.min(1, Math.max(0, (at - a.at) / (b.at - a.at))), last = A.snaps[n - 1];
    A.T = last.c > 0 ? 0 : last.T + Math.min(.1, now - last.at) * (last.c > 0 ? 0 : 1); A.corals.forEach((q, k) => { const g = last.k.includes(k); if (g !== !!q.gone) { q.gone = g; q.model.visible = !g; if (!g) ring(q.x, q.y, 70, '#ffe9b8', .4); } });
    const pos = q => { const o = a.by.get(q[0]) || q; return Math.hypot(o[1] - q[1], o[2] - q[2]) > 200 ? { x: q[1], y: q[2], aim: q[5] } : { x: o[1] + (q[1] - o[1]) * f, y: o[2] + (q[2] - o[2]) * f, aim: lerpAngle(o[5], q[5], f) }; };
    const mine = last.by.get(me); let focus = null;
    if (mine && !(mine[10] & 32)) {
      const m = A.me, fl = mine[10]; if (fl & 64) focus = m; else {
        if (Math.hypot(mine[1] - m.x, mine[2] - m.y) > 220) { m.x = mine[1]; m.y = mine[2]; m.vx = m.vy = 0; }
        // Predict our own movement so steering feels instant, and lean towards the host's version.
        if (last.c > 0 || fl & 24) { m.vx = mine[3]; m.vy = mine[4]; } else S.steer(m, input.x, input.y, A.info.get(me).speed * (fl & 2 ? 1.25 : 1), dt);
        const [cx, cy] = last.c > 0 ? [0, 0] : Maps.push(A.map, m.x, m.y, A.T); m.x += (m.vx + cx) * dt; m.y += (m.vy + cy) * dt; const lag = now - last.at, k = 1 - Math.exp(-(fl & 24 ? 25 : 7) * dt); m.x += (mine[1] + (mine[3] + cx) * lag - m.x) * k; m.y += (mine[2] + (mine[4] + cy) * lag - m.y) * k; S.collide(m, A.corals); focus = m; }
    } else { const live = last.p.filter(p => !(p[10] & 96)).sort((p, q) => q[8] - p[8] || q[9] - p[9])[0]; if (live) focus = pos(live); }
    if (focus) { const k = 1 - Math.exp(-7 * dt), ax = calm.matches || focus !== A.me ? 0 : 1; A.cx += (focus.x + ax * Math.cos(input.aim) * 46 - A.cx) * k; A.cz += (focus.y + ax * Math.sin(input.aim) * 34 - A.cz) * k; }
    shake *= Math.exp(-9 * dt); hurtFlash *= Math.exp(-4 * dt); const sh = calm.matches ? 0 : shake * 1.3, vis = Math.min(1150, Math.max(620, H / Math.max(.42, Math.sqrt(W * H / (1120 * 680))))), D = vis / 2 / Math.tan(18 * Math.PI / 180), intro = calm.matches ? 0 : Math.max(0, last.c - 1) / 2, dd = D * (1 + intro * .55), pitch = 1 - intro * .14;
    const L = input.lock, locked = L && L.on && focus && focus === A.me; view.k += ((locked ? 1 : 0) - view.k) * (calm.matches ? 1 : 1 - Math.exp(-9 * dt)); if (view.k < .002) view.k = 0; if (view.k > .998) view.k = 1; const e = view.k * view.k * (3 - 2 * view.k); if (L && A.me && view.k > 0) chase(A.me, L, dt);
    cam.fov = 36 + 24 * e; cam.far = 6000; view.pos.set(A.cx, Math.sin(pitch) * dd, A.cz + Math.cos(pitch) * dd).lerp(view.a, e); view.look.set(A.cx, 0, A.cz).lerp(view.b, e); cam.position.set(view.pos.x + (Math.random() - .5) * sh * (1 - e * .6), view.pos.y + (Math.random() - .5) * sh * (1 - e * .6), view.pos.z); cam.lookAt(view.look); const up = H > W ? H * .17 * e : 0; if (up) cam.setViewOffset(W, H, 0, up, W, H); else cam.clearViewOffset(); // on a phone held upright, keep our krill above the buttons
    A.sc.fog.near = 1500 - 1000 * e; A.sc.fog.far = 3100 - 1100 * e; A.behind.visible = e > .3; cam.updateProjectionMatrix(); cam.updateMatrixWorld(); A.sun.target.position.set(A.cx, 0, A.cz); A.sun.position.set(A.cx - 420, 1050, A.cz + 260 - 420);
    const z = a.z + (b.z - a.z) * f; A.floorU.uZone.value = Math.max(0, z); A.wall.visible = z < S.R - 1 && z > 1; A.wall.scale.set(z, 120, z); A.wall.position.y = 58;
    c.clearRect(0, 0, W, H); c.textAlign = 'center'; c.lineJoin = 'round'; const seen = new Set();
    for (const q of last.p) {
      const fl = q[10], self = q[0] === me, info = A.info.get(q[0]), kr = A.krill.get(q[0]); if (!kr) continue; kr.m.visible = kr.bub.visible = false; if (fl & 96 || (fl & 2 && !self)) continue; // inked: rivals simply can't see them
      const p = self && A.me ? { x: A.me.x, y: A.me.y, aim: input.aim } : pos(q), sp = Math.hypot(q[3], q[4]), m = kr.m, go = Math.min(1, sp / 260); seen.add(q[0]); m.visible = !(fl & 1) || Math.sin(t * 22) > -.4; m.position.set(p.x, Y + Math.sin(t * 3 + q[0]) * 2.5, p.y); const lean = Math.max(-1, Math.min(1, (q[3] * -Math.sin(p.aim) + q[4] * Math.cos(p.aim)) / 260)); kr.tilt += (lean * .5 - kr.tilt) * Math.min(1, dt * 8); m.rotation.set(kr.tilt, -p.aim, 0, 'YXZ'); m.userData.pose(t + q[0], go, (A.flash.get(q[0]) || 0) > t ? 1 : 0);
      if (fl & 2) m.visible = Math.sin(t * 30) > .1; if (fl & 4) { kr.bub.visible = true; kr.bub.position.copy(m.position); kr.bub.scale.setScalar(1 + Math.sin(t * 10) * .03); }
      if (fl & 16) for (let k = 0; k < 3; k++) A.hot.add(p.x + Math.random() * 30 - 15, Y, p.y + Math.random() * 30 - 15, 0, 20, 0, 26, .35, info.color); else if (go > .5 && Math.random() < dt * 9) A.hot.add(p.x - Math.cos(p.aim) * 30, Y, p.y - Math.sin(p.aim) * 30, 0, 50, 0, 9, .8, '#c9fbff', 1);
      if (fl & 8 && Math.random() < dt * 30) { const an = t * 8; A.hot.add(p.x + Math.cos(an) * 26, Y + 40, p.y + Math.sin(an) * 26, 0, 0, 0, 16, .4, '#ffe27a', 1); } if (fl & 128 && Math.random() < dt * 20) A.hot.add(p.x + Math.random() * 40 - 20, Y + 10, p.y + Math.random() * 40 - 20, 0, 60, 0, 15, .6, '#c77dff', 1);
      const [sx, sy] = toScreen(p.x, Y + 58, p.y), bw = self ? 78 : 66; c.fillStyle = 'rgba(4,22,31,.85)'; rr(sx - bw / 2 - 2, sy - 2, bw + 4, 11, 5.5); c.fill(); const hp = Math.max(0, Math.min(1, q[6] / q[7])); kr.lag = Math.max(hp, (kr.lag == null ? hp : kr.lag) - dt * .5); c.fillStyle = '#fff'; rr(sx - bw / 2, sy, bw * kr.lag, 7, 3.5); c.fill(); if (hp > 0) { c.fillStyle = self ? '#5df08a' : hp < .3 ? '#ffb13d' : '#ff6a5a'; rr(sx - bw / 2, sy, Math.max(5, bw * hp), 7, 3.5); c.fill(); }
      c.font = '700 14px Atkinson,sans-serif'; c.lineWidth = 4; c.strokeStyle = 'rgba(4,22,31,.8)'; c.strokeText(info.name, sx, sy - 7); c.fillStyle = '#fff'; c.fillText(info.name, sx, sy - 7);
      if (self) { A.selfRing.position.set(p.x, 3, p.y); A.selfRing.material.opacity = .45; A.aimer.position.set(p.x + Math.cos(p.aim) * 66, 4, p.y + Math.sin(p.aim) * 66); A.aimer.rotation.y = -p.aim; if (A.lamp) A.lamp.position.set(p.x, 130, p.y); }
    }
    A.selfRing.visible = A.aimer.visible = seen.has(me);
    if (e > .5 && seen.has(me)) { // crosshair
      const [x, y] = toScreen(A.me.x + Math.cos(input.aim) * 420, Y, A.me.y + Math.sin(input.aim) * 420);
      for (const [w, col] of [[5, 'rgba(4,22,31,.7)'], [2.5, '#fff']]) { c.strokeStyle = col; c.lineWidth = w; c.lineCap = 'round'; c.beginPath(); c.arc(x, y, 11, 0, TAU); for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x + i * 8, y + j * 8); c.lineTo(x + i * 17, y + j * 17); } c.stroke(); }
    }
    const lag = Math.min(.1, now - last.at), live = new Set();
    for (const s of last.s) { live.add(s[0]); let m = A.shots.get(s[0]); if (!m) { m = (shotM[s[1]] || shotM.none)(); A.shots.set(s[0], m); A.sc.add(m); } const x = s[2] + s[4] * lag, y = s[3] + s[5] * lag; m.position.set(x, Y, y); m.rotation.y = -Math.atan2(s[5], s[4]); if (m.userData.spin) { m.userData.spin.rotation.y = t * 17; if (Math.random() < .5) A.hot.add(x, Y, y, 0, 0, 0, 18, .35, '#ffc86a'); } if (s[1] === 'torp') { A.hot.add(x - s[4] * .05, Y, y - s[5] * .05, Math.random() * 30 - 15, 25, Math.random() * 30 - 15, 15, .7, Math.random() < .5 ? '#ffc86a' : '#d5fbff', 1); } if (s[1] === 'bubble' && Math.random() < .12) A.hot.add(x, Y, y, 0, 30, 0, 9, .4, '#c9fbff', 1); }
    for (const [id, m] of A.shots) if (!live.has(id)) { A.sc.remove(m); A.shots.delete(id); }
    const lf = new Set(); for (const [id, kind, x, y, age, own] of last.f) { lf.add(id); let m = A.fields.get(id); if (!m) { m = new T.Group(); if (kind === 'mine') { const it = K.item('mine', own === me ? 1 : 5), lamp = glow(own === me ? '#7dff9b' : '#ff5a5a', 80, .8), rg = flat(ringG, own === me ? '#7dff9b' : '#ff5a5a', .25); rg.scale.set(62, 1, 62); rg.position.y = -16; it.scale.setScalar(1.25); lamp.position.y = 18; m.add(it, lamp, rg); m.userData = { lamp }; m.position.set(x, 20, y); } else { const arms = new T.Group(); for (let k = 0; k < 5; k++) { const p = Array.from({ length: 12 }, (_, j) => { const an = j * .33 + k * TAU / 5, r = 14 + j * 15.5; return [Math.cos(an) * r, 6 + (11 - j) * -1 + j * j * .32, Math.sin(an) * r]; }), q = new T.Mesh(G.tube(p, 7, 30, 6), new T.MeshBasicMaterial({ color: k % 2 ? '#d5f8ff' : '#48b4ec', transparent: true, opacity: .8, depthWrite: false })); arms.add(q); } const dk = flat(discG, '#0a4a68', .6, false); dk.scale.set(185, 1, 185); dk.position.y = 1; m.add(arms, dk); m.userData = { arms }; m.position.set(x, 3, y); } A.fields.set(id, m); A.sc.add(m); }
      if (m.userData.arms) { m.userData.arms.rotation.y = -t * 6; const k = Math.min(1, age * 4); m.scale.set(k, 1, k); if (Math.random() < .7) { const an = Math.random() * TAU; A.hot.add(x + Math.cos(an) * 170, 20, y + Math.sin(an) * 170, -Math.cos(an) * 220 + Math.sin(an) * 200, 0, -Math.sin(an) * 220 - Math.cos(an) * 200, 13, .7, '#bff4ff', 0); } } else { m.userData.lamp.material.opacity = age > .7 && Math.sin(t * 10) > 0 ? .9 : .15; m.position.y = 20 + Math.sin(t * 2 + id) * 3; } }
    for (const [id, m] of A.fields) if (!lf.has(id)) { A.sc.remove(m); A.fields.delete(id); }
    for (const q of A.vents) { const h = Maps.ventAt(q.v, A.T), er = h >= 1; q.hot.material.opacity = .13 + (h ? .55 * h : 0) + (h && !er ? .16 * Math.sin(t * 22) : 0); q.core.material.opacity = er ? .6 : h * .35; q.col.material.opacity += ((er ? .34 : 0) - q.col.material.opacity) * Math.min(1, dt * 12); q.col.scale.set(1 + Math.sin(t * 30) * .04, 1, 1 + Math.cos(t * 27) * .04); const put = er ? 4 : Math.random() < .06 + h * .5 ? 1 : 0; for (let k = 0; k < put; k++) { const an = Math.random() * TAU, r = Math.random() * q.v.r * .85; A.hot.add(q.v.x + Math.cos(an) * r, 4, q.v.y + Math.sin(an) * r, 0, er ? 420 + Math.random() * 320 : 60 + Math.random() * 60, 0, er ? 30 : 11, er ? .6 : 1, ['#ffd27a', '#ff8a3a', '#ff5a2a'][k % 3], er ? 1.5 : .5); } if (er && Math.random() < .3) A.fog.add(q.v.x, 120, q.v.y, Math.random() * 60 - 30, 90, Math.random() * 60 - 30, 90, 1.2, '#4a3a44', 1, .8); }
    for (const q of A.jellies) { const p = Maps.jellyAt(q.j, A.T); q.m.position.set(p.x, 52 + Math.sin(t * 1.3 + q.j.a) * 6, p.y); q.m.userData.pose(t + q.j.a * 3); q.s.position.set(p.x, 12, p.y); }
    if (A.map.current && Math.random() < dt * 55) { const an = Math.random() * TAU, d = 90 + Math.random() * 780, x = Math.cos(an) * d, y = Math.sin(an) * d, [vx, vy] = Maps.push(A.map, x, y, A.T); for (let k = 0; k < 7; k++) A.hot.add(x + vx * k * .07, 12 + Math.random() * 3, y + vy * k * .07, vx * 1.7, 0, vy * 1.7, 13 - k, 1.5, '#e6fbff', 0); }
    if (Math.random() < dt * 26) A.hot.add(A.cx + (Math.random() - .5) * 1500, Math.random() * 160, A.cz + (Math.random() - .5) * 1100, Math.random() * 16 - 8, 14 + Math.random() * 16, Math.random() * 16 - 8, 6 + Math.random() * 9, 3.5, A.L.mote, 0);
    for (const e of A.fx) { e.life -= dt; if (e.life <= 0) { A.sc.remove(e.m); if (e.m.material) e.m.material.dispose(); } else e.step(1 - e.life / e.max); } A.fx = A.fx.filter(e => e.life > 0);
    A.hot.step(dt); A.fog.step(dt); gl.render(A.sc, cam);
    for (const x of A.texts) { x.life -= dt; x.h += 62 * dt; const [sx, sy] = toScreen(x.x, x.h, x.z), pop = 1 + Math.max(0, x.life - .7) * 3; c.globalAlpha = Math.max(0, Math.min(1, x.life * 2.5)); c.font = `${Math.round((x.big ? 31 : x.mine ? 19 : 21) * pop)}px Bowlby,sans-serif`;  c.strokeStyle = '#04161f'; c.lineWidth = 6; c.strokeText(x.s, sx, sy); c.fillStyle = x.col; c.fillText(x.s, sx, sy); } c.globalAlpha = 1; A.texts = A.texts.filter(x => x.life > 0);
    if (focus && mine && !(mine[10] & 96) && Math.hypot(focus.x, focus.y) > z) hurtFlash = Math.max(hurtFlash, .3 + .1 * Math.sin(t * 8));
    if (0) { const v = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .45, W / 2, H / 2, Math.max(W, H) * .72); v.addColorStop(0, 'rgba(0,10,20,0)'); v.addColorStop(1, 'rgba(0,20,38,.4)'); c.globalCompositeOperation = 'destination-over'; c.fillStyle = v; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'source-over'; }
    // wedges round our krill, pointing at whoever just hurt us
    if (focus === A.me && A.me) for (const [id, k] of A.from) {
      const q = last.by.get(id), left = k - dt * .8; if (left <= 0 || !q) { A.from.delete(id); continue; } A.from.set(id, left);
      const [x, y] = toScreen(A.me.x, Y, A.me.y), [x2, y2] = toScreen(q[1], Y, q[2]); if (x2 < -9000) continue; const an = Math.atan2(y2 - y, x2 - x);
      c.save(); c.globalAlpha = Math.min(1, left * 2); c.translate(x + Math.cos(an) * 92, y + Math.sin(an) * 92); c.rotate(an); c.beginPath(); c.moveTo(20, 0); c.lineTo(-8, -20); c.lineTo(-2, 0); c.lineTo(-8, 20); c.closePath(); c.lineWidth = 6; c.strokeStyle = '#0b2233'; c.stroke(); c.fillStyle = '#ff4d5e'; c.fill(); c.restore();
    }
    // name the things that hurt, when they are close
    if (A.me && last.c <= 0) { const tag = (x, h, y, s, col) => { if (Math.hypot(x - A.me.x, y - A.me.y) > 360) return; const [sx, sy] = toScreen(x, h, y); c.font = '16px Bowlby,sans-serif'; c.lineWidth = 5; c.strokeStyle = '#0b2233'; c.strokeText(s, sx, sy); c.fillStyle = col; c.fillText(s, sx, sy); };
      for (const v of A.vents) { const h = Maps.ventAt(v.v, A.T); if (h) tag(v.v.x, 40, v.v.y, h >= 1 ? 'Hot steam!' : 'About to blow', '#ffd27a'); }
      for (const q of A.jellies) { const p = Maps.jellyAt(q.j, A.T); tag(p.x, 120, p.y, 'Stings', '#ffb8e0'); } for (const q of A.corals) if (q.kind === 'keg' && !q.gone) tag(q.x, 110, q.y, 'Shoot to explode', '#ffb84d'); }
    if (hurtFlash > .02) { const v2 = c.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .35, W / 2, H / 2, Math.max(W, H) * .7); v2.addColorStop(0, 'rgba(255,40,80,0)'); v2.addColorStop(1, `rgba(255,40,80,${Math.min(.65, hurtFlash)})`); c.fillStyle = v2; c.fillRect(0, 0, W, H); }
  }
  function rr(x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

  /* Slower machines get fewer pixels, then no shadows, until it runs smoothly. */
  function pace(dt) { if (document.hidden || dt > .5) return; slow += dt; if (++frames < 75) return; const avg = slow / frames; frames = slow = 0; if (avg > 1 / 38 && quality > -1) { quality--; if (A && quality < 1) A.sun.castShadow = false; resize(); } }

  const ray = new T.Raycaster(), plane = new T.Plane(new T.Vector3(0, 1, 0), -Y), hitP = new T.Vector3();
  resize();
  root.KrillScene = {
    three: true,
    frame(dt, input) { t += dt; uni.uTime.value = t; pace(dt); if (mode === 'arena' && A) drawArena(dt, input); else drawSea(calm.matches ? Math.min(dt, .004) : dt); },
    set(m, d) { mode = m; if (d != null) goal = d; if (m !== 'arena') endArena(); },
    crew: setCrew, startArena, snap, dress, assist,
    /* The direction from our krill to a point on the screen, measured on the seabed. */
    aimAt(px, py) { if (!A || !A.me) return 0; ray.setFromCamera(new T.Vector2(px / W * 2 - 1, 1 - py / H * 2), cam); return ray.ray.intersectPlane(plane, hitP) ? Math.atan2(hitP.z - A.me.y, hitP.x - A.me.x) : 0; },
    stats: () => ({ quality, calls: gl.info.render.calls, tris: gl.info.render.triangles }),
  };
})(window);
