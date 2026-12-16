// 3D grain space: every block is a billboard at (ring density, fibre slope, ring band tilt).
// three.js is loaded only when this view is opened, so the rest of the app works without it.
let T = null, OC = null, st = null;

async function lib() {
  if (!T) { T = await import('three'); OC = (await import('three/addons/controls/OrbitControls.js')).OrbitControls; }
}

const SIDE = 2;                                       // the box is 2 units on each side
const sqrtA = v => Math.sqrt(Math.max(0, v));

function textSprite(text, { size = 26, color = '#334', weight = '500', h = 0.075 } = {}) {
  const c = document.createElement('canvas'), x = c.getContext('2d'), f = `${weight} ${size}px -apple-system,Segoe UI,sans-serif`;
  x.font = f; const w = Math.ceil(x.measureText(text).width) + 8; c.width = w; c.height = size + 10;
  x.font = f; x.fillStyle = color; x.textBaseline = 'middle'; x.fillText(text, 4, c.height/2);
  const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
  const s = new T.Sprite(new T.SpriteMaterial({ map: tx, depthTest: false, transparent: true })); s.scale.set(h*w/c.height, h, 1); s.renderOrder = 5; return s;
}

function setup(host) {
  const R = new T.WebGLRenderer({ antialias: true, alpha: true }); R.setPixelRatio(Math.min(2, devicePixelRatio || 1));
  R.domElement.style.display = 'block'; R.domElement.style.width = '100%'; host.appendChild(R.domElement);
  const cam = new T.PerspectiveCamera(36, 1, 0.05, 50); cam.position.set(3.1, 2.1, 3.6);
  const ctl = new OC(cam, R.domElement); ctl.enableDamping = false; ctl.target.set(0, 0, 0); ctl.update();
  const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0.05, 50);
  const s = { host, R, cam, persp: cam, ortho, ctl, kind: '3d', scene: new T.Scene(), group: null, sprites: [], ray: new T.Raycaster(), opt: null };
  const draw = () => R.render(s.scene, s.cam); s.draw = draw; ctl.addEventListener('change', draw);
  const pickAt = e => { const r = R.domElement.getBoundingClientRect(), p = new T.Vector2((e.clientX - r.left)/r.width*2 - 1, -(e.clientY - r.top)/r.height*2 + 1);
    s.ray.setFromCamera(p, s.cam); const h = s.ray.intersectObjects(s.sprites, false)[0]; return h ? h.object.userData : null; };
  let down = null;
  R.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
  R.domElement.addEventListener('pointermove', e => { const u = pickAt(e); R.domElement.style.cursor = u ? 'pointer' : 'grab'; if (u) s.opt.tip(e, u); else s.opt.hide(); });
  R.domElement.addEventListener('pointerleave', () => s.opt.hide());
  R.domElement.addEventListener('pointerup', e => { if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return; const u = pickAt(e); if (u) { s.opt.hide(); s.opt.pick(u); } });
  return s;
}

export const VIEWS3 = { '3d': [3.1, 2.1, 3.6], top: [0, -5.2, 0], front: [0, 0, 5.2], side: [-5.2, 0, 0] };
// Top / Front / Side are flat (orthographic, no perspective) and do not rotate; 3D is a free perspective view.
const ALONG = { top: 1, front: 2, side: 0 };   // the axis each flat view looks along
function aspectFit() { const o = st.ortho, a = st.aspect || 1, h = 1.32; [o.left, o.right, o.top, o.bottom] = a >= 1 ? [-h*a, h*a, h, -h] : [-h, h, h/a, -h/a]; o.updateProjectionMatrix(); }
export function view3d(kind) { if (!st) return; st.kind = VIEWS3[kind] ? kind : '3d'; const flat = st.kind !== '3d', p = VIEWS3[st.kind];
  st.cam = flat ? st.ortho : st.persp; st.ctl.object = st.cam; st.ctl.enableRotate = !flat;
  if (flat) { aspectFit(); st.ortho.zoom = 1; st.ortho.up.set(0, st.kind === 'top' ? 0 : 1, st.kind === 'top' ? 1 : 0); st.ortho.position.set(p[0], p[1], p[2]); st.ortho.updateProjectionMatrix(); }
  else { const d = st.fitD || 1; st.persp.position.set(p[0]*d, p[1]*d, p[2]*d); }
  st.ctl.target.set(0, 0, 0); st.ctl.update();
  // hide what the flat view looks straight down on: that axis' ticks/name and its boundary plane
  applyVis(); st.draw(); }
function applyVis() { const flat = st.kind !== '3d'; if (st.group) st.group.traverse(o => { if (o.userData && o.userData.axis !== undefined) o.visible = !flat || o.userData.axis !== ALONG[st.kind]; }); }

/* rows: block rows; opt = { W, H, ax: [x, y(up), z] each {key, name, cut, sqrt}, face(r) -> canvas, frame(r) -> css colour,
   label(r), bound, tip(e, row), hide(), pick(row) } */
let gen = 0;
export async function draw3d(host, rows, opt) {
  const my = ++gen;
  await lib(); if (my !== gen) return;
  if (!st || st.host !== host || !host.contains(st.R.domElement)) { host.innerHTML = ''; st = setup(host); }
  st.opt = opt; const { R, persp: cam, scene } = st;
  R.setSize(opt.W, opt.H); st.aspect = opt.W/opt.H; cam.aspect = st.aspect; cam.updateProjectionMatrix(); aspectFit();
  if (st.group) { st.group.traverse(o => { if (o.material) { o.material.map?.dispose(); o.material.dispose(); } o.geometry?.dispose(); }); scene.remove(st.group); }
  const G = new T.Group(); scene.add(G); st.group = G; st.sprites = [];
  // axis scales: values -> [-1, 1]
  const sc = opt.ax.map(a => { const f = a.sqrt ? sqrtA : v => v, vs = rows.map(r => f(r[a.key])).concat(f(a.cut)), lo = Math.min(...vs), hi = Math.max(...vs), pad = (hi - lo || 1)*0.08;
    const l = a.sqrt ? Math.max(0, lo - pad) : lo - pad, h = hi + pad; return { f, l, h, m: v => ((f(v) - l)/(h - l) - 0.5)*SIDE }; });
  const P = r => new T.Vector3(sc[0].m(r[opt.ax[0].key]), sc[1].m(r[opt.ax[1].key]), sc[2].m(r[opt.ax[2].key]));
  // box, ticks and axis names
  const H = SIDE/2, box = new T.LineSegments(new T.EdgesGeometry(new T.BoxGeometry(SIDE, SIDE, SIDE)), new T.LineBasicMaterial({ color: 0xc9ced6 })); G.add(box);
  const floor = new T.GridHelper(SIDE, 8, 0xe3e6ea, 0xe3e6ea); floor.position.y = -H; G.add(floor);
  const SQT = [0, 2, 5, 10, 20, 40, 80], nice = (lo, hi) => { const st = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20].find(s => (hi - lo)/s <= 5) || 50, o = []; for (let v = Math.ceil(lo/st)*st; v <= hi + 1e-9; v += st) o.push(+v.toFixed(4)); return o; };
  const ticks = i => { const s = sc[i]; return opt.ax[i].sqrt ? SQT.filter(v => Math.sqrt(v) >= s.l && Math.sqrt(v) <= s.h) : nice(s.l, s.h); };
  const at = (i, v) => { const s = sc[i]; return ((s.f(v) - s.l)/(s.h - s.l) - 0.5)*SIDE; };
  for (const v of ticks(0)) { const t = textSprite(String(v), { size: 22, color: '#778' }); t.userData.axis = 0; t.position.set(at(0, v), -H - 0.07, H + 0.08); G.add(t); }
  for (const v of ticks(1)) { const t = textSprite(String(v), { size: 22, color: '#778' }); t.userData.axis = 1; t.position.set(-H - 0.1, at(1, v), H + 0.05); G.add(t); }
  for (const v of ticks(2)) { const t = textSprite(String(v), { size: 22, color: '#778' }); t.userData.axis = 2; t.position.set(H + 0.1, -H - 0.07, at(2, v)); G.add(t); }
  const n0 = textSprite(opt.ax[0].name, { size: 26, weight: '600', color: '#223', h: 0.09 }); n0.position.set(0, -H - 0.2, H + 0.2); n0.userData.axis = 0; G.add(n0);
  const n1 = textSprite(opt.ax[1].name, { size: 26, weight: '600', color: '#223', h: 0.09 }); n1.position.set(-H - 0.15, H + 0.14, H); n1.userData.axis = 1; G.add(n1);
  const n2 = textSprite(opt.ax[2].name, { size: 26, weight: '600', color: '#223', h: 0.09 }); n2.position.set(H + 0.25, -H - 0.2, 0); n2.userData.axis = 2; G.add(n2);
  // category boundary planes
  if (opt.bound) opt.ax.forEach((a, i) => { const v = at(i, a.cut); if (Math.abs(v) > H) return;
    const pl = new T.Mesh(new T.PlaneGeometry(SIDE, SIDE), new T.MeshBasicMaterial({ color: 0xe05a8a, transparent: true, opacity: 0.07, side: T.DoubleSide, depthWrite: false }));
    if (i === 0) { pl.rotation.y = Math.PI/2; pl.position.x = v; } else if (i === 1) { pl.rotation.x = Math.PI/2; pl.position.y = v; } else pl.position.z = v;
    pl.userData.axis = i; G.add(pl); const ed = new T.LineSegments(new T.EdgesGeometry(pl.geometry), new T.LineBasicMaterial({ color: 0xe05a8a, transparent: true, opacity: 0.5 })); ed.position.copy(pl.position); ed.rotation.copy(pl.rotation); ed.userData.axis = i; G.add(ed);
    const lb = textSprite(`${a.cut}`, { size: 22, color: '#b0336a' }); const p = [0, 0, 0]; p[i] = v; if (i === 0) { p[1] = H + 0.06; p[2] = -H; } else if (i === 1) { p[0] = H; p[2] = -H - 0.04; } else { p[0] = -H; p[1] = H + 0.06; }
    lb.position.set(...p); lb.userData.axis = i; G.add(lb); });
  // the blocks: billboard with the photo, a frame coloured by the outcome, and a drop line to the floor
  const s3 = opt.mm;
  for (const r of rows) { const c = opt.face(r); if (!c) continue;
    const tx = new T.CanvasTexture(c); tx.colorSpace = T.SRGBColorSpace; tx.anisotropy = 4;
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tx, transparent: true })); const p = P(r); sp.position.copy(p);
    sp.scale.set(c.width*s3, c.height*s3, 1); sp.userData = r; G.add(sp); st.sprites.push(sp);
    const lb = textSprite(r.label, { size: 24, weight: '600', color: '#223', h: 0.06 }); lb.position.set(p.x, p.y + c.height*s3/2 + 0.04, p.z); G.add(lb);
    const dl = new T.Line(new T.BufferGeometry().setFromPoints([p, new T.Vector3(p.x, -H, p.z)]), new T.LineDashedMaterial({ color: 0xb8bec7, dashSize: 0.03, gapSize: 0.03 })); dl.computeLineDistances(); G.add(dl); }
  // fit: distance so the box's bounding sphere fills the canvas
  const rad = Math.sqrt(3)*H*1.08, fov = cam.fov*Math.PI/180, hf = Math.min(fov, 2*Math.atan(Math.tan(fov/2)*cam.aspect)), D = rad/Math.sin(hf/2);
  const was = st.fitD; st.fitD = D/Math.hypot(...VIEWS3['3d']);
  if (!was || opt.reset) view3d(opt.reset || '3d'); else { if (st.kind !== '3d') aspectFit(); applyVis(); st.draw(); }
}
