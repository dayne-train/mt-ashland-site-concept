/* The Mt. Ashland map: one model, two views.
   "3D" orbits the mountain; "Trail map" is the same model seen from straight above with the summit
   at the top, the way the printed trail map faces. Both read lift and run status from one place.

   Why it stays fast: the ground is a single mesh with a single painted texture (snow, shade and
   every tree's shadow are baked in by tools/bake.py), so there are no lights to compute and the
   whole scene is a handful of draw calls. Nothing is fetched while you move, so it works on the
   hill with no signal once the page is loaded. */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { DAY, LIFT_WORDS, LEVEL_WORDS, liftState, runState, sign, feet } from './day.js';

const EXAG = 1.25;          // vertical stretch, so pitch reads on a small screen
const CABLE_UP = 9;         // lift cable height above the snow, meters
const stage = document.getElementById('stage');
const labelBox = document.getElementById('labels');
const site = document.documentElement.classList.contains('site');   // inside a page of the website concept
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rad = THREE.MathUtils.degToRad;

const [m, heightBuf, texture] = await Promise.all([
  fetch('data/mountain.json').then(r => r.json()),
  fetch('data/height.bin').then(r => r.arrayBuffer()),
  new THREE.TextureLoader().loadAsync('data/surface.webp'),
]);

/* ---------- Ground */
const S = m.frame.sizeM, G = m.frame.grid, N = G + 1, CELL = S / G, HALF = S / 2;
const H = new Float32Array(N * N);
{
  const raw = new Uint16Array(heightBuf), span = (m.frame.maxM - m.frame.minM) * EXAG / 65535;
  for (let i = 0; i < H.length; i++) H[i] = raw[i] * span;
}

/* Height of the drawn surface at a point, matching the mesh's triangles exactly. */
function heightAt(x, z) {
  const c = Math.min(Math.max((x + HALF) / CELL, 0), G - 1e-4);
  const r = Math.min(Math.max((z + HALF) / CELL, 0), G - 1e-4);
  const c0 = c | 0, r0 = r | 0, fc = c - c0, fr = r - r0, i = r0 * N + c0;
  const a = H[i], b = H[i + N], e = H[i + 1], d = H[i + N + 1];
  return fc + fr <= 1 ? a + (e - a) * fc + (b - a) * fr : d + (b - d) * (1 - fc) + (e - d) * (1 - fr);
}
/* Map meters (east, north from the southwest corner) to the scene: x east, y up, z south. */
const toWorld = ([x, y], up = 0) => {
  const wx = x - HALF, wz = HALF - y;
  return new THREE.Vector3(wx, heightAt(wx, wz) + up, wz);
};

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
stage.append(renderer.domElement);
const scene = new THREE.Scene();
const WASH = 0.5, wash = { value: 0 };       // how far the trail map fades the painted ground
scene.fog = new THREE.Fog(new THREE.Color('#3f8fc4'), 1, 2);
const camera = new THREE.PerspectiveCamera(34, 1, 20, 60000);

{
  const pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2), idx = new Uint32Array(G * G * 6);
  for (let r = 0, p = 0, u = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      pos[p++] = c * CELL - HALF; pos[p++] = H[r * N + c]; pos[p++] = r * CELL - HALF;
      uv[u++] = c / G; uv[u++] = 1 - r / G;
    }
  }
  for (let r = 0, k = 0; r < G; r++) {
    for (let c = 0; c < G; c++) {
      const a = r * N + c, b = a + N;
      idx[k++] = a; idx[k++] = b; idx[k++] = a + 1;
      idx[k++] = b; idx[k++] = b + 1; idx[k++] = a + 1;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  // The trail map washes the painted ground toward pale snow, so the forest sits back and the runs read first.
  const paint = new THREE.MeshBasicMaterial({ map: texture, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.uWash = wash;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uWash;\nvoid main() {')
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\n  gl_FragColor.rgb = mix(gl_FragColor.rgb, vec3(0.80, 0.86, 0.88), uWash);');
  };
  scene.add(new THREE.Mesh(geo, paint));

  // The cut sides of the block.
  const FLOOR = -90, sp = [], sc = [], si = [];
  const top = new THREE.Color('#1b2f3c'), low = new THREE.Color('#0d1a23');
  const edge = (cells) => {
    const base = sp.length / 3;
    cells.forEach(([r, c]) => {
      const x = c * CELL - HALF, z = r * CELL - HALF;
      sp.push(x, H[r * N + c], z, x, FLOOR, z);
      sc.push(top.r, top.g, top.b, low.r, low.g, low.b);
    });
    for (let i = 0; i < cells.length - 1; i++) { const a = base + i * 2; si.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  };
  const line = Array.from({ length: N }, (_, i) => i);
  edge(line.map(c => [0, c])); edge(line.map(c => [G, c])); edge(line.map(r => [r, 0])); edge(line.map(r => [r, G]));
  const sides = new THREE.BufferGeometry();
  sides.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  sides.setAttribute('color', new THREE.Float32BufferAttribute(sc, 3));
  sides.setIndex(si);
  scene.add(new THREE.Mesh(sides, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
}

/* ---------- Runs and lifts, drawn as map lines that keep their width as you zoom */
function drape(pts, up = 2.5, step = 6) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let k = i === 0 ? 0 : 1; k <= n; k++) out.push(toWorld([x0 + (x1 - x0) * k / n, y0 + (y1 - y0) * k / n], up));
  }
  return out;
}
const mats = [];
function lines(paths, { color = '#fff', colors = null, width = 3, dashed = false, opacity = 1, order = 1 } = {}) {
  const pos = [], col = [];
  paths.forEach((path, i) => {
    const c = colors && colors[i];
    for (let k = 0; k < path.length - 1; k++) {
      pos.push(path[k].x, path[k].y, path[k].z, path[k + 1].x, path[k + 1].y, path[k + 1].z);
      if (c) col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
  });
  const geo = new LineSegmentsGeometry();
  geo.setPositions(pos.length ? pos : [0, 0, 0, 0, 0, 0]);
  if (colors) geo.setColors(col.length ? col : [0, 0, 0, 0, 0, 0]);
  const mat = new LineMaterial({
    color: colors ? '#fff' : color, vertexColors: !!colors, linewidth: width, worldUnits: false,
    dashed, dashSize: 16, gapSize: 12, depthWrite: false, transparent: true, opacity,   // all blended, so draw order is ours
  });
  mat.userData.width = width;
  mats.push(mat);
  const obj = new LineSegments2(geo, mat);
  if (dashed) obj.computeLineDistances();
  obj.renderOrder = order;
  obj.visible = pos.length > 0;
  scene.add(obj);
  return obj;
}

const INK = new THREE.Color('#14242f');
const LEVEL_COLOR = { green: new THREE.Color('#1f9d55'), blue: new THREE.Color('#1d5fc4'), black: new THREE.Color('#0b0f1f'), double: new THREE.Color('#0b0f1f') };
const UNRATED = new THREE.Color('#3c4c57');

/* A run mapped as a line draws as a line. A bowl or glade mapped as an area gets a name only, and
   its outline shows when you pick it: a loop drawn around open terrain reads as a road. */
for (const run of m.runs) {
  run.drawn = run.lines.map(l => drape(l));
  run.paths = [...run.drawn, ...run.areas.map(a => drape([...a, a[0]]))];
  run.state = runState(run);
  run.color = LEVEL_COLOR[run.level] || UNRATED;
}
const listed = m.runs.filter(r => r.pod), openRuns = listed.filter(r => r.state.open), shutRuns = listed.filter(r => !r.state.open);
const flat = (runs) => runs.flatMap(r => r.drawn);
const tint = (runs) => runs.flatMap(r => r.drawn.map(() => r.color));
lines(flat(m.runs.filter(r => !r.pod)), { color: '#52636e', width: 1.6, order: 1 });
lines(flat(openRuns), { color: '#ffffff', width: 5.6, opacity: 0.94, order: 2 });
lines(flat(openRuns), { colors: tint(openRuns), width: 3.2, order: 3 });
lines(flat(shutRuns), { color: '#66757e', width: 2.2, dashed: true, order: 3 });

for (const lift of m.lifts) {
  lift.state = liftState(lift.id);
  lift.path = [lift.line[0], ...lift.towers, lift.line[1]].map(p => toWorld(p, CABLE_UP));
  lift.path[0].y -= 5; lift.path[lift.path.length - 1].y -= 5;         // terminals sit lower
  lift.paths = [lift.path];
  lift.dist = [0];
  for (let i = 1; i < lift.path.length; i++) lift.dist.push(lift.dist[i - 1] + lift.path[i].distanceTo(lift.path[i - 1]));
  lift.color = lift.state === 'open' ? INK : new THREE.Color('#b42318');
}
lines(m.lifts.map(l => l.path), { color: '#ffffff', width: 5.2, order: 4 });
lines(m.lifts.map(l => l.path), { colors: m.lifts.map(l => l.color), width: 2.6, order: 5 });
{
  const p = [];
  for (const lift of m.lifts) for (let i = 1; i < lift.path.length - 1; i++) {
    const t = lift.path[i];
    p.push(t.x, t.y - CABLE_UP - 2, t.z, t.x, t.y + 1.5, t.z);
  }
  const towers = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)),
    new THREE.LineBasicMaterial({ color: INK }));
  scene.add(towers);
}

/* Chairs ride the lifts that are turning. A lift on hold stands still: the map shows it. */
const turning = m.lifts.filter(l => l.state === 'open' && l.kind !== 'Learning carpet');
const CHAIR_GAP = 58, CHAIR_SPEED = calm ? 0 : 9;
turning.forEach(l => { l.chairs = Math.max(2, Math.floor(l.dist[l.dist.length - 1] / CHAIR_GAP)); });
const chairPos = new Float32Array(turning.reduce((n, l) => n + l.chairs, 0) * 3);
const chairGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(chairPos, 3));
{
  const cv = document.createElement('canvas'); cv.width = cv.height = 32;
  const g = cv.getContext('2d');
  g.beginPath(); g.arc(16, 16, 11, 0, Math.PI * 2); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 5; g.strokeStyle = '#14242f'; g.stroke();
  const dot = new THREE.CanvasTexture(cv); dot.colorSpace = THREE.SRGBColorSpace;
  const chairs = new THREE.Points(chairGeo, new THREE.PointsMaterial({ map: dot, size: 7.5, sizeAttenuation: false, transparent: true, alphaTest: 0.4, depthWrite: false }));
  chairs.renderOrder = 6; chairs.frustumCulled = false;
  scene.add(chairs);
}
let chairClock = 0;
function moveChairs(dt) {
  chairClock += dt * CHAIR_SPEED;
  let k = 0;
  for (const l of turning) {
    const total = l.dist[l.dist.length - 1], gap = total / l.chairs;
    for (let c = 0; c < l.chairs; c++) {
      const s = (c * gap + chairClock) % total;
      let i = 1; while (l.dist[i] < s) i++;
      const t = (s - l.dist[i - 1]) / (l.dist[i] - l.dist[i - 1]), a = l.path[i - 1], b = l.path[i];
      chairPos[k++] = a.x + (b.x - a.x) * t; chairPos[k++] = a.y + (b.y - a.y) * t - 2; chairPos[k++] = a.z + (b.z - a.z) * t;
    }
  }
  chairGeo.attributes.position.needsUpdate = true;
}
moveChairs(0);

/* Buildings: plain blocks with snow on the roof. The lodge wears the mountain's blue. */
{
  const pos = [], col = [], idx = [];
  const wall = new THREE.Color('#2b3b46'), lodgeWall = new THREE.Color('#005a96'), roof = new THREE.Color('#f3f7fa');
  for (const b of m.buildings) {
    const ring = b.ring.slice(0, -1).map(p => toWorld(p));
    if (ring.length < 3) continue;
    const y0 = Math.min(...ring.map(p => p.y)) - 1, y1 = Math.max(...ring.map(p => p.y)) + (b.lodge ? 10 : 5.5);
    const w = b.lodge ? lodgeWall : wall, base = pos.length / 3;
    ring.forEach(p => { pos.push(p.x, y0, p.z, p.x, y1, p.z); col.push(w.r, w.g, w.b, w.r, w.g, w.b); });
    for (let i = 0; i < ring.length; i++) {
      const a = base + i * 2, n = base + ((i + 1) % ring.length) * 2;
      idx.push(a, a + 1, n, a + 1, n + 1, n);
    }
    const cap = pos.length / 3;
    ring.forEach(p => { pos.push(p.x, y1, p.z); col.push(roof.r, roof.g, roof.b); });
    for (const t of THREE.ShapeUtils.triangulateShape(ring.map(p => new THREE.Vector2(p.x, p.z)), [])) idx.push(cap + t[0], cap + t[1], cap + t[2]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide })));
}

/* The picked run or lift, drawn over everything else. */
const pickedCasing = lines([], { color: '#ffffff', width: 10, order: 7 });
const pickedLine = lines([], { color: '#ffffff', width: 5.5, order: 8 });
function drawPicked(item) {
  for (const obj of [pickedCasing, pickedLine]) {
    obj.visible = !!item;
    if (!item) continue;
    const pos = [];
    for (const path of item.paths) for (let k = 0; k < path.length - 1; k++) pos.push(path[k].x, path[k].y + 0.6, path[k].z, path[k + 1].x, path[k + 1].y + 0.6, path[k + 1].z);
    obj.geometry.dispose();
    obj.geometry = new LineSegmentsGeometry().setPositions(pos);
  }
  if (item) pickedLine.material.color.copy(item.color);
}

/* ---------- Names */
const labels = [];
function label(html, cls, at, rank, item = null) {
  const el = document.createElement('div');
  el.className = 'lbl ' + cls;
  el.innerHTML = html;
  labelBox.append(el);
  const L = { el, at, rank, item, on: false, w: 0, h: 0, sx: 0, sy: 0, front: false };
  labels.push(L);
  return L;
}
for (const lift of m.lifts) {
  const mid = lift.path[0].clone().lerp(lift.path[lift.path.length - 1], 0.5); mid.y += 16;
  lift.label = label(lift.state === 'open' ? lift.name : `${lift.name} · ${LIFT_WORDS[lift.state].replace(/^On /, '')}`,
    'lbl--lift' + (lift.state === 'open' ? '' : ' hold'), mid, 1000 + lift.riseFt, lift);
}
for (const run of listed) {
  run.label = label(sign(run.level) + run.name, run.state.open ? '' : 'lbl--closed', toWorld(run.label, 12), run.lengthFt / 10, run);
}
const lots = m.places.filter(p => p.kind === 'parking').sort((a, b) => b.area - a.area);
for (const place of m.places) {
  if (place.kind === 'parking' && place !== lots[0]) continue;
  const text = place.kind === 'peak' ? `Summit ${feet(place.ft)}` : place.name;
  label(text, 'lbl--place', toWorld(place.at, place.kind === 'lodge' ? 22 : 12), 900);
}
const youAt = toWorld(m.you.at, 4);
const youEl = document.createElement('div');
youEl.className = 'you';
labelBox.append(youEl);

const measure = () => labels.forEach(L => { L.w = L.el.offsetWidth; L.h = L.el.offsetHeight; });
measure();
document.fonts.ready.then(measure);

const probe = new THREE.Vector3(), step = new THREE.Vector3();
/* Is a point hidden behind higher ground from where the camera is? */
function hidden(p) {
  step.copy(p).sub(camera.position);
  for (let i = 3; i < 24; i++) {
    probe.copy(camera.position).addScaledVector(step, i / 24);
    if (Math.abs(probe.x) < HALF && Math.abs(probe.z) < HALF && heightAt(probe.x, probe.z) > probe.y + 4) return true;
  }
  return false;
}
let lastSort = 0, youOn = false;
function placeLabels(now) {
  const w = stage.clientWidth, h = stage.clientHeight;
  const topEdge = site ? 8 : 96, bottomEdge = h - (site ? 8 : 64);
  for (const L of labels) {
    probe.copy(L.at).project(camera);
    L.sx = (probe.x * 0.5 + 0.5) * w; L.sy = (-probe.y * 0.5 + 0.5) * h; L.front = probe.z > -1 && probe.z < 1;
  }
  if (now - lastSort > 140) {
    lastSort = now;
    probe.copy(youAt).project(camera);
    const yx = (probe.x * 0.5 + 0.5) * w, yy = (-probe.y * 0.5 + 0.5) * h;
    const taken = site ? [] : [[yx - 16, yy - 16, yx + 16, yy + 16]];
    const order = labels.slice().sort((a, b) => (b.rank + (b.on ? 40 : 0) + (b.item === picked ? 1e6 : 0)) - (a.rank + (a.on ? 40 : 0) + (a.item === picked ? 1e6 : 0)));
    for (const L of order) {
      const x0 = L.sx - L.w / 2 - 4, x1 = L.sx + L.w / 2 + 4, y0 = L.sy - L.h - 9, y1 = L.sy;
      let show = L.front && x0 > 2 && x1 < w - 2 && y0 > topEdge && y1 < bottomEdge && !hidden(L.at);
      if (show) for (const t of taken) if (x0 < t[2] && x1 > t[0] && y0 < t[3] && y1 > t[1]) { show = false; break; }
      if (show) taken.push([x0, y0, x1, y1]);
      if (show !== L.on) { L.on = show; L.el.classList.toggle('on', show); }
    }
    probe.copy(youAt).project(camera);
    const see = !site && probe.z < 1 && !hidden(youAt);
    if (see !== youOn) { youOn = see; youEl.classList.toggle('on', see); }
  }
  for (const L of labels) if (L.on) L.el.style.transform = `translate3d(${(L.sx - L.w / 2).toFixed(1)}px,${(L.sy - L.h - 5).toFixed(1)}px,0)`;
  if (youOn) {
    probe.copy(youAt).project(camera);
    youEl.style.transform = `translate3d(${((probe.x * 0.5 + 0.5) * w).toFixed(1)}px,${((-probe.y * 0.5 + 0.5) * h).toFixed(1)}px,0)`;
  }
}

/* ---------- Camera */
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.09;
controls.screenSpacePanning = false;
controls.rotateSpeed = 0.55; controls.zoomSpeed = 0.9;
controls.minDistance = 260; controls.maxDistance = 14000;

const box = new THREE.Box3();
for (const item of [...listed, ...m.lifts]) for (const path of item.paths) for (const p of path) box.expandByPoint(p);
const SKI = { x: (box.min.x + box.max.x) / 2, z: (box.min.z + box.max.z) / 2, wide: box.max.x - box.min.x, deep: box.max.z - box.min.z };

const fitWide = meters => (meters / 2) / (Math.tan(rad(camera.fov / 2)) * camera.aspect);
const fitTall = meters => (meters / 2) / Math.tan(rad(camera.fov / 2));
const ground = (x, z) => new THREE.Vector3(x, heightAt(x, z), z);
const VIEWS = {
  // On a tall phone the 3D view opens closer, on the lifts, and you pan to the edges.
  '3d': () => ({ t: ground(SKI.x + 40, SKI.z + 60), r: Math.max(fitWide(SKI.wide * (camera.aspect < 0.8 ? 0.56 : 0.8)), fitTall(SKI.deep * 0.9)), phi: rad(61), theta: Math.PI - 0.5 }),
  trail: () => ({ t: ground(SKI.x, SKI.z), r: Math.max(fitWide(SKI.wide * (camera.aspect < 0.8 ? 0.9 : 1.06)), fitTall(SKI.deep * 1.5)), phi: 0.02, theta: Math.PI }),
};
let view = '3d', tween = null;
const off = new THREE.Vector3(), ball = new THREE.Spherical();
function pose() {
  ball.setFromVector3(off.copy(camera.position).sub(controls.target));
  return { t: controls.target.clone(), r: ball.radius, phi: ball.phi, theta: ball.theta };
}
function setPose(p) {
  off.setFromSphericalCoords(p.r, Math.max(p.phi, 0.02), p.theta);
  controls.target.copy(p.t);
  camera.position.copy(p.t).add(off);
  camera.lookAt(p.t);
}
function rules() {
  const flat = view === 'trail';
  controls.enableRotate = !flat;
  controls.minPolarAngle = flat ? 0.02 : rad(10);
  controls.maxPolarAngle = flat ? 0.02 : rad(80);
  // One finger always slides the map. Two fingers pinch to zoom, and in 3D also turn and tilt.
  controls.touches.ONE = THREE.TOUCH.PAN;
  controls.touches.TWO = flat ? THREE.TOUCH.DOLLY_PAN : THREE.TOUCH.DOLLY_ROTATE;
  controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
  controls.mouseButtons.RIGHT = THREE.MOUSE.ROTATE;
  // On the website a drag turns the mountain, and the wheel belongs to the page.
  if (site && !flat) { controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE; controls.mouseButtons.RIGHT = THREE.MOUSE.PAN; }
}
function fly(to, ms = 900) {
  const from = pose();
  let d = (to.theta - from.theta) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2;
  if (from.phi < 0.05) { from.theta = to.theta; d = 0; }            // straight above has no heading to keep
  controls.enabled = false;
  tween = { from, to: { ...to, theta: from.theta + d }, start: performance.now(), ms: calm ? 1 : ms };
}
function stepTween(now) {
  const k = Math.min(1, (now - tween.start) / tween.ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  const { from, to } = tween;
  setPose({ t: from.t.clone().lerp(to.t, e), r: from.r + (to.r - from.r) * e, phi: from.phi + (to.phi - from.phi) * e, theta: from.theta + (to.theta - from.theta) * e });
  if (k === 1) { tween = null; rules(); controls.enabled = true; controls.update(); }
}
function setView(next, ms) {
  view = next;
  document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
  if (picked) fly(frame(picked), ms); else fly(VIEWS[view](), ms);
}
/* A camera pose that frames one run or lift, keeping the current view's angle. */
function frame(item) {
  const b = new THREE.Box3();
  for (const path of item.paths) for (const p of path) b.expandByPoint(p);
  const c = b.getCenter(new THREE.Vector3()), size = Math.max(b.max.x - b.min.x, b.max.z - b.min.z, 260);
  const home = VIEWS[view](), now = pose();
  return { t: ground(c.x, c.z), r: Math.min(home.r, Math.max(fitWide(size * 1.9), 700)), phi: home.phi, theta: view === 'trail' ? home.theta : (now.phi < 0.1 ? home.theta : now.theta) };
}

/* ---------- Picking a run or lift, and its card */
const runFacts = (run) => `${feet(run.lengthFt)} long · ${feet(run.dropFt)} drop · ${run.pitchDeg}° average pitch · top at ${feet(run.topFt)}`;
let picked = null;
const card = { name: document.getElementById('card-name'), kind: document.getElementById('card-kind'), state: document.getElementById('card-state'), facts: document.getElementById('card-facts'), box: document.getElementById('card') };
function pick(item, move = true) {
  if (picked && picked.label) picked.label.el.classList.remove('lbl--picked');
  picked = item;
  drawPicked(item);
  document.body.classList.toggle('has-card', !!item);
  lastSort = 0;
  tell({ type: 'pick', item: describe(item) });
  if (!item) return;
  item.label.el.classList.add('lbl--picked');
  if (item.kind) {                                    // a lift
    card.name.textContent = item.name;
    card.kind.textContent = item.kind;
    card.state.innerHTML = item.state === 'open' ? '<span class="status">Open</span>'
      : `<span class="status status--hold">${LIFT_WORDS[item.state]}</span> <span class="muted">· ${DAY.alert?.updated || DAY.updated || ''}</span>`;
    card.facts.textContent = `${feet(item.riseFt)} of rise · top at ${feet(item.topFt)}`;
  } else {
    card.name.innerHTML = sign(item.level) + item.name;
    card.kind.textContent = [LEVEL_WORDS[item.level], `${item.pod} ${item.pod.includes('&') ? 'lifts' : 'lift'}`].filter(Boolean).join(' · ');
    card.state.innerHTML = item.state.open
      ? `<span class="status">Open</span>${item.state.groomed ? ' <span class="muted">· Groomed overnight</span>' : ''}`
      : `<span class="status status--closed">Closed</span> <span class="muted">${item.state.waitingOn ? `· Waiting on ${item.state.waitingOn}` : ''}</span>`;
    card.facts.textContent = runFacts(item);
  }
  document.body.style.setProperty('--card-h', card.box.offsetHeight + 'px');
  if (move) fly(frame(item), 800);
}

/* ---------- The iOS app: it draws its own controls and card, and talks to the map through here. */
const native = window.webkit?.messageHandlers?.map;
const tell = (msg) => {
  if (native) native.postMessage(msg);
  if (site) window.parent.postMessage(msg, location.origin);
};
function describe(item) {
  if (!item) return null;
  if (item.kind) return {
    id: item.id, name: item.name, level: null, kind: item.kind,
    status: item.state === 'open' ? 'open' : 'hold', statusWord: LIFT_WORDS[item.state],
    statusNote: item.state === 'open' ? '' : (DAY.alert?.updated || DAY.updated || ''),
    facts: `${feet(item.riseFt)} of rise · top at ${feet(item.topFt)}`,
  };
  return {
    id: item.id, name: item.name, level: item.level || null,
    kind: [LEVEL_WORDS[item.level], `${item.pod} ${item.pod.includes('&') ? 'lifts' : 'lift'}`].filter(Boolean).join(' · '),
    status: item.state.open ? 'open' : 'closed', statusWord: item.state.open ? 'Open' : 'Closed',
    statusNote: item.state.open ? (item.state.groomed ? 'Groomed overnight' : '') : item.state.waitingOn ? `Waiting on ${item.state.waitingOn}` : '',
    pod: item.pod,
    facts: runFacts(item),
  };
}
document.getElementById('card-close').addEventListener('click', () => pick(null));

const pickable = [...listed, ...m.lifts];
function hit(x, y) {
  const w = stage.clientWidth, h = stage.clientHeight;
  let best = null, bestD = 24 * 24;
  for (const item of pickable) {
    for (const path of item.paths) {
      for (let i = 0; i < path.length; i += 2) {
        probe.copy(path[i]).project(camera);
        if (probe.z > 1) continue;
        const dx = (probe.x * 0.5 + 0.5) * w - x, dy = (-probe.y * 0.5 + 0.5) * h - y, d = dx * dx + dy * dy;
        if (d < bestD) { bestD = d; best = item; }
      }
    }
  }
  return best;
}
let down = null;
renderer.domElement.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || tween) return;
  const still = Math.hypot(e.clientX - down.x, e.clientY - down.y) < 7 && performance.now() - down.t < 400;
  down = null;
  if (!still) return;
  const r = stage.getBoundingClientRect();
  pick(hit(e.clientX - r.left, e.clientY - r.top));
});

document.querySelectorAll('.seg button').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
document.getElementById('reset').addEventListener('click', () => { pick(null); fly(VIEWS[view]()); });
document.getElementById('locate').addEventListener('click', () => {
  const home = VIEWS[view](), now = pose();
  fly({ t: ground(youAt.x, youAt.z), r: 900, phi: home.phi, theta: view === 'trail' || now.phi < 0.1 ? home.theta : now.theta });
});

/* ---------- Size, loop */
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  mats.forEach(mat => mat.resolution.set(w, h));
}
new ResizeObserver(resize).observe(stage);
resize();

// Open on the whole mountain, or straight on what a link asked for (map.html#ariel, map.html#trail).
const ask = location.hash.slice(1);
const asked = pickable.find(i => i.id === ask);
if (ask === 'trail') view = 'trail';
document.querySelectorAll('.seg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
rules();
const start = VIEWS[view]();
if (asked) { setPose(start); pick(asked, false); setPose(frame(asked)); }
else if (calm || view === 'trail') setPose(start);
else { setPose({ ...start, r: start.r * 1.7, phi: rad(38), theta: start.theta - 0.5 }); fly(start, 1700); }
controls.update();

let paused = false;
function zoomBy(k) {
  const p = pose();
  fly({ ...p, r: THREE.MathUtils.clamp(p.r * k, controls.minDistance, controls.maxDistance) }, 260);
}
if (site) {
  controls.enableZoom = false;
  // A trackpad pinch arrives as a wheel with ctrl held: that one is meant for the map.
  stage.addEventListener('wheel', e => { if (e.ctrlKey && !controls.enableZoom) { e.preventDefault(); if (!tween) zoomBy(Math.exp(e.deltaY * 0.02)); } }, { passive: false });
}
let last = performance.now();
function tick(now) {
  requestAnimationFrame(tick);
  if (paused) return;
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (tween) stepTween(now); else controls.update();

  // Keep the point you orbit on the snow, inside the block, and the camera above the trees.
  const t = controls.target, cx = THREE.MathUtils.clamp(t.x, -HALF * 0.9, HALF * 0.9), cz = THREE.MathUtils.clamp(t.z, -HALF * 0.9, HALF * 0.9);
  const lift = tween ? 0 : (heightAt(cx, cz) - t.y) * 0.12;
  camera.position.x += cx - t.x; camera.position.z += cz - t.z; camera.position.y += lift;
  t.set(cx, t.y + lift, cz);
  if (Math.abs(camera.position.x) < HALF && Math.abs(camera.position.z) < HALF) {
    camera.position.y = Math.max(camera.position.y, heightAt(camera.position.x, camera.position.z) + 30);
  }
  wash.value += ((view === 'trail' ? WASH : 0) - wash.value) * Math.min(1, dt * 5);
  const far = camera.position.distanceTo(t);
  scene.fog.near = far * 1.05; scene.fog.far = far * 1.05 + 7000;
  // Lines thin out a little as you pull back, so the whole mountain is not a tangle.
  const thin = THREE.MathUtils.clamp(Math.sqrt(3400 / far), 0.6, 1.2);
  for (const mat of mats) mat.linewidth = mat.userData.width * thin;

  moveChairs(dt);
  placeLabels(now);
  renderer.render(scene, camera);
}
requestAnimationFrame(tick);
requestAnimationFrame(() => { stage.classList.add('ready'); document.getElementById('loading').classList.add('gone'); });

window.mtMap = {
  view: (next) => { if (next !== view) setView(next); },
  whole: () => { pick(null); fly(VIEWS[view]()); },
  me: () => document.getElementById('locate').click(),
  clear: () => pick(null),
  zoom: zoomBy,
  zoomable: (on) => { controls.enableZoom = on; },
  pause: (on) => { paused = on; },
  openName: (name) => { const item = pickable.find(i => i.name === name); if (item) pick(item); },
  open: (id) => { const item = pickable.find(i => i.id === id); if (item) pick(item); },
};
tell({ type: 'ready' });

