// Spool hero: the app icon's spool as a real-time 3D object (three.js), desktop only.
// Contract: export function mount(slot, state, opts?) -> { ready: Promise<void>, destroy(): void }
// opts (all optional): frame: 'icon' (default: the icon's head spot in a 108x108 slot) | 'fill' (centred,
// flange-to-flange 0.70 of the slot); baseSpin: rad/s always added (default 0.5); spinEase: how fast state.spin
// is followed, 1/s (default 5).
// state (mutated by the page every frame): p 0..1, spin rad/s, visible bool, wound 0..1 (default 1); intro is
// ignored (the slot is the icon's 108x108 box and the spool sits at the icon's head spot; the page scales the slot).
// Written back each frame for the page:
//   state.exit = { x, y }: where the tape leaves the drum (right edge, mid-height), CSS px from the slot's top-left.
//   state.tapeEnd = { sx, sy, x, y (same point as slot fractions, y down), dx, dy (unit direction of the reel's
//   tape plane on screen, ~20deg up), w (drum height / slot height) }.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Mesh, LatheGeometry, CylinderGeometry, BoxGeometry,
  PlaneGeometry, SphereGeometry, TubeGeometry, CubicBezierCurve3, MeshPhysicalMaterial, MeshStandardMaterial,
  MeshBasicMaterial, CanvasTexture, SRGBColorSpace, Color, Vector2, Vector3, DirectionalLight,
  HemisphereLight, PMREMGenerator, DoubleSide, BackSide, NeutralToneMapping, RepeatWrapping, Euler
} from 'three';

const CREAM = 0xf3f1ec, AMBER = 0xf6b93b;
const TAU = Math.PI * 2;

// Dimensions straight from the icon path (icon units / 21): flange radius 1.
const R = 1.0;                 // flange radius
const FT = 7.5 / 21;           // flange thickness (0.357)
const FC = 3.5 / 21;           // flange edge rounding (0.167)
const G = 28 / 21;             // drum height between flanges (1.333)
const TR = 17 / 21;            // tape radius at the flanges (0.81)
const WAIST = (17 - 15) / 21;  // concave sides: 15/21 at mid-height
const TR_EMPTY = 0.3;          // tape radius when wound = 0
const CORE = 0.24;             // dark core under the tape
const ROLL = 20 * Math.PI / 180;   // icon's -20deg (counter-clockwise on screen)
const ELEV = 0.2;              // camera slightly above: thin ellipse of the top flange
// The slot is the icon's 108x108 box: the spool sits exactly where the icon draws its head.
const HEAD_X = 0.464, HEAD_Y = 0.601;   // head centre, fractions of the slot
const HEAD_W = 0.218;                   // flange width / slot size (icon: 42 * 0.85 * 0.66 / 108)
const VIEW = (2 * R) / HEAD_W;          // world units across the slot height
const FILL_VIEW = (G + 2 * FT) / 0.70;  // 'fill': flange-to-flange = 0.70 of the slot

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);


function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

// Drum side: amber with the icon's helix lines. Pitch = their spacing (8 of 28 units),
// so 3 lines cross the front, rising to the right, exactly where the icon draws them.
function stripesTexture() {
  const W = 1024, H = 512;
  const [c, g] = canvas2d(W, H);
  g.fillStyle = '#f6b93b';
  g.fillRect(0, 0, W, H);
  const rnd = rng(7);
  for (let i = 0; i < 420; i++) { // satin grain of single wraps
    const y = rnd() * H;
    g.fillStyle = rnd() < 0.5 ? 'rgba(14,14,17,0.03)' : 'rgba(255,250,235,0.05)';
    g.fillRect(0, y, W, 0.6 + rnd() * 1.6);
  }
  const turns = 3.5;
  g.strokeStyle = 'rgba(14,14,17,0.5)';
  g.lineWidth = H * (1.6 / 28);
  for (let n = -2; n <= 4; n++) {
    const v0 = (n + 0.75) / turns, v1 = (n + 1.75) / turns;
    const k = (8 / W) * (v1 - v0) * H;
    g.beginPath();
    g.moveTo(-8, H * (1 - v0) + k);
    g.lineTo(W + 8, H * (1 - v1) - k);
    g.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = RepeatWrapping;
  return t;
}

function haloTexture() {
  const S = 256;
  const [c, g] = canvas2d(S, S);
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(246,185,59,0.30)');
  gr.addColorStop(0.4, 'rgba(246,185,59,0.10)');
  gr.addColorStop(0.75, 'rgba(246,185,59,0.025)');
  gr.addColorStop(1, 'rgba(246,185,59,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace;
  return t;
}

// Flange: a disc with fully rounded edges (the icon's rounded bars), as a lathe.
function flangeGeometry() {
  const pts = [];
  const h = FT / 2, c = FC;
  pts.push(new Vector2(0, -h));
  const N = 10;
  for (let i = 0; i <= N; i++) { // bottom corner
    const a = -Math.PI / 2 + (i / N) * (Math.PI / 2);
    pts.push(new Vector2(R - c + Math.cos(a) * c, -h + c + Math.sin(a) * c));
  }
  for (let i = 0; i <= N; i++) { // top corner
    const a = (i / N) * (Math.PI / 2);
    pts.push(new Vector2(R - c + Math.cos(a) * c, h - c + Math.sin(a) * c));
  }
  pts.push(new Vector2(0, h));
  return new LatheGeometry(pts, 128);
}

// Drum: concave sides like the icon path (quadratic, 17 -> 15 -> 17).
function tapeSideGeometry() {
  const pts = [];
  const N = 28;
  for (let j = 0; j <= N; j++) {
    const s = j / N, y = -G / 2 + G * s;
    const b = 2 * s * (1 - s); // quadratic bezier weight of the control point
    pts.push(new Vector2(TR - 2 * WAIST * b, y));
  }
  return new LatheGeometry(pts, 128);
}

function makeEnvironment(renderer, track) {
  const env = new Scene();
  const box = new BoxGeometry(1, 1, 1);
  const plane = new PlaneGeometry(1, 1);
  track.push(box, plane);
  const roomMat = new MeshBasicMaterial({ color: 0x060607, side: BackSide });
  track.push(roomMat);
  const room = new Mesh(box, roomMat);
  room.scale.setScalar(12);
  env.add(room);
  const panel = (w, h, x, y, z, color, power) => {
    const m = new MeshBasicMaterial({ color: new Color(color).multiplyScalar(power), side: DoubleSide });
    track.push(m);
    const p = new Mesh(plane, m);
    p.scale.set(w, h, 1);
    p.position.set(x, y, z);
    p.lookAt(0, 0, 0);
    env.add(p);
  };
  panel(4.0, 3.0, -3.4, 3.2, 3.6, 0xffffff, 4.5);   // key softbox, upper left front
  panel(0.28, 8.0, 1.6, 0.0, 5.6, 0xffffff, 7.0);   // tall strip in front -> vertical streak
  panel(0.3, 7.0, 5.4, 0.5, -0.5, 0xfff4e0, 3.5);   // right strip
  panel(9.0, 0.3, 0.0, 5.6, 0.0, 0xffffff, 4.0);    // top strip
  panel(5.0, 1.6, 3.0, -0.6, -5.4, AMBER, 1.6);     // amber rim panel behind, low (edges, not faces)
  panel(8.0, 8.0, 0.0, -5.6, 0.0, 0x2a2622, 0.5);   // floor bounce
  const pm = new PMREMGenerator(renderer);
  const rt = pm.fromScene(env, 0.02);
  pm.dispose();
  return rt;
}

export function mount(slot, state, opts) {
  const o = opts || {};
  const fill = o.frame === 'fill';
  // note: the whole app icon in 3D (spool + the note's stem and flag). The canvas grows past the slot by GROW on
  // each side so the spool keeps most of its size. The icon's bounds (x -1.29..2.13, y -1.30..2.85; note 18 % shorter than the icon's) are centred.
  const note = !!o.note && fill;
  const GROW = note ? 0.18 : 0;
  // centred on the slot (its found rings share that centre), fitting the slot's height
  const NV = 4.15 * (1 + 2 * GROW) / 0.98;
  const hx = note ? 0.5 - 0.42 / NV : fill ? 0.5 : HEAD_X;
  const hy = note ? 0.5 + 0.775 / NV : fill ? 0.5 : HEAD_Y;
  const VIEW_H = note ? NV : fill ? FILL_VIEW : VIEW;
  const BASE = Number.isFinite(o.baseSpin) ? o.baseSpin : 0.5;
  const EASE = Number.isFinite(o.spinEase) ? o.spinEase : 5;
  let resolveReady, rejectReady;
  const ready = new Promise((res, rej) => { resolveReady = res; rejectReady = rej; });
  ready.catch(() => {}); // a rejection is expected handling, never an unhandled error

  const track = [];
  let renderer = null, canvas = null, ro = null, envRT = null;
  let raf = 0, poll = 0, dead = false, isReady = false;
  const listeners = [];
  const on = (el, ev, fn, opt) => { el.addEventListener(ev, fn, opt); listeners.push([el, ev, fn, opt]); };

  function cleanup() {
    dead = true;
    if (raf) cancelAnimationFrame(raf);
    if (poll) clearTimeout(poll);
    raf = poll = 0;
    if (ro) ro.disconnect();
    for (const [el, ev, fn, opt] of listeners) el.removeEventListener(ev, fn, opt);
    listeners.length = 0;
    for (const d of track) { try { d.dispose(); } catch (e) { /* ignore */ } }
    track.length = 0;
    if (envRT) { envRT.dispose(); envRT = null; }
    if (renderer) {
      try { renderer.dispose(); renderer.forceContextLoss(); } catch (e) { /* ignore */ }
      renderer = null;
    }
    if (canvas && canvas.parentNode) canvas.parentNode.removeChild(canvas);
    slot.classList.remove('gl-on');
  }

  function fail(err) {
    if (dead) return;
    cleanup();
    if (!isReady) rejectReady(err instanceof Error ? err : new Error(String(err)));
  }

  try {
    canvas = document.createElement('canvas');
    canvas.className = 'reel-gl';
    canvas.setAttribute('aria-hidden', 'true');
    const cs = canvas.style;
    cs.position = 'absolute'; cs.inset = `${-GROW * 100}%`; cs.width = `${(1 + 2 * GROW) * 100}%`; cs.height = cs.width;
    cs.display = 'block'; cs.touchAction = 'auto';
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'low-power', premultipliedAlpha: true });
    renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = 1.0;
    slot.appendChild(canvas);

    const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const fine = typeof matchMedia === 'function' && matchMedia('(pointer: fine)').matches;

    // ---------- scene ----------
    const scene = new Scene();
    envRT = makeEnvironment(renderer, track);
    scene.environment = envRT.texture;
    scene.environmentRotation = new Euler(0, 0, 0);

    const camera = new PerspectiveCamera(22, 1, 0.1, 100);

    const hemi = new HemisphereLight(0xfff8ee, 0x1a1712, 0.9);
    const key = new DirectionalLight(0xffffff, 2.0);
    key.position.set(-2.5, 3.5, 3.0);
    const rim = new DirectionalLight(AMBER, 2.6);
    rim.position.set(3.0, 0.4, -3.5); // grazes the flange edges, keeps the cream faces cream
    const front = new DirectionalLight(0xffffff, 0.7);
    front.position.set(0.5, 0.3, 5);
    scene.add(hemi, key, rim, front);

    const maxAniso = renderer.capabilities.getMaxAnisotropy();
    const stripes = stripesTexture(); stripes.anisotropy = Math.min(8, maxAniso);
    const halo = haloTexture();
    track.push(stripes, halo);

    const flangeMat = new MeshPhysicalMaterial({ color: CREAM, roughness: 0.4, clearcoat: 1.0, clearcoatRoughness: 0.12 });
    const tapeMat = new MeshPhysicalMaterial({ color: 0xffffff, map: stripes, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.25 });
    const ghostMat = new MeshStandardMaterial({ color: 0xffffff, map: stripes, roughness: 0.4, transparent: true, opacity: 0, depthWrite: false });
    const coreMat = new MeshStandardMaterial({ color: 0x141418, roughness: 0.45, metalness: 0.4 });
    const holeMat = new MeshBasicMaterial({ color: 0x0b0b0d });
    const haloMat = new MeshBasicMaterial({ map: halo, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0 });
    track.push(flangeMat, tapeMat, ghostMat, coreMat, holeMat, haloMat);

    const flangeGeo = flangeGeometry();
    const tapeGeo = tapeSideGeometry();
    const coreGeo = new CylinderGeometry(CORE, CORE, G, 48, 1, true);
    const holeGeo = new CylinderGeometry(0.1, 0.1, 0.004, 40);
    const haloGeo = new PlaneGeometry(1, 1);
    track.push(flangeGeo, tapeGeo, coreGeo, holeGeo, haloGeo);

    // hierarchy: root (scale, hover tilt) > pose (roll -20deg on screen, elevation) > spin (own axle)
    const root = new Group();
    const pose = new Group(); pose.rotation.order = 'ZXY';
    const spin = new Group();
    root.add(pose); pose.add(spin);
    scene.add(root);

    const fy = G / 2 + FT / 2;
    const top = new Mesh(flangeGeo, flangeMat); top.position.y = fy;
    const bot = new Mesh(flangeGeo, flangeMat); bot.position.y = -fy;
    const tape = new Mesh(tapeGeo, tapeMat);
    const core = new Mesh(coreGeo, coreMat);
    const holeT = new Mesh(holeGeo, holeMat); holeT.position.y = G / 2 + FT + 0.001;
    const holeB = new Mesh(holeGeo, holeMat); holeB.position.y = -G / 2 - FT - 0.001;
    spin.add(top, bot, tape, core, holeT, holeB);

    // the note: the icon's stem and flag as cream tubes, upright on screen (they do not roll or spin), a little in
    // front of the drum like the icon draws them. Icon units -> world: (u - head) / 17.85, y up.
    let noteG = null;
    if (note) {
      // the stem is 18 % shorter than the icon's (his call): the flag moves down with the stem's top
      const U = 17.85, ux = (x) => (x - 42) / U, uy = (y) => (66 - y) / U, Z = 0.6, D = 9.23;
      const sr = 4 / U, fr = 3.5 / U;
      const stemGeo = new CylinderGeometry(sr, sr, uy(9.75 + D) - uy(61), 32, 1, true);
      const capGeo = new SphereGeometry(1, 32, 16);
      const curve = new CubicBezierCurve3(new Vector3(ux(58), uy(9.75 + D), Z), new Vector3(ux(70.5), uy(12.25 + D), Z),
        new Vector3(ux(80.5), uy(22.25 + D), Z), new Vector3(ux(75.5), uy(39.75 + D), Z));
      const flagGeo = new TubeGeometry(curve, 48, fr, 24, false);
      track.push(stemGeo, capGeo, flagGeo);
      noteG = new Group();
      const stem = new Mesh(stemGeo, flangeMat); stem.position.set(ux(58), (uy(9.75 + D) + uy(61)) / 2, Z);
      const c1 = new Mesh(capGeo, flangeMat); c1.scale.setScalar(sr); c1.position.set(ux(58), uy(61), Z);
      const c2 = new Mesh(capGeo, flangeMat); c2.scale.setScalar(sr); c2.position.set(ux(58), uy(9.75 + D), Z);
      const c3 = new Mesh(capGeo, flangeMat); c3.scale.setScalar(fr); c3.position.set(ux(75.5), uy(39.75 + D), Z);
      noteG.add(stem, c1, c2, new Mesh(flagGeo, flangeMat), c3);
      // it rings from the stem's foot (where it meets the spool), like a struck tuning fork
      const pivot = new Group(); pivot.position.set(ux(58), uy(61), Z);
      noteG.position.set(-ux(58), -uy(61), -Z);
      pivot.add(noteG); root.add(pivot); noteG = pivot;
    }
    // state.ring: bump it (any new number) to make the note ring once: two wobbles that die away + a small swell
    let ringSeen = state.ring, ringT = 99;
    function ringNote(dt) {
      if (!noteG) return;
      if (state.ring !== ringSeen) { ringSeen = state.ring; ringT = 0; }
      ringT += dt;
      const k = Math.min(1, ringT / 0.64), env = (1 - k) ** 0.7; // two full swings, then still
      noteG.rotation.z = 0.16 * env * Math.sin(k * Math.PI * 4);
      noteG.rotation.x = 0.05 * env * Math.sin(k * Math.PI * 4);
      noteG.scale.setScalar(1 + 0.08 * Math.exp(-ringT * 4) * (ringT < 2.2 ? 1 : 0));
    }

    // stripe smear on fast spin: faint copies of the drum trailing the motion
    const GHOSTS = 3;
    const ghosts = [];
    for (let i = 0; i < GHOSTS; i++) {
      const gm = new Mesh(tapeGeo, ghostMat);
      gm.scale.set(1.003 + i * 0.001, 1, 1.003 + i * 0.001);
      gm.visible = false;
      spin.add(gm);
      ghosts.push(gm);
    }

    // where the tape leaves the drum: its right edge at mid-height (the page draws the strand from there)
    const pExit = new Vector3(), pDir = new Vector3(), pTop = new Vector3(), tmpV = new Vector3();
    function updateExit(rt) {
      const rm = rt * (TR - WAIST) / TR; // concave middle of the drum
      pExit.set(rm, 0, 0);
      pDir.set(rm + 0.25, 0, 0);
      pTop.set(rm, G / 2, 0);
    }

    const haloMesh = new Mesh(haloGeo, haloMat);
    haloMesh.renderOrder = -10;
    scene.add(haloMesh);

    // ---------- sizing ----------
    let W = 0, H = 0, aspect = 1;
    function resize() {
      const w = Math.max(1, Math.round(slot.clientWidth * (1 + 2 * GROW)));
      const h = Math.max(1, Math.round(slot.clientHeight * (1 + 2 * GROW)));
      if (w === W && h === H) return false;
      W = w; H = h; aspect = w / h;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      renderer.setSize(w, h, false);
      camera.aspect = aspect;
      return true;
    }
    resize();

    // ---------- input ----------
    let hoverX = 0, hoverY = 0, tiltX = 0, tiltY = 0;
    let dragging = false, dragId = -1, lastX = 0, lastT = 0, dragVel = 0, flick = 0, dragDelta = 0;
    if (fine) {
      canvas.style.cursor = 'grab';
      on(canvas, 'pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        const r = canvas.getBoundingClientRect();
        hoverX = clamp(((e.clientX - r.left) / r.width) * 2 - 1, -1, 1);
        hoverY = clamp(((e.clientY - r.top) / r.height) * 2 - 1, -1, 1);
        if (dragging && e.pointerId === dragId) {
          const now = performance.now();
          const d = ((e.clientX - lastX) / Math.max(120, r.width)) * 4.2;
          dragDelta += d;
          const dt = Math.max(1, now - lastT) / 1000;
          dragVel = lerp(dragVel, d / dt, 0.45);
          lastX = e.clientX; lastT = now;
        }
      });
      on(canvas, 'pointerleave', () => { if (!dragging) { hoverX = 0; hoverY = 0; } });
      on(canvas, 'pointerdown', (e) => {
        if (e.pointerType === 'touch' || e.button !== 0) return;
        e.preventDefault();
        dragging = true; dragId = e.pointerId; lastX = e.clientX; lastT = performance.now(); dragVel = 0;
        try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        canvas.style.cursor = 'grabbing';
      });
      const end = (e) => {
        if (!dragging || e.pointerId !== dragId) return;
        dragging = false;
        if (performance.now() - lastT > 90) dragVel = 0; // held still before release
        flick = clamp(dragVel, -14, 14);
        canvas.style.cursor = 'grab';
      };
      on(canvas, 'pointerup', end);
      on(canvas, 'pointercancel', end);
    }

    on(canvas, 'webglcontextlost', (e) => { e.preventDefault(); fail(new Error('webgl context lost')); });

    // ---------- animation ----------
    let angle = 0, scrollVel = 0, ps = 0, last = 0, time = 0, streak = 0, blurAmt = 0, woundS = -1;
    if (!state.exit || typeof state.exit !== 'object') state.exit = { x: 0, y: 0 };
    if (!state.tapeEnd || typeof state.tapeEnd !== 'object') state.tapeEnd = { sx: 0, sy: 0, x: 0, y: 0, dx: 1, dy: 0, w: 0 };
    const exit = state.exit, tapeEnd = state.tapeEnd;

    function project(v, out) {
      tmpV.copy(v); pose.localToWorld(tmpV); tmpV.project(camera);
      out[0] = (tmpV.x + 1) / 2; out[1] = (1 - tmpV.y) / 2;
    }
    const pa = [0, 0], pb = [0, 0];

    function frame(dt, iVal, pVal, still) {
      time += dt;
      const e = 1; // the page flies and scales the slot itself; intro is ignored
      ps = still ? pVal : ps + (pVal - ps) * (1 - Math.exp(-7 * dt));
      const pe = inOut(clamp(ps, 0, 1));
      const wTarget = clamp(state.wound == null ? 1 : +state.wound, 0, 1);
      woundS = (still || woundS < 0) ? wTarget : woundS + (wTarget - woundS) * (1 - Math.exp(-8 * dt));

      // turning about its own axle. angle > 0 = tape pays out to the right
      const sTarget = clamp(+state.spin || 0, -14, 14);
      scrollVel += (sTarget - scrollVel) * (1 - Math.exp(-EASE * dt));
      flick *= Math.exp(-1.7 * dt);
      let vel;
      if (dragging) {
        vel = dt > 0 ? dragDelta / dt : 0;
        angle += dragDelta;
        dragDelta = 0;
      } else {
        vel = clamp(BASE + scrollVel + flick, -14, 14);
        angle += vel * dt;
      }
      if (angle > 1e4 || angle < -1e4) angle %= TAU;
      spin.rotation.y = -angle;
      const speed = Math.abs(vel);

      // tape amount: the drum gets thinner side to side, flanges stay
      const rt = lerp(TR_EMPTY, TR, woundS);
      const k = rt / TR;
      tape.scale.set(k, 1, k);
      for (let i = 0; i < GHOSTS; i++) ghosts[i].scale.set(k * (1.003 + i * 0.001), 1, k * (1.003 + i * 0.001));

      // pose: always the icon's side view, -20deg on screen, seen from slightly above
      tiltX += (hoverY * 0.05 - tiltX) * (1 - Math.exp(-4 * dt));
      tiltY += (hoverX * 0.07 - tiltY) * (1 - Math.exp(-4 * dt));
      pose.rotation.set(ELEV + 0.04 * Math.sin(pe * Math.PI) + tiltX, 0, ROLL);
      root.rotation.set(0, tiltY + lerp(-0.05, 0.05, pe), 0);

      // camera
      const view = VIEW_H;
      const fov = 22;
      const dist = (view / 2) / Math.tan((fov * Math.PI) / 360);
      camera.position.set(0, 0, dist);
      camera.near = Math.max(0.05, dist - 6);
      camera.far = dist + 6;
      if (camera.fov !== fov) camera.fov = fov;
      // off-axis frustum: the spool stays at the world origin, seen straight on, drawn at the head spot
      camera.setViewOffset(W, H, W * (0.5 - hx), H * (0.5 - hy), W, H);

      // light sweep with p, wet gloss + moving streak with speed
      key.position.set(lerp(-3.0, 1.5, pe), 3.5, 3.0);
      streak += vel * dt * 0.05;
      scene.environmentRotation.y = -0.35 + pe * 0.9 + streak;
      const wet = smooth(1.5, 9, speed);
      flangeMat.clearcoatRoughness = lerp(0.12, 0.03, wet);
      flangeMat.envMapIntensity = 1 + wet * 0.6;
      tapeMat.clearcoat = lerp(0.35, 1.0, wet);
      tapeMat.clearcoatRoughness = lerp(0.25, 0.04, wet);
      tapeMat.envMapIntensity = 0.9 + wet * 0.5;

      // stripe smear
      blurAmt += (smooth(2.5, 10, speed) - blurAmt) * (1 - Math.exp(-6 * dt));
      const showGhost = blurAmt > 0.02;
      const spread = Math.min(0.5, speed / 30);
      const sgn = vel >= 0 ? 1 : -1;
      for (let i = 0; i < GHOSTS; i++) {
        ghosts[i].visible = showGhost;
        ghosts[i].rotation.y = sgn * spread * (i + 1) / GHOSTS;
      }
      ghostMat.opacity = 0.3 * blurAmt;

      updateExit(rt);
      if (!still) ringNote(dt);
      haloMat.opacity = 0.4 + 0.3 * wet;
      const hs = Math.min(4.6, view * 0.95);
      haloMesh.scale.set(hs, hs, 1);

      // hand-over point for the page's SVG tape
      root.updateMatrixWorld(true);
      project(pExit, pa);
      exit.x = pa[0] * W; exit.y = pa[1] * H;       // CSS px from the slot's top-left
      tapeEnd.sx = tapeEnd.x = pa[0]; tapeEnd.sy = tapeEnd.y = pa[1];
      project(pDir, pb);
      const ddx = (pb[0] - pa[0]) * W, ddy = (pb[1] - pa[1]) * H, dl = Math.hypot(ddx, ddy) || 1;
      tapeEnd.dx = ddx / dl; tapeEnd.dy = ddy / dl;
      project(pTop, pb);
      tapeEnd.w = 2 * Math.hypot((pb[0] - pa[0]) * W, (pb[1] - pa[1]) * H) / H; // drum height / slot height

      renderer.render(scene, camera);
      if (!isReady) {
        isReady = true;
        slot.classList.add('gl-on');
        resolveReady();
      }
    }

    function tick(now) {
      raf = 0;
      if (dead) return;
      if (!state.visible) { last = 0; schedulePoll(); return; }
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      try { frame(dt, +state.intro || 0, +state.p || 0, false); } catch (err) { fail(err); return; }
      raf = requestAnimationFrame(tick);
    }
    function schedulePoll() {
      if (poll || dead) return;
      poll = setTimeout(() => {
        poll = 0;
        if (dead) return;
        if (state.visible) raf = requestAnimationFrame(tick); else schedulePoll();
      }, 120);
    }

    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => {
        if (dead) return;
        if (resize() && reduce && isReady) { try { frame(0, 1, 0, true); } catch (err) { fail(err); } }
      });
      ro.observe(slot);
    }

    if (reduce) frame(0, 1, 0, true);
    else raf = requestAnimationFrame(tick);
  } catch (err) {
    fail(err);
  }

  return {
    ready,
    destroy() {
      if (dead) return;
      const wasReady = isReady;
      cleanup();
      if (!wasReady) rejectReady(new Error('destroyed'));
    }
  };
}
