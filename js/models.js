/* Everything solid in the 3D view: krill, gear, shots, corals and wrecks, all built from simple shapes in code. */
(function (root) {
  const T = root.THREE; if (!T) return;
  const { TIERS } = root.KrillGear, TAU = Math.PI * 2;
  const uni = { uTime: { value: 0 }, uCaustic: { value: .5 }, uRim: { value: new T.Color('#3fb8d8') }, uRimPow: { value: .6 } };

  const NOISE = `
    float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
    float fbm(vec2 p){return vn(p)*.5+vn(p*2.1+7.)*.3+vn(p*4.3+3.)*.2;}
    float caustic(vec2 uv,float t){vec2 p=mod(uv*6.2832,6.2832)-250.;vec2 i=p;float c=1.;for(int n=0;n<4;n++){float tt=t*(1.-3.5/float(n+1));i=p+vec2(cos(tt-i.x)+sin(tt+i.y),sin(tt-i.y)+cos(tt+i.x));c+=1./length(vec2(p.x/(sin(i.x+tt)/.005),p.y/(cos(i.y+tt)/.005)));}c/=4.;c=1.17-pow(c,1.4);return clamp(pow(abs(c),8.),0.,1.);}`;

  /* Cartoon shading: every surface is either lit, half lit or in shade, with nothing in between. */
  const steps = new T.DataTexture(new Uint8Array(16), 4, 1); steps.magFilter = steps.minFilter = T.NearestFilter;
  { const d = steps.image.data; [118, 118, 205, 255].forEach((v, i) => { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }); steps.needsUpdate = true; }
  const toon = o => { const { roughness, metalness, flatShading, ...rest } = o; return new T.MeshToonMaterial({ gradientMap: steps, ...rest }); };
  /* The dark line round everything: the same shape again, slightly fatter, showing only its far side. */
  const INK = new T.MeshBasicMaterial({ color: '#0b2233', side: T.BackSide });
  INK.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSm;').replace('#include <project_vertex>', `#include <project_vertex>
      vec3 sn=aSm;
      #ifdef USE_INSTANCING
        sn=mat3(instanceMatrix)*sn;
      #endif
      mvPosition.xyz+=normalize(normalMatrix*sn+vec3(0.,0.,1e-5))*clamp(-mvPosition.z*.0021,.35,3.); gl_Position=projectionMatrix*mvPosition;`);
  };
  /* Normals averaged over every corner that shares a point, so outlines and rocks have no cracks. */
  function smooth(P, N) {
    const at = new Map(), n = P.length / 3, id = new Int32Array(n), sum = [], k = v => Math.max(0, Math.min(16383, Math.round(v * 8) + 8192));
    for (let i = 0; i < n; i++) { const key = (k(P[i * 3]) * 16384 + k(P[i * 3 + 1])) * 16384 + k(P[i * 3 + 2]); let j = at.get(key); if (j === undefined) { at.set(key, j = sum.length / 3); sum.push(0, 0, 0); } id[i] = j; for (let a = 0; a < 3; a++) sum[j * 3 + a] += N[i * 3 + a]; }
    const out = new Float32Array(P.length); for (let i = 0; i < n; i++) { const j = id[i] * 3, L = Math.hypot(sum[j], sum[j + 1], sum[j + 2]) || 1; for (let a = 0; a < 3; a++) out[i * 3 + a] = sum[j + a] / L; } return out;
  }
  const outline = m => { const o = new T.Mesh(m.geometry, INK); o.userData.ink = true; m.add(o); return m; };

  /* Adds moving light from the surface and a crisp bright edge to any lit material. */
  function wet(m, { sway = 0, floor = null, rim = 1 } = {}) {
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, uni, floor || {}); s.uniforms.uRimK = { value: rim };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;uniform float uTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>' + (sway ? `
          { vec3 o=vec3(0.);
          #ifdef USE_INSTANCING
            o=instanceMatrix[3].xyz;
          #endif
          float hh=max(0.,position.y); transformed.x+=sin(uTime*1.3+o.x*.02+hh*.05)*hh*${sway.toFixed(2)}; transformed.z+=cos(uTime*1.1+o.z*.02+hh*.04)*hh*${(sway * .6).toFixed(2)}; }` : ''))
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 wq=vec4(transformed,1.);
          #ifdef USE_INSTANCING
            wq=instanceMatrix*wq;
          #endif
          vWP=(modelMatrix*wq).xyz;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;uniform float uTime,uCaustic,uRimK,uRimPow;uniform vec3 uRim;' + NOISE + (floor ? 'uniform vec3 uA,uB,uC,uD;uniform float uZone,uR;' : ''))
        .replace('#include <color_fragment>', '#include <color_fragment>' + (floor ? `
          { float n=fbm(vWP.xz*.006),n2=fbm(vWP.xz*.03+9.),rip=sin(vWP.x*.05+vWP.z*.09+n*16.)*.5+.5; vec3 g=mix(uA,uB,smoothstep(.5,.515,n)); g=mix(g,uC,smoothstep(.66,.675,fbm(vWP.xz*.0045+9.))*.6); g*=1.-.05*smoothstep(.8,.86,rip); g=mix(g,uD,smoothstep(uR*1.05,uR*1.06,length(vWP.xz))); diffuseColor.rgb*=g; }` : ''))
        .replace('#include <opaque_fragment>', `
          { vec3 wn=inverseTransformDirection(normal,viewMatrix); float up=clamp(wn.y*.8+.2,0.,1.);
            outgoingLight+=diffuseColor.rgb*vec3(.8,1.,.95)*smoothstep(.3,.42,caustic(vWP.xz*.0032,uTime*.4))*uCaustic*.5*step(.6,up);
            float f=pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.6); outgoingLight+=uRim*smoothstep(.42,.5,f)*uRimPow*uRimK*.35; }` + (floor ? `
          { float d=length(vWP.xz); if(d<uR+4.){ float o=smoothstep(uZone-2.,uZone+14.,d); float w=vn(vWP.xz*.02+uTime*.6)*.6+.5;
            outgoingLight=mix(outgoingLight,outgoingLight*vec3(.7,.12,.25)+vec3(.32,.0,.1)*w,o*.85*step(uZone,uR-1.));
            float e=exp(-abs(d-uZone)*.09)*step(uZone,uR-1.); outgoingLight+=vec3(1.,.18,.42)*e*(.9+.4*sin(atan(vWP.z,vWP.x)*60.+uTime*4.)); } }` : '') + '\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => `wet${sway}${floor ? 'f' : ''}`;
    return m;
  }

  /* ---- small modelling kit ---- */
  const V = (x, y, z) => new T.Vector3(x, y, z);
  const G = {
    ball: (r, w = 18, h = 12) => new T.SphereGeometry(r, w, h), dome: (r, k = .5, w = 20, h = 8) => new T.SphereGeometry(r, w, h, 0, TAU, 0, Math.PI * k),
    cyl: (a, b, h, n = 12, open = false) => new T.CylinderGeometry(a, b, h, n, 1, open), cone: (r, h, n = 10) => new T.ConeGeometry(r, h, n), box: (x, y, z) => new T.BoxGeometry(x, y, z),
    ring: (r, t, n = 22, arc = TAU) => new T.TorusGeometry(r, t, 8, n, arc), cap: (r, l) => new T.CapsuleGeometry(r, l, 5, 12), ico: (r, d = 1) => new T.IcosahedronGeometry(r, d),
    tube: (pts, r, n = 20, k = 7) => new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => V(...p))), n, r, k),
    /* A bevelled cut-out from an SVG path, lying flat so it reads from above. */
    cut(d, depth = 4, bevel = 1.6) {
      const s = new T.Shape(), n = d.match(/[MLCZ]|-?[\d.]+/g); let i = 0; const f = () => +n[i++];
      while (i < n.length) { const c = n[i++]; if (c === 'M') s.moveTo(f(), f()); else if (c === 'L') s.lineTo(f(), f()); else if (c === 'C') s.bezierCurveTo(f(), f(), f(), f(), f(), f()); else if (c === 'Z') s.closePath(); }
      const g = new T.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 }); g.translate(0, 0, -depth / 2); g.rotateX(Math.PI / 2); return g;
    },
  };
  const M4 = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler();
  /* [geometry, colour, position, rotation, scale] parts become one mesh with coloured corners. */
  function merge(parts) {
    let n = 0; const gs = parts.map(([g, col, p = [0, 0, 0], r = [0, 0, 0], s = 1]) => {
      const q = g.index ? g.toNonIndexed() : g.clone(); M4.compose(V(...p), Q.setFromEuler(E.set(...r)), Array.isArray(s) ? V(...s) : V(s, s, s)); q.applyMatrix4(M4); n += q.attributes.position.count; return [q, new T.Color(col)];
    });
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
    for (const [g, c] of gs) { P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); for (let i = 0; i < g.attributes.position.count; i++) { C[(o + i) * 3] = c.r; C[(o + i) * 3 + 1] = c.g; C[(o + i) * 3 + 2] = c.b; } o += g.attributes.position.count; g.dispose(); }
    const out = new T.BufferGeometry(); out.setAttribute('aSm', new T.BufferAttribute(smooth(P, N), 3)); out.setAttribute('position', new T.BufferAttribute(P, 3)); out.setAttribute('normal', new T.BufferAttribute(N, 3)); out.setAttribute('color', new T.BufferAttribute(C, 3)); return out;
  }
  const solidMat = (o = {}) => wet(toon({ vertexColors: true, roughness: .42, metalness: .08, side: T.DoubleSide, ...o }));
  const SOLID = solidMat(), MATTE = solidMat({ roughness: .85, metalness: 0 }), FLAT = solidMat({ roughness: .8, flatShading: true }), GLOW = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const mesh = (parts, mat = SOLID, shadow = true) => { const m = new T.Mesh(merge(parts), mat); m.castShadow = shadow; m.receiveShadow = true; return mat === GLOW ? m : outline(m); };
  const tint = (c, f) => { const k = new T.Color(c); return '#' + (f < 0 ? k.lerp(new T.Color('#04121c'), -f) : k.lerp(new T.Color('#ffffff'), f)).getHexString(); };
  const spots = (n, r) => Array.from({ length: n }, (_, i) => { const y = 1 - (i + .5) / n * 2, a = i * 2.39996, q = Math.sqrt(1 - y * y); return [Math.cos(a) * q * r, y * r, Math.sin(a) * q * r]; });
  /* Cones standing out from a ball. */
  const quills = (n, r, len, w, col, keep = () => true, c = [0, 0, 0]) => spots(n, 1).filter(keep).map(d => { E.setFromQuaternion(Q.setFromUnitVectors(V(0, 1, 0), V(...d))); return [G.cone(w, len, 6), col, d.map((v, i) => v * (r + len / 2 - 1) + c[i]), [E.x, E.y, E.z]]; });
  const eyes = (x, y, z, r) => [-1, 1].flatMap(s => [[G.ball(r), '#ffffff', [x, y, z * s]], [G.ball(r * .62, 12, 8), '#0a1a24', [x + r * .55, y + r * .22, z * s + s * r * .1]], [G.ball(r * .2, 6, 5), '#ffffff', [x + r * 1.02, y + r * .62, z * s]]]);
  const STAR = Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU, r = i % 2 ? 7.5 : 17; return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(2)} ${(Math.sin(a) * r).toFixed(2)}`; }).join('') + 'Z';

  /* ---- the 26 pieces of gear. Each returns solid parts and, if it shines, glowing parts. ---- */
  const ITEM = {
    none: c => [[[G.cut('M0 -3 L10 -7 L15 -2 L9 -1 L15 2 L10 6 L0 3Z', 3, 1), c]]],
    claw: (c, d) => [[[G.cut('M-4 -3 C0 -16 14 -24 27 -20 C35 -17 39 -10 38 -5 C31 -11 20 -9 13 -1 C19 5 28 7 37 5 C33 14 18 17 6 11 C0 8 -3 6 -4 3Z', 7, 2.2), c], [G.cyl(4, 5, 12), d, [-8, 0, 0], [0, 0, Math.PI / 2]], ...[[22, -8.5], [28, -8.5], [21, 5], [27, 6.5]].map(([x, z]) => [G.cone(2, 6, 6), '#fff6e0', [x, 0, z], [z < 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0]]), [G.ball(2.4, 8, 6), tint(c, .5), [8, 6, -8]], [G.ball(1.8, 8, 6), tint(c, .5), [14, 6, -11]]]],
    bubble: (c, d) => [[[G.cyl(5, 6, 22), c, [6, 0, 0], [0, 0, -Math.PI / 2]], [G.cyl(9, 5, 9, 16), d, [21, 0, 0], [0, 0, -Math.PI / 2]], [G.ring(9, 1.8), '#ffe9b8', [25.5, 0, 0], [0, Math.PI / 2, 0]], [G.ball(7.5), '#bdf3ff', [4, 8, 0]], [G.ring(7.6, 1.3), '#ffe9b8', [4, 8, 0], [Math.PI / 2, 0, 0]], [G.cyl(2, 2.5, 9), d, [-2, -7, 0]]], [[G.ball(3), '#e9ffff', [26, 0, 0]], [G.ball(2, 8, 6), '#ffffff', [5, 10, 2]], [G.ball(1.4, 8, 6), '#ffffff', [2, 9, -2]]]],
    urchin: (c, d) => [[[G.ball(10), d, [13, 0, 0]], ...quills(46, 9, 15, 1.5, c, undefined, [13, 0, 0]), [G.cyl(2.5, 3, 12), '#8a5a3a', [-3, 0, 0], [0, 0, Math.PI / 2]]], [[G.ball(3, 8, 6), tint(c, .6), [13, 9, 0]]]],
    lance: (c, d) => [[[G.cone(5.5, 52, 14), c, [32, 0, 0], [0, 0, -Math.PI / 2]], ...[12, 22, 32, 42].map((x, i) => [G.ring(5 - i * .95, .9, 14), tint(c, .55), [x, 0, 0], [0, Math.PI / 2 - .35, 0]]), [G.cyl(11, 7, 5, 16), d, [5, 0, 0], [0, 0, -Math.PI / 2]], [G.cyl(2.8, 2.8, 16), '#8a5a3a', [-5, 0, 0], [0, 0, Math.PI / 2]], [G.ball(4), d, [-13, 0, 0]]], [[G.ball(2, 8, 6), '#ffffff', [57, 0, 0]]]],
    torp: (c, d) => [[[G.cap(9, 16), c, [12, 0, 0], [0, 0, Math.PI / 2]], [G.ball(8.8, 18, 12), '#fff1d6', [21, -1.5, 0], [0, 0, 0], [1, .8, .95]], ...[0, 1, 2, 3].map(i => [G.box(9, 9, 1.8), d, [-5, Math.sin(i * TAU / 4 + .78) * 9, Math.cos(i * TAU / 4 + .78) * 9], [-(i * TAU / 4 + .78), 0, .4]]), [G.tube([[10, 9, 0], [18, 20, 0], [30, 17, 0]], .9, 12, 5), d], ...eyes(20, 5.5, 5, 3.4), ...[-4, -1.4, 1.4, 4].map(z => [G.cone(1.2, 4, 5), '#ffffff', [28.5, 0, z], [Math.PI, 0, 0]])], [[G.ball(3.6, 10, 8), '#e8ff7a', [31, 16, 0]]]],
    eel: (c, d) => { const pts = [[-10, 0, 4], [0, 0, -7], [11, 0, 6], [22, 0, -4], [32, 1, 1]]; return [[[G.tube(pts, 4.6, 34, 9), c], [G.ball(6.6), c, [33, 1, 1], [0, 0, 0], [1.25, .8, 1]], [G.tube(pts.map(p => [p[0], p[1] + 3.6, p[2]]), 1.8, 34, 6), '#fff27a'], ...eyes(35, 4.5, 4, 2.6).map(p => (p[2] = [p[2][0], p[2][1], p[2][2] + 1], p)), [G.cone(4, 9), d, [-13, 0, 6], [0, .9, Math.PI / 2]]], [[G.cut('M0 0 L7 -4 L5 -1 L12 -4 L4 4 L6 1Z', .6, .3), '#c9f6ff', [6, 9, -9]], [G.cut('M0 0 L7 -4 L5 -1 L12 -4 L4 4 L6 1Z', .6, .3), '#c9f6ff', [20, 9, 9]]]]; },
    star: (c, d) => [[[G.cut(STAR, 5, 2.6), c, [14, 0, 0]], [G.ball(4.4, 12, 8), tint(c, .45), [14, 4.4, 0], [0, 0, 0], [1, .5, 1]], ...Array.from({ length: 5 }, (_, i) => [G.ball(1.7, 8, 6), tint(c, .6), [14 + Math.cos(i * TAU / 5) * 10, 5, Math.sin(i * TAU / 5) * 10]]), ...eyes(17.5, 5.5, 2.6, 1.9)]],

    ink: (c, d) => [[[G.ball(11), c, [0, 7, 0], [0, 0, 0], [1, 1.12, 1]], ...eyes(8.5, 7, 4.6, 3.2), ...Array.from({ length: 7 }, (_, i) => { const a = i / 7 * TAU, q = [Math.cos(a), Math.sin(a)]; return [G.tube([[q[0] * 6, 0, q[1] * 6], [q[0] * 12, -6, q[1] * 12], [q[0] * 17, -5, q[1] * 17], [q[0] * 19, -1, q[1] * 19]], 2.3, 12, 7), i % 2 ? c : d]; }), ...[[-12, 17, 8, 5], [-15, 11, -8, 6], [-9, 21, -6, 4.5]].map(([x, y, z, r]) => [G.ball(r), '#2a1a45', [x, y, z]])]],
    puff: (c, d) => [[[G.ball(14), c], [G.ball(13.4), '#fff4d8', [1.5, -2, 0], [0, 0, 0], [1, .9, 1]], ...quills(40, 13, 6, 1.6, tint(c, .55), p => p[0] < .75), ...eyes(11.5, 5, 6.2, 3.8), [G.ring(2.2, 1.1, 12), d, [14.6, -2, 0], [0, Math.PI / 2, 0]], ...[-1, 1].map(s => [G.ball(6, 10, 8), d, [-1, 0, 15 * s], [0, 0, 0], [1, .35, .8]]), [G.ball(6, 10, 8), d, [-17, 1, 0], [0, 0, 0], [.9, 1, .3]]]],
    whirl: (c, d) => [[...[17, 13.5, 10.4, 7.6, 5, 2.8].map((r, i) => [G.ring(r, 2.6 - i * .25, 26, TAU * .86), i % 2 ? tint(c, .5) : c, [Math.sin(i) * 1.5, 13 - i * 6, Math.cos(i) * 1.5], [Math.PI / 2, 0, i * 1.1]])], [[G.ball(2.2, 8, 6), '#ffffff', [12, 15, 9]], [G.ball(1.5, 8, 6), '#ffffff', [-13, 10, 5]], [G.ball(1.8, 8, 6), '#ffffff', [3, 17, -14]]]],
    mine: (c, d) => [[[G.ball(12), '#46545e'], [G.ring(12.2, 1.8, 28), c, [0, 0, 0], [Math.PI / 2, 0, 0]], ...spots(12, 1).map(p => { E.setFromQuaternion(Q.setFromUnitVectors(V(0, 1, 0), V(...p))); return [G.cyl(1.7, 2.6, 6, 8), c, p.map(v => v * 13.5), [E.x, E.y, E.z]]; }), [G.ring(3, 1, 12), '#aeb9bf', [0, 16, 0]]], [[G.ball(3.2, 10, 8), '#ff5a5a', [0, 11, 5]]]],
    kelp: (c, d) => [[...[[-7, -.45, 24], [0, 0, 31], [7, .45, 25]].map(([x, r, h], i) => [G.ball(6, 12, 10), i === 1 ? '#5fe08a' : '#36b46a', [x * 1.15, h * .32, i === 1 ? 2 : -1], [0, 0, -r], [.75, h / 14, .28]]), [G.cyl(9.5, 7, 12, 14), c, [0, -8, 0]], [G.ring(9.6, 1.4), tint(c, .5), [0, -2.5, 0], [Math.PI / 2, 0, 0]]], [[G.ball(1.8, 8, 6), '#eaffd0', [-9, 12, 4]], [G.ball(1.8, 8, 6), '#eaffd0', [8, 15, 4]]]],
    shock: (c, d) => [[[G.dome(9), d, [0, -8, 0]], [G.cyl(2, 2.4, 10), '#aeb9bf', [0, 0, 0]], [G.ball(5), c, [0, 6, 0]], ...[10, 15, 20].map((r, i) => [G.ring(r, 1.7 - i * .3, 30), i % 2 ? tint(c, .5) : c, [0, 6, 0], [Math.PI / 2 + .25, .2, 0]])], [[G.ball(3, 10, 8), '#e6fbff', [0, 10, 0]]]],

    barn: (c, d) => [[[G.cut('M0 -18 C8 -13 14 -13 17 -12 C18 4 11 14 0 20 C-11 14 -18 4 -17 -12 C-14 -13 -8 -13 0 -18Z', 5, 2.4), c, [0, 0, 0], [0, 0, 0]], [G.cut('M0 -12 C5 -9 9 -9 11 -8 C12 3 7 9 0 13 C-7 9 -12 3 -11 -8 C-9 -9 -5 -9 0 -12Z', 5, 1), d, [0, 1.6, 0]], ...[[0, -3, 5], [-6, 3, 4], [5, 4, 4.4], [6, -5, 3], [-5, -6, 3.2]].flatMap(([x, z, r]) => [[G.cyl(r * .55, r, r * 1.3, 9), '#efe6d2', [x, 7, z]], [G.cyl(r * .36, r * .36, .8, 8), '#33424a', [x, 7 + r * .66, z]]])]],
    lob: (c, d) => [[...[14, 13, 11.4, 9.6, 7.6].map((r, i) => [G.dome(r, .55), i % 2 ? d : c, [12 - i * 7.2, -i * .8, 0], [0, 0, .28], [.8, .9, 1.12]]), ...[-.7, -.35, 0, .35, .7].map(a => [G.ball(6, 10, 8), c, [-25 - Math.cos(a) * 5, -4, Math.sin(a) * 13], [0, -a, 0], [1.3, .3, .55]])]],
    spike: (c, d) => [[[G.dome(15), d, [0, -6, 0], [0, 0, 0], [1.15, .85, 1]], [G.ring(15.5, 2, 28), '#33424a', [0, -5, 0], [Math.PI / 2, 0, 0], [1.13, 1, 1]], ...quills(34, 13, 12, 2.6, c, p => p[1] > .12, [0, -7, 0])]],
    jelly: (c, d) => [[[G.dome(14, .56), c, [0, 5, 0], [0, 0, 0], [1, .95, 1]], ...Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU; return [G.ball(3, 8, 6), tint(c, .4), [Math.cos(a) * 12, 3, Math.sin(a) * 12]]; }), ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU, x = Math.cos(a) * 7, z = Math.sin(a) * 7; return [G.tube([[x, 4, z], [x * 1.4, -4, z], [x * .8, -11, z * 1.3], [x * 1.2, -20, z]], 1.1, 14, 5), i % 2 ? tint(c, .5) : d]; })], [[G.ball(3, 10, 8), '#ffffff', [0, 9, 0], [0, 0, 0], [1, .6, 1]]]],

    fly: (c, d) => [[...[-1, 1].flatMap(s => [[G.cut('M10 0 C2 6 -10 18 -20 26 C-19 16 -16 10 -13 7 C-17 7 -21 6 -24 4 C-14 1 -2 -2 10 0Z', 1.6, 1), s > 0 ? c : c, [2, 0, 3 * s], [0, 0, 0], [1, 1, s]], [G.tube([[8, 2, 5 * s], [-6, 2.5, 14 * s], [-17, 2, 25 * s]], .9, 12, 5), tint(c, .55)], [G.tube([[6, 2, 4 * s], [-8, 2.5, 8 * s], [-17, 2, 10 * s]], .8, 12, 5), tint(c, .55)]]), [G.cap(4, 12), d, [2, 0, 0], [0, 0, Math.PI / 2]]]],
    jet: (c, d) => [[...[-8, 8].flatMap(z => [[G.cap(6, 14), c, [3, 0, z], [0, 0, Math.PI / 2]], [G.cyl(6.5, 4.4, 7, 14), '#46545e', [-10, 0, z], [0, 0, -Math.PI / 2 + Math.PI]], [G.ring(6, 1.2), tint(c, .55), [4, 0, z], [0, Math.PI / 2, 0]]]), [G.box(12, 4, 12), d, [3, 0, 0]]], [-8, 8].flatMap(z => [[G.cone(4.4, 15), '#8ff0ff', [-20, 0, z], [0, 0, Math.PI / 2]], [G.cone(2.4, 10), '#ffffff', [-17, 0, z], [0, 0, Math.PI / 2]]])],
    legs: (c, d) => [[[G.ball(9), c, [0, 2, 0], [0, 0, 0], [1.15, .62, .95]], ...[-1, 1].flatMap(s => [-.55, 0, .55].flatMap(a => { const x = Math.sin(a), z = Math.cos(a) * s; return [[G.tube([[x * 7, 2, z * 6], [x * 15, 11, z * 14], [x * 20, 6, z * 19], [x * 23, -8, z * 22]], 1.9, 14, 6), d], [G.ball(2.7, 8, 6), tint(c, .4), [x * 15, 10.6, z * 14]]]; })), ...eyes(8, 7.5, 3.6, 2.4)]],

    pearl: (c, d) => [[[G.dome(15, .5), c, [0, -3, 0], [Math.PI, 0, 0], [1.1, .5, 1]], [G.dome(15, .5), c, [-10, 9, 0], [0, 0, .95], [1.1, .5, 1]], ...[-.8, -.4, 0, .4, .8].map(a => [G.tube([[-13, -3, 0], [Math.cos(a) * 4, -9, Math.sin(a) * 10], [Math.cos(a) * 15, -3.4, Math.sin(a) * 14.5]], 1, 10, 5), d]), [G.ball(7), '#1d1630', [1, 1, 0]], [G.ball(12.5, 18, 10), '#ffd9e6', [0, -3.4, 0], [0, 0, 0], [1, .12, .95]]], [[G.ball(1.8, 8, 6), '#ffffff', [3, 6, 3]]]],
    snail: (c, d) => [[[G.cap(4.6, 24), '#e9cfa0', [2, -8, 0], [0, 0, Math.PI / 2]], [G.ball(5.5), '#e9cfa0', [16, -3, 0]], ...[-1, 1].flatMap(s => [[G.tube([[17, 0, 2 * s], [20, 7, 3 * s]], 1, 6, 5), '#e9cfa0'], [G.ball(2.2, 8, 6), '#ffffff', [20, 8, 3 * s]], [G.ball(1.2, 6, 5), '#0a1a24', [21.6, 8.4, 3 * s]]]), ...Array.from({ length: 15 }, (_, i) => { const a = i * .62, r = 13 - i * .8; return [G.ball(6.2 - i * .29, 12, 9), i % 2 ? c : tint(c, .3), [-3 + Math.cos(a) * r * .72, 4 + Math.sin(a) * r * .72, 0]]; }), [G.cyl(7, 7, 1.6, 20), '#fff6e0', [-3, 4, 6.4], [Math.PI / 2, 0, 0]], [G.box(1.2, 5.4, .8), '#0a1a24', [-3, 6.2, 7.5]], [G.box(4, 1.2, .8), '#0a1a24', [-1.4, 4, 7.5]]]],
    leech: (c, d) => [[[G.tube([[-13, -8, 0], [-15, 3, 0], [-5, 9, 0], [4, 0, 0], [13, 3, 0]], 5.4, 30, 11), c], ...[[-14, -4], [-13.6, 5], [-7, 8.8], [0, 4]].map(([x, y]) => [G.ring(5.6, .9, 16), d, [x, y, 0], [x < -10 ? Math.PI / 2 : 0, Math.PI / 2, 0]]), [G.ball(6.6), c, [14, 3.4, 0]], ...eyes(17, 7, 3.6, 2.7), [G.ring(3, .8, 12, Math.PI), '#7a1836', [20, 2.4, 0], [0, Math.PI / 2, Math.PI]], [G.ball(3), '#ff5d7a', [12, 16, 0], [0, 0, .7], [1, .9, .7]], [G.ball(5.4), c, [-13, -9, 0]]]],
    tooth: (c, d) => [[[G.cut('M-13 -14 C-6 -10 6 -10 13 -14 C13 0 7 14 0 21 C-7 14 -13 0 -13 -14Z', 4, 2.4), '#fffaf0', [0, 0, 2]], [G.box(28, 7, 9), c, [0, 0, -13]], [G.ring(9, 1.2, 24), d, [0, 0, -23], [Math.PI / 2, 0, 0]], [G.ball(3, 10, 8), tint(c, .5), [-7, 4, -13]], [G.ball(3, 10, 8), tint(c, .5), [7, 4, -13]]]],
    kelpw: (c, d) => [[[G.cut('M0 18 C-22 4 -18 -14 -8 -14 C-4 -14 -1 -12 0 -8 C1 -12 4 -14 8 -14 C18 -14 22 4 0 18Z', 6, 3), c], ...[-.5, .5].map(a => [G.box(38, 9, 5), '#36b46a', [0, 1.6, 0], [0, a, 0]]), [G.ball(3.6), '#5fe08a', [0, 7, 0]]]],
    anem: (c, d) => [[[G.cyl(8, 11, 13, 16), d, [0, -8, 0]], ...Array.from({ length: 17 }, (_, i) => { const a = i * 2.4, r = Math.sqrt(i / 17) * 8, o = r * 1.9; return [G.tube([[Math.cos(a) * r, -3, Math.sin(a) * r], [Math.cos(a) * o * .9, 7, Math.sin(a) * o * .9], [Math.cos(a) * o * 1.15, 15 - r * .5, Math.sin(a) * o * 1.15]], 1.9, 8, 6), c]; })], Array.from({ length: 17 }, (_, i) => { const a = i * 2.4, o = Math.sqrt(i / 17) * 8 * 1.9 * 1.15; return [G.ball(2.3, 8, 6), '#fff3c4', [Math.cos(a) * o, 15.5 - Math.sqrt(i / 17) * 4, Math.sin(a) * o]]; })],
  };
  const geoCache = new Map();
  function item(id, tier) {
    const key = id + tier;
    if (!geoCache.has(key)) { const c = tier >= 0 ? TIERS[tier].color : '#e3cdb8', [s, g] = ITEM[id](c, tint(c, -.45)); geoCache.set(key, [merge(s), g && merge(g)]); }
    const [s, g] = geoCache.get(key), o = new T.Group(), m = outline(new T.Mesh(s, SOLID)); m.castShadow = true; o.add(m); if (g) o.add(new T.Mesh(g, GLOW)); return o;
  }

  /* ---- krill. Faces +x. ---- */
  function krill(color, kit) {
    const o = new T.Group(), body = new T.Group(); o.add(body);
    const main = wet(toon({ vertexColors: true, roughness: .3, metalness: .05 }), { rim: 1.5 });
    const c = color, dk = tint(c, -.34), lt = tint(c, .13), belly = tint(c, .5), sh = kit && kit.shell, fn = kit && kit.fins, sc = sh ? TIERS[sh.tier].color : null, fc = fn ? TIERS[fn.tier].color : dk;
    const add = (parts, parent = body, mat = main) => { const m = new T.Mesh(merge(parts), mat); m.castShadow = true; if (mat !== GLOW) outline(m); parent.add(m); return m; };
    // head, eyes with a scowl, snout and arms
    const head = new T.Group(); body.add(head);
    add([[G.ball(15.5, 24, 16), c, [14, 0, 0], [0, 0, 0], [1.3, .98, .96]], [G.ball(14.6, 20, 12), belly, [14, -3.4, 0], [0, 0, 0], [1.22, .86, .9]], [G.dome(16.6, .46, 24, 8), lt, [10, .8, 0], [0, 0, .2], [1.18, .95, .98]], [G.cone(4.2, 17, 10), c, [36, 4.5, 0], [0, 0, -Math.PI / 2 + .22]], ...[-.55, 0, .55].map(z => [G.cone(1.7, 6, 6), dk, [22 - Math.abs(z) * 3, 14.5 - Math.abs(z) * 2.4, z * 9], [z * .8, 0, .5]]),
      ...eyes(23.5, 8.4, 9.4, 7), ...[-1, 1].map(s => [G.dome(7.7, .42, 14, 6), c, [23, 8.8, 9.4 * s], [-.38 * s, 0, .52]]),
      ...[-1, 1].flatMap(s => [[G.tube([[20, -6, 9 * s], [29, -9, 14 * s], [37, -5, 8 * s]], 2.6, 10, 7), dk], [G.ball(4, 10, 8), c, [38, -4.6, 7 * s]]])], head);
    const whisk = [-1, 1].map(s => { const w = add([[G.tube([[28, 7, 4 * s], [42, 24, 10 * s], [20, 34, 20 * s], [-22, 26, 31 * s], [-50, 16, 34 * s]], .95, 26, 5), lt], [G.tube([[31, 5, 3 * s], [44, 12, 9 * s], [47, 10, 20 * s]], .9, 12, 5), lt]], head); return w; });
    // overlapping body plates, tail first in the wave
    const segs = [[-1, .5, 14.4], [-11, -.8, 13], [-20, -3.4, 11.4], [-28, -7.2, 9.6], [-34.500, -12, 7.6]].map(([x, y, r], i) => {
      const g = new T.Group(); g.position.set(x, y, 0); body.add(g); const tilt = .16 + i * .16;
      const ps = [[G.ball(r, 20, 14), i % 2 ? tint(c, -.12) : c, [0, 0, 0], [0, 0, 0], [.95, .95, .94]], [G.ball(r * .93, 16, 10), belly, [0, -r * .2, 0], [0, 0, 0], [.9, .86, .9]], [G.dome(r * 1.09, .5, 22, 7), i % 2 ? lt : tint(c, .05), [0, .4, 0], [0, 0, tilt], [.82, 1, 1]], [G.ring(r * 1.08, sc ? 2 : 1.1, 24, Math.PI), sc || dk, [-r * .1, .4, 0], [0, Math.PI / 2 + .0, 0], [1, 1, 1]]];
      if (sh && sh.id === 'spike') for (const z of [-.6, 0, .6]) ps.push([G.cone(2.5, 12, 7), sc, [-1, r * Math.cos(z) + 4, r * Math.sin(z) * 1.1], [z, 0, .3]]);
      if (sh && sh.id === 'barn') for (const z of [-.7, -.1, .5]) ps.push([G.cyl(1.6, 3.2, 4.4, 8), '#efe6d2', [i % 2 ? 2 : -2, r * Math.cos(z) + 2, r * Math.sin(z) * 1.05], [z, 0, 0]]);
      if (sh && sh.id === 'lob') ps.push([G.dome(r * 1.24, .4, 20, 6), sc, [0, .6, 0], [0, 0, tilt], [.42, 1, 1.04]]);
      add(ps, g); return g;
    });
    const legs = [-1, 1].map(s => add(Array.from({ length: 6 }, (_, i) => [G.tube([[6 - i * 7, -8, 7 * s], [3 - i * 7, -14, 15 * s], [-2 - i * 7, -19, 18 * s]], 1.5 - i * .1, 8, 5), dk])));
    const tail = new T.Group(); tail.position.set(-39, -15, 0); body.add(tail);
    add([-.95, -.48, 0, .48, .95].map(a => [G.ball(fn ? 10.5 : 8.4, 14, 9), Math.abs(a) > .6 ? fc : tint(fc, .25), [-Math.cos(a) * 10, 0, Math.sin(a) * 12], [0, a, 0], [1.25, .24, .5]]), tail);
    if (fn) for (const s of [-1, 1]) { const w = add([[G.cut('M6 0 C0 6 -8 16 -18 22 C-17 14 -14 9 -11 6 C-15 6 -18 5 -20 3 C-12 1 -2 -2 6 0Z', 1, .8), fc, [0, 0, 0], [0, 0, 0], [1, 1, s]]]); w.position.set(-2, 2, 11 * s); (o.userData.wings = o.userData.wings || []).push([w, s]); }
    // the little lights along a real krill's belly
    add([-2, -12, -21, -29].flatMap(x => [-1, 1].map(s => [G.ball(1.7, 8, 6), '#c9fbff', [x + 2, -3 + (x < -15 ? -3 : 0), (13.4 + x * .16) * s]])), body, GLOW).castShadow = false;
    if (sh && sh.id === 'jelly') { const v = new T.Mesh(G.ball(30, 24, 16), new T.MeshBasicMaterial({ color: sc, transparent: true, opacity: .16, blending: T.AdditiveBlending, depthWrite: false })); v.scale.set(1.35, .8, .9); v.position.x = -4; body.add(v); }
    const w = kit && kit.weapon, gun = item(w ? w.id : 'none', w ? w.tier : -1); gun.position.set(39, -3.5, 0); body.add(gun);
    const wid = w ? w.id : 'none', tier = w ? w.tier : -1;
    if (tier >= 3) { const g = glow(TIERS[tier].color, 74, .34 + tier * .06); g.position.set(56, 0, 0); body.add(g); }
    const u = o.userData; Object.assign(u, { main, gun, wid, kick: 0 });
    /* t seconds, how hard it is swimming 0..1, white flash 0..1 */
    u.pose = (t, go, flash) => {
      const f = 3.4 + go * 9, k = .05 + go * .1;
      segs.forEach((g, i) => { g.position.y = [.5, -.8, -3.4, -7.2, -12][i] + Math.sin(t * f - i * .8) * (1 + i * .8) * (.5 + go * .6); g.rotation.z = Math.sin(t * f - i * .8) * k; });
      tail.rotation.z = Math.sin(t * f - 4) * (.25 + go * .4); tail.position.y = -15 + Math.sin(t * f - 4) * 4 * (.5 + go * .6);
      legs.forEach((l, i) => { l.rotation.z = Math.sin(t * (6 + go * 12) + i * 1.4) * .14; }); whisk.forEach((l, i) => { l.rotation.y = Math.sin(t * 1.7 + i) * .07; l.rotation.z = Math.sin(t * 2.1 + i * 2) * .05; });
      (u.wings || []).forEach(([m, s]) => { m.rotation.x = s * (Math.sin(t * (4 + go * 10)) * .35 - .15); });
      u.kick *= .82; gun.position.x = 39 + u.kick * (u.wid === 'claw' ? 16 : -10); if (u.wid === 'claw') gun.rotation.y = -u.kick * 1.1;
      main.emissive.setRGB(flash, flash, flash); main.emissiveIntensity = flash ? .85 : 0;
    };
    return o;
  }

  /* ---- soft light sprites ---- */
  const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(.6, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const t = new T.CanvasTexture(c); return t; })();
  function glow(color, size, op = .5) { const s = new T.Sprite(new T.SpriteMaterial({ map: dot, color, transparent: true, opacity: op, blending: T.AdditiveBlending, depthWrite: false, depthTest: false, fog: false })); s.renderOrder = 3; s.scale.set(size, size, 1); return s; }

  /* ---- obstacles ---- */
  function lump(r, d, amt, rnd) { // a ball knocked out of shape, without splitting its seams
    const g = G.ico(r, Math.max(3, d)), p = g.attributes.position, a = rnd() * 9, b = rnd() * 9; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, k = 1 + amt * (Math.sin(x * 3.1 + a) * Math.cos(z * 2.7 + b) + .5 * Math.sin(y * 5.3 + a * 2 + x * 4)); p.setXYZ(i, x * r * k, y * r * k, z * r * k); } g.computeVertexNormals(); g.attributes.normal.array.set(smooth(p.array, g.attributes.normal.array)); g.setAttribute('aSm', g.attributes.normal.clone()); return g;
  }
  function prop(o, rnd) {
    const r = o.r, pick = a => a[Math.floor(rnd() * a.length)], out = new T.Group();
    const put = (parts, mat, sh) => { const m = mesh(parts, mat, sh); out.add(m); return m; };
    if (o.kind === 'coral') {
      const c = pick(['#ff5f7e', '#ff8a4a', '#c26bff', '#ff4fa3']), ps = [[lump(r * .82, 2, .12, rnd), '#5c6b78', [0, -r * .3, 0], [0, 0, 0], [1, .6, 1]]];
      const grow = (p, dir, len, w, n) => { const q = p.clone().addScaledVector(dir, len); E.setFromQuaternion(Q.setFromUnitVectors(V(0, 1, 0), dir)); ps.push([G.cyl(w * .72, w, len, 8), tint(c, .1 * (2 - n)), p.clone().lerp(q, .5).toArray(), [E.x, E.y, E.z]], [G.ball(w * .84, 9, 7), n ? c : tint(c, .55), q.toArray()]); if (n) for (let k = 0; k < 2 + (rnd() > .6); k++) grow(q, dir.clone().add(V(rnd() - .5, rnd() * .5, rnd() - .5).multiplyScalar(1.5)).normalize(), len * .74, w * .7, n - 1); };
      for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + rnd() * .5; grow(V(Math.cos(a) * r * .34, r * .05, Math.sin(a) * r * .34), V(Math.cos(a) * .75, 1, Math.sin(a) * .75).normalize(), r * .4, r * .12, 2); }
      put(ps);
    } else if (o.kind === 'brain') {
      const c = pick(['#e7b84a', '#5fc48f', '#e58a6b']), g = G.ball(r, 44, 26), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / r, y = p.getY(i) / r, z = p.getZ(i) / r, w = Math.sin(x * 11 + Math.sin(z * 7) * 2.4) * Math.cos(z * 9 + Math.sin(y * 8) * 2); const k = 1 + .045 * Math.sign(w) * Math.sqrt(Math.abs(w)); p.setXYZ(i, x * r * k, y * r * k, z * r * k); } g.computeVertexNormals();
      put([[g, c, [0, r * .1, 0], [0, 0, 0], [1, .78, 1]], [lump(r * .5, 1, .15, rnd), '#5c6b78', [r * .75, 0, r * .4]], [lump(r * .36, 1, .15, rnd), tint(c, -.2), [-r * .7, r * .1, r * .55]]]);
    } else if (o.kind === 'tube') {
      const c = pick(['#7a6bff', '#ff9f43', '#35c5c0']), ps = [[lump(r * .8, 2, .12, rnd), '#5c6b78', [0, -r * .34, 0], [0, 0, 0], [1, .6, 1]]];
      for (let i = 0; i < 8; i++) { const a = i * 2.4, d = Math.sqrt(i / 8) * r * .72, h = r * (1.25 - i * .08) * (.8 + rnd() * .4), w = r * (.24 - i * .008), tl = [Math.sin(a) * .22 * d / r, 0, -Math.cos(a) * .22 * d / r]; ps.push([G.cyl(w, w * .72, h, 14, true), i % 2 ? c : tint(c, .2), [Math.cos(a) * d, h / 2, Math.sin(a) * d], tl], [G.ring(w, w * .2, 16), tint(c, .55), [Math.cos(a) * d * 1.12, h, Math.sin(a) * d * 1.12], [Math.PI / 2 + tl[0], tl[2], 0]], [G.cyl(w * .9, w * .9, 1, 14), tint(c, -.8), [Math.cos(a) * d * 1.1, h * .93, Math.sin(a) * d * 1.1], tl]); }
      put(ps);
    } else if (o.kind === 'hull') {
      const a = Math.atan2(o.hy, o.hx) - Math.PI / 2, g = new T.Group(), ps = []; for (let k = 0; k < 5; k++) ps.push([G.box(16, 16, 176 * (1 - (k === 4 ? rnd() * .45 : 0))), k % 2 ? '#7a5232' : '#8d6240', [Math.sin(k * .5) * 5, 8 + k * 15.5, 0], [0, (rnd() - .5) * .02, -.07 * k]]);
      for (const z of [-42, 42]) ps.push([G.box(20, 96, 13), '#5a3a22', [6, 44, z], [0, 0, -.13]]); for (let k = 0; k < 6; k++) ps.push([G.ball(1.8, 6, 5), '#cfd8da', [-6, 9 + (k % 3) * 31, k < 3 ? -42 : 42]]); ps.push([G.ball(13, 10, 8), '#3f8a6a', [2, 6, rnd() * 80 - 40], [0, 0, 0], [1.2, .5, 1]]);
      const m = mesh(ps, MATTE); g.add(m); g.rotation.y = -a; g.scale.z = Math.hypot(o.hx, o.hy) / 86; out.add(g);
    } else if (o.kind === 'mast') {
      put([[G.cyl(15, 20, 150, 14), '#8d6240', [0, 55, 0], [.08, 0, .06]], [G.cyl(44, 32, 20, 18, true), '#7a5232', [2, 92, 2]], [G.cyl(40, 40, 4, 18), '#5a3a22', [2, 84, 2]], [G.ring(45, 3), '#5a3a22', [2, 102, 2], [Math.PI / 2, 0, 0]], [lump(58, 2, .12, rnd), '#5c6b78', [0, -14, 0], [0, 0, 0], [1, .55, 1]], ...[30, 45, 60].map(y => [G.ring(19, 2.4, 18), '#d9c08a', [0, y, 0], [Math.PI / 2, 0, 0]])], MATTE);
    } else if (o.kind === 'keg') {
      put([[new T.LatheGeometry([[0, -r * .95], [r * .72, -r * .95], [r * .95, -r * .3], [r * .95, r * .3], [r * .72, r * .95], [0, r * .95]].map(p => new T.Vector2(...p)), 18), '#d8362f', [0, r * .95, 0]], ...[-.62, -.2, .2, .62].map(y => [G.ring(r * (Math.abs(y) > .5 ? .86 : .97), 2, 22), '#2c333a', [0, r * (.95 + y), 0], [Math.PI / 2, 0, 0]]), [G.cyl(r * .66, r * .66, 2, 18), '#9c211d', [0, r * 1.9, 0]], [G.cut('M-4 -9 L5 -9 L1 -2 L7 -2 L-4 10 L-1 1 L-7 1Z', 1.4, .6), '#ffe27a', [0, r * 1.96, 0]], [G.tube([[4, r * 1.9, 0], [8, r * 2.3, 3], [14, r * 2.35, 2]], 1.2, 8, 5), '#e9d8b0']]);
      const s = glow('#ff9a3d', 34, .9); s.position.set(14, r * 2.4, 2); out.add(s);
    } else if (o.kind === 'crate') {
      const s = r * 1.42, ps = [[G.box(s, s, s), '#9a6d42']]; for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ps.push([G.box(s * .16, s * 1.03, s * .16), '#6e4a2a', [x * s * .46, 0, z * s * .46]]); for (const y of [-1, 1]) for (const k of [-1, 1]) ps.push([G.box(s * 1.03, s * .16, s * .16), '#6e4a2a', [0, y * s * .46, k * s * .46]], [G.box(s * .16, s * .16, s * 1.03), '#6e4a2a', [k * s * .46, y * s * .46, 0]]); ps.push([G.box(s * .14, s * .06, s * 1.2), '#6e4a2a', [0, s * .5, 0], [0, .78, 0]]);
      const m = mesh(ps, MATTE); m.position.y = s * .42; m.rotation.set(.08, rnd() * 3, .1); out.add(m);
    } else if (o.kind === 'basalt') {
      const ps = []; for (let i = 0; i < 13; i++) { const a = i * 2.4, d = Math.sqrt(i / 13) * r * .92, h = r * (1.5 - d / r * .9) * (.75 + rnd() * .45), w = r * .27; ps.push([G.cyl(w, w, h, 6), tint('#4a4556', rnd() * .18), [Math.cos(a) * d, h / 2, Math.sin(a) * d], [0, .3, 0]], [G.cyl(w * .84, w, 3, 6), '#857d93', [Math.cos(a) * d, h + 1, Math.sin(a) * d], [0, .3, 0]]); } put(ps, FLAT);
      const s = glow('#ff6a2a', r * 2.6, .32); s.position.y = 6; out.add(s);
    } else if (o.kind === 'pillar') {
      const h = r * (1.5 + rnd() * .5), ps = [[G.box(r * 1.9, r * .3, r * 1.9), '#b9c4b4', [0, r * .12, 0], [0, .4, 0]], [G.cyl(r * .8, r * .86, r * .22, 20), '#cfd8c6', [0, r * .38, 0]], [G.cyl(r * .6, r * .7, h, 18), '#dfe6d6', [0, r * .4 + h / 2, 0]]]; for (let i = 0; i < 12; i++) { const a = i / 12 * TAU; ps.push([G.cyl(r * .07, r * .08, h * .96, 6), '#aab8a8', [Math.cos(a) * r * .65, r * .4 + h / 2, Math.sin(a) * r * .65]]); } ps.push([lump(r * .62, 1, .2, rnd), '#cfd8c6', [0, r * .4 + h, 0], [0, 0, 0], [1, .3, 1]], [lump(r * .34, 1, .2, rnd), '#cfd8c6', [r * .8, r * .2, r * .5]], [G.ball(r * .4, 9, 7), '#3f8a6a', [-r * .5, r * .3, r * .6], [0, 0, 0], [1.2, .5, 1]]); put(ps, MATTE);
    } else if (o.kind === 'crystal') {
      const c = pick(['#54e0ff', '#b57bff', '#5affb0']), rock = [[lump(r * .85, 1, .16, rnd), '#2a3146', [0, -r * .25, 0], [0, 0, 0], [1, .6, 1]]], ps = []; for (let i = 0; i < 9; i++) { const a = i * 2.4, d = Math.sqrt(i / 9), h = r * (1.6 - d * .9) * (.8 + rnd() * .4), w = r * (.24 - d * .06), t = [Math.sin(a) * d * .7, 0, -Math.cos(a) * d * .7], x = Math.cos(a) * d * r * .6, z = Math.sin(a) * d * r * .6; ps.push([G.cyl(w, w * .8, h, 6), tint(c, rnd() * .3 - .1), [x, h * .4, z], t], [G.cone(w, w * 1.7, 6), tint(c, .4), [x + Math.cos(a) * Math.sin(d * .7) * h * .5 , h * .4 + (h * .5 + w * .8) * Math.cos(d * .7), z + Math.sin(a) * Math.sin(d * .7) * h * .5], t]); }
      put(rock, FLAT); put(ps, wet(toon({ vertexColors: true, flatShading: true, roughness: .15, emissive: c, emissiveIntensity: .26 }), { rim: 1.2 })); const s = glow(c, r * 4.4, .22); s.position.y = r * .6; out.add(s);
    } else if (o.kind === 'shroom') {
      const c = pick(['#4affd2', '#ff7ad9', '#8f9bff']), ps = [[lump(r * .85, 1, .16, rnd), '#2a3146', [0, -r * .3, 0], [0, 0, 0], [1, .6, 1]]], caps = [], gl = []; for (let i = 0; i < 5; i++) { const a = i * 2.4 + 1, d = i ? r * .58 : 0, h = r * (i ? .5 + rnd() * .5 : 1.15), w = r * (i ? .34 : .62), x = Math.cos(a) * d, z = Math.sin(a) * d; ps.push([G.cyl(w * .22, w * .32, h, 10), '#d8e6e6', [x, h / 2, z]]); caps.push([G.dome(w, .52, 20, 8), c, [x, h - w * .1, z], [0, 0, 0], [1, .72, 1]]); for (let k = 0; k < 5; k++) gl.push([G.ball(w * .12, 8, 6), '#ffffff', [x + Math.cos(k * 1.3) * w * .55, h + w * .46, z + Math.sin(k * 1.3) * w * .55], [0, 0, 0], [1, .4, 1]]); }
      put(ps); put(caps, wet(toon({ vertexColors: true, roughness: .35, emissive: c, emissiveIntensity: .28 }), { rim: 1.2 })); put(gl, GLOW, false); const s = glow(c, r * 4.4, .2); s.position.y = r * .6; out.add(s);
    } else put([[lump(r * 1.02, 2, .13, rnd), pick(['#6d7f86', '#75807a', '#5f7684']), [0, r * .1, 0], [0, 0, 0], [1, .85, 1]], [lump(r * .42, 1, .16, rnd), '#5f7684', [r * .8, 0, r * .35]], [G.ball(r * .7, 14, 8), '#3f8a6a', [-r * .1, r * .55, 0], [0, 0, 0], [1.1, .45, 1]]], FLAT);
    return out;
  }
  function jelly(c = '#8fd8ff', r = 34) {
    const o = new T.Group(), bell = new T.Mesh(G.dome(r, .58, 26, 12), wet(toon({ color: c, transparent: true, opacity: .72, emissive: c, emissiveIntensity: .32, roughness: .2, side: T.DoubleSide, depthWrite: false }), { rim: 2.5 })); o.add(bell);
    const arms = new T.Group(); o.add(arms); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, x = Math.cos(a), z = Math.sin(a), m = new T.Mesh(G.tube([[x * r * .7, 0, z * r * .7], [x * r * .9, -r * .7, z * r * .6], [x * r * .5, -r * 1.3, z * r * .9], [x * r * .8, -r * 2, z * r * .6]], r * .045, 16, 5), new T.MeshBasicMaterial({ color: tint(c, .3), transparent: true, opacity: .6 })); arms.add(m); }
    const core = new T.Mesh(G.ball(r * .34), new T.MeshBasicMaterial({ color: tint(c, .7) })); core.position.y = r * .35; core.scale.y = .7; o.add(core); const s = glow(c, r * 6, .28); s.position.y = r * .2; o.add(s);
    o.userData.pose = t => { const k = Math.sin(t * 2.2); bell.scale.set(1 + k * .07, 1 - k * .1, 1 + k * .07); arms.rotation.y = Math.sin(t * .6) * .4; arms.scale.y = 1 + k * .1; };
    return o;
  }

  /* Pictures of gear for the cards, taken once each by a tiny second camera. */
  const pics = new Map(); let studio = null;
  function picture(id, tier) {
    const key = id + tier; if (pics.has(key)) return pics.get(key);
    if (!studio) {
      const r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true }); r.setSize(208, 208, false); 
      const s = new T.Scene(), cam = new T.PerspectiveCamera(26, 1, 1, 900), k = new T.DirectionalLight('#fff6e6', 2.5), b = new T.DirectionalLight('#69d8ff', .5); k.position.set(-1, 2.2, 1.6); b.position.set(1, .6, -2); s.add(k, b, new T.HemisphereLight('#ffffff', '#8fb6c8', 1.3)); studio = { r, s, cam };
    }
    const m = item(id, tier), { r, s, cam } = studio, weaponish = root.KrillGear.GEAR[id] && root.KrillGear.GEAR[id].slot === 'weapon' || id === 'barn' || id === 'tooth' || id === 'kelpw' || id === 'fly';
    m.rotation.set(weaponish ? .25 : 0, weaponish ? (id === 'tooth' || id === 'barn' || id === 'kelpw' ? 0 : .5) : -.75, 0); s.add(m);
    const box = new T.Box3().setFromObject(m), c = box.getCenter(V(0, 0, 0)), size = box.getSize(V(0, 0, 0)).length() / 2, d = size / Math.sin(13 * Math.PI / 180) * .86;
    const up = weaponish ? 1.15 : .42; cam.position.set(c.x, c.y + d * Math.sin(up), c.z + d * Math.cos(up)); cam.lookAt(c); const k = uni.uCaustic.value; const rp = uni.uRimPow.value; uni.uCaustic.value = 0; uni.uRimPow.value = .25; r.render(s, cam); uni.uCaustic.value = k; uni.uRimPow.value = rp; s.remove(m);
    const url = r.domElement.toDataURL(); pics.set(key, url); return url;
  }

  root.KrillModels = { toon, INK, outline, uni, NOISE, wet, G, V, merge, mesh, tint, item, krill, glow, dot, prop, jelly, lump, picture, SOLID, MATTE, FLAT, GLOW, spots };
})(window);
