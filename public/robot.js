// Avatar 3D di Sonar: un robot umanoide che reagisce allo stato (ascolto, ragionamento, voce, esito).
// Modello "RobotExpressive" di Tomás Laulhé (CC0 1.0), modifiche di Don McCurdy, dagli esempi di Three.js.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const container = document.getElementById('stage-canvas');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// I colori vengono dal tema della pagina (variabili CSS in style.css): un solo posto per cambiarli.
const css = getComputedStyle(document.documentElement);
const themeColor = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
const COLORS = {
  idle: themeColor('--primary', '#ffc53d'),
  listening: themeColor('--secondary', '#4f8bff'),
  thinking: themeColor('--accent', '#b38cff'),
  speaking: themeColor('--primary', '#ffc53d'),
  ok: themeColor('--success', '#2fd27a'),
  info: themeColor('--primary', '#ffc53d'),
  partial: themeColor('--warning', '#ff8a3d'),
  error: themeColor('--danger', '#ff4d5e'),
};

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
} catch {
  container.classList.add('no-3d');
  throw new Error('WebGL non disponibile');
}
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.domElement.setAttribute('aria-hidden', 'true');
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x000000, 16, 34);
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
camera.position.set(0, 3, 12);

// Luci: ambiente freddo, luce principale, controluce colorata che segue lo stato.
scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x0b1020, 1.4));
const key = new THREE.DirectionalLight(0xffffff, 2.4);
key.position.set(3, 9, 7);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
scene.add(key);
const rim = new THREE.DirectionalLight(COLORS.idle, 2.2);
rim.position.set(-5, 5, -6);
scene.add(rim);
const glow = new THREE.PointLight(COLORS.idle, 12, 8, 1.6);
glow.position.set(0, 0.6, 1.5);
scene.add(glow);

// Piattaforma con anelli luminosi.
const floor = new THREE.Mesh(
  new THREE.CircleGeometry(3.6, 64),
  new THREE.MeshStandardMaterial({ color: 0x0c0d12, metalness: 0.4, roughness: 0.55 }),
);
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
scene.add(floor);

const ringMat = new THREE.MeshBasicMaterial({ color: COLORS.idle, transparent: true, opacity: 0.9 });
const ring = new THREE.Mesh(new THREE.RingGeometry(2.05, 2.18, 96), ringMat);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.01;
scene.add(ring);
const pulseMat = new THREE.MeshBasicMaterial({ color: COLORS.idle, transparent: true, opacity: 0.5, side: THREE.DoubleSide });
const pulse = new THREE.Mesh(new THREE.RingGeometry(1.9, 2.0, 96), pulseMat);
pulse.rotation.x = -Math.PI / 2;
pulse.position.y = 0.02;
scene.add(pulse);

const grid = new THREE.GridHelper(40, 40, 0x1a1c24, 0x101116);
grid.material.transparent = true;
grid.material.opacity = 0.35;
scene.add(grid);

// Aureola del "sto pensando": anelli e particelle che orbitano attorno alla testa.
const halo = new THREE.Group();
const haloMat = new THREE.MeshBasicMaterial({ color: COLORS.thinking, transparent: true, opacity: 0.85 });
for (let i = 0; i < 3; i++) {
  const t = new THREE.Mesh(new THREE.TorusGeometry(0.55 + i * 0.16, 0.022, 8, 96), haloMat);
  t.rotation.x = Math.PI / 2 + (i - 1) * 0.22;
  t.rotation.y = (i - 1) * 0.25;
  halo.add(t);
}
const orbs = [];
for (let i = 0; i < 6; i++) {
  const o = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 16), new THREE.MeshBasicMaterial({ color: 0xd9ceff }));
  halo.add(o);
  orbs.push(o);
}
halo.visible = false;
scene.add(halo);

// Stato
let mixer = null;
let model = null;
let headBone = null;
let face = null;
const actions = {};
let baseAction = null;
let current = 'idle';
let mood = 'idle';
let moodTimer = null;
const morphTarget = { Angry: 0, Surprised: 0, Sad: 0 };
const color = new THREE.Color(COLORS.idle);
const colorTarget = new THREE.Color(COLORS.idle);
const look = { x: 0, y: 0, tx: 0, ty: 0 };
const headOffset = { x: 0, y: 0, z: 0 };
let headHeight = 3.2;

// Bocca: il modello originale non ce l'ha. È una fessura scura con una barra luminosa che si apre quando Sonar parla.
let mouthBar = null;
let talking = false;
let mouthOpen = 0.1;
let mouthPulse = 0;

function roundedRect(w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  r = Math.min(r, h / 2, w / 2);
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return new THREE.ShapeGeometry(s, 12);
}

function headMeshList() {
  const list = [];
  model.traverse((o) => { if (o.isMesh && /^Head/.test(o.name)) list.push(o); });
  if (!list.length && face) list.push(face);
  return list;
}

function buildMouth() {
  // Three.js rinomina i nomi doppi (osso e mesh si chiamano entrambi "Head"): prendiamo tutte le mesh della testa.
  const headMeshes = headMeshList();
  if (!headMeshes.length || !headBone) return;
  model.updateMatrixWorld(true);
  const box = new THREE.Box3();
  for (const m of headMeshes) box.expandByObject(m);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const y = box.min.y + size.y * MOUTH_HEIGHT;
  // Un raggio dal davanti trova la superficie vera del viso a quell'altezza.
  const ray = new THREE.Raycaster(new THREE.Vector3(center.x, y, box.max.z + size.z), new THREE.Vector3(0, 0, -1));
  const hit = ray.intersectObjects(headMeshes, false)[0];
  const point = hit ? hit.point.clone() : new THREE.Vector3(center.x, y, box.max.z);
  point.z += size.z * 0.03;

  const w = size.x * 0.34;
  const h = size.x * 0.1;
  const mouth = new THREE.Group();
  const base = new THREE.Mesh(roundedRect(w, h, h / 2), new THREE.MeshBasicMaterial({ color: 0x050507 }));
  mouthBar = new THREE.Mesh(roundedRect(w * 0.8, h * 0.62, h * 0.31), new THREE.MeshBasicMaterial({ color: COLORS.idle }));
  mouthBar.position.z = size.z * 0.004;
  mouth.add(base, mouthBar);
  mouth.position.copy(point);
  scene.add(mouth);
  headBone.attach(mouth); // segue la testa, mantenendo la posizione attuale
}

const MOUTH_HEIGHT = 0.3; // altezza della bocca sul viso, dal basso (0) all'alto (1) della testa

// Introduzione: la telecamera arriva da lontano e il robot saluta.
let introRequested = false;
let introStart = null;
const camFinal = new THREE.Vector3();
const camStart = new THREE.Vector3();
const camTarget = new THREE.Vector3();
function startIntro() {
  if (!model) { introRequested = true; return; }
  introRequested = false;
  emote('Wave');
  if (reduced) return;
  introStart = clock.elapsedTime;
}

const EMOTES = new Set(['Jump', 'Yes', 'No', 'Wave', 'Punch', 'ThumbsUp']);

function fadeToBase(name = 'Idle', duration = 0.4) {
  const next = actions[name];
  if (!next || next === baseAction) return;
  next.reset().setEffectiveWeight(1).fadeIn(duration).play();
  baseAction?.fadeOut(duration);
  baseAction = next;
}

function emote(name) {
  const a = actions[name];
  if (!a) return;
  a.reset().fadeIn(0.2).play();
  baseAction?.fadeOut(0.2);
  const restore = (e) => {
    if (e.action !== a) return;
    mixer.removeEventListener('finished', restore);
    a.fadeOut(0.3);
    baseAction?.reset().fadeIn(0.3).play();
  };
  mixer.addEventListener('finished', restore);
}

function setMorphs(values) {
  for (const k of Object.keys(morphTarget)) morphTarget[k] = values[k] || 0;
}

/** API usata da app.js: idle | listening | thinking | speaking | ok | info | partial | error */
function setState(state) {
  if (!COLORS[state]) return;
  const previous = current;
  current = state;
  clearTimeout(moodTimer);
  halo.visible = state === 'thinking';

  if (state === 'listening') {
    mood = 'idle';
    setMorphs({ Surprised: 0.45 });
  } else if (state === 'thinking') {
    mood = 'idle';
    setMorphs({});
  } else if (state === 'idle') {
    mood = 'idle';
    setMorphs({});
  } else if (['ok', 'info', 'partial', 'error'].includes(state)) {
    mood = state;
    if (state === 'ok') { setMorphs({}); emote('ThumbsUp'); }
    if (state === 'info') { setMorphs({}); if (previous === 'thinking') emote('Yes'); }
    if (state === 'partial') { setMorphs({ Sad: 0.6 }); }
    if (state === 'error') { setMorphs({ Angry: 0.55 }); emote('No'); }
  }
  // Mentre parla mantiene il colore e l'espressione dell'esito.
  colorTarget.set(COLORS[state === 'speaking' ? mood : state]);
}

window.sonarRobot = {
  setState,
  get state() { return current; },
  /** true mentre la sintesi vocale sta davvero parlando (per muovere la bocca). */
  setTalking(on) { talking = on; },
  /** Impulso a ogni parola pronunciata, se il browser lo segnala. */
  pulse() { mouthPulse = Math.min(1, mouthPulse + 0.6); },
  /** Avvia il volo della telecamera e il saluto (chiamato alla fine dell'intro). */
  intro: () => startIntro(),
  /** Diagnostica: dove sta la bocca rispetto alla testa. */
  debugMouth() {
    if (!mouthBar) return { mouth: false, headBone: !!headBone };
    const p = mouthBar.getWorldPosition(new THREE.Vector3());
    const sc = mouthBar.getWorldScale(new THREE.Vector3());
    const box = new THREE.Box3();
    for (const m of headMeshList()) box.expandByObject(m);
    return { mouth: true, pos: p.toArray().map((v) => +v.toFixed(3)), scale: sc.toArray().map((v) => +v.toFixed(3)), headMin: box.min.toArray().map((v) => +v.toFixed(3)), headMax: box.max.toArray().map((v) => +v.toFixed(3)), meshes: headMeshList().map((m) => m.name) };
  },
};

// Caricamento del modello
new GLTFLoader().load(
  'models/RobotExpressive.glb',
  (gltf) => {
    model = gltf.scene;
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        if (o.morphTargetDictionary && 'Sad' in o.morphTargetDictionary) face = o;
      }
      if (o.isBone && o.name === 'Head') headBone = o;
    });
    scene.add(model);

    // Inquadratura automatica sulla base delle dimensioni del modello.
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    model.position.x -= (box.min.x + box.max.x) / 2;
    model.position.z -= (box.min.z + box.max.z) / 2;
    const h = size.y;
    headHeight = box.max.y + h * 0.06; // l'orbita del "sto pensando" gira sopra la testa
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const dist = (h * 1.5) / (2 * Math.tan(fov / 2));
    camera.position.set(0, h * 0.6, dist);
    camTarget.set(0, h * 0.47, 0);
    camera.lookAt(camTarget);
    camFinal.copy(camera.position);
    camStart.set(h * 1.4, h * 0.25, dist * 2.1);
    const s = h / 4.5; // proporziona piattaforma e aureola all'altezza del robot
    for (const m of [floor, ring, pulse]) m.scale.setScalar(s);
    halo.scale.setScalar(h / 3.4);

    buildMouth(); // prima delle animazioni: il modello è nella posa di riposo
    mixer = new THREE.AnimationMixer(model);
    for (const clip of gltf.animations) {
      const a = mixer.clipAction(clip);
      if (EMOTES.has(clip.name)) {
        a.clampWhenFinished = true;
        a.loop = THREE.LoopOnce;
      }
      actions[clip.name] = a;
    }
    fadeToBase('Idle', 0);
    container.classList.add('ready');
    if (introRequested) startIntro(); // l'intro era già finita mentre il modello caricava
  },
  undefined,
  () => container.classList.add('no-3d'),
);

// La testa segue (poco) il puntatore: il robot "guarda" chi lo usa.
window.addEventListener('pointermove', (e) => {
  look.tx = (e.clientX / window.innerWidth) * 2 - 1;
  look.ty = (e.clientY / window.innerHeight) * 2 - 1;
});

function resize() {
  const w = container.clientWidth;
  const h = container.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(container);
resize();

const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const t = clock.elapsedTime;
  const speed = reduced ? 0.35 : 1;

  // Togliamo lo spostamento della testa del frame precedente: se l'animazione non muove
  // quell'osso, gli spostamenti si accumulerebbero e la testa girerebbe all'infinito.
  if (headBone) {
    headBone.rotation.x -= headOffset.x;
    headBone.rotation.y -= headOffset.y;
    headBone.rotation.z -= headOffset.z;
  }
  mixer?.update(dt);

  // Volo della telecamera dell'introduzione (1,8 s, rallenta all'arrivo).
  if (introStart !== null) {
    const p = Math.min(1, (t - introStart) / 1.8);
    const e = 1 - Math.pow(1 - p, 3);
    camera.position.lerpVectors(camStart, camFinal, e);
    camera.lookAt(camTarget);
    if (p >= 1) introStart = null;
  }

  // Colori che sfumano verso lo stato attuale.
  color.lerp(colorTarget, 0.08);
  ringMat.color.copy(color);
  pulseMat.color.copy(color);
  rim.color.copy(color);
  glow.color.copy(color);

  // Anello che pulsa: più veloce in ascolto e mentre parla.
  const rate = current === 'listening' ? 2.2 : current === 'speaking' ? 1.6 : current === 'thinking' ? 1.2 : 0.6;
  const p = (t * rate * speed) % 1;
  pulse.scale.setScalar(floor.scale.x * (1 + p * 0.6));
  pulseMat.opacity = 0.55 * (1 - p);
  glow.intensity = 10 + Math.sin(t * 3 * speed) * (current === 'speaking' ? 6 : 2);

  // Espressioni del viso.
  if (face) {
    for (const [k, v] of Object.entries(morphTarget)) {
      const i = face.morphTargetDictionary[k];
      face.morphTargetInfluences[i] += (v - face.morphTargetInfluences[i]) * 0.1;
    }
  }

  // Movimenti della testa aggiunti sopra l'animazione.
  if (headBone) {
    look.x += (look.tx - look.x) * 0.05;
    look.y += (look.ty - look.y) * 0.05;
    let yaw = look.x * 0.35;
    let pitch = look.y * 0.18;
    let roll = 0;
    if (current === 'listening') { roll = 0.18; pitch -= 0.05; }
    if (current === 'thinking') { roll = Math.sin(t * 1.3 * speed) * 0.12; pitch -= 0.12; yaw += Math.sin(t * 0.8 * speed) * 0.25; }
    if (current === 'speaking') { pitch += Math.sin(t * 9 * speed) * 0.05; }
    headOffset.x = pitch;
    headOffset.y = yaw;
    headOffset.z = roll;
    headBone.rotation.x += pitch;
    headBone.rotation.y += yaw;
    headBone.rotation.z += roll;
  }

  // Bocca: si apre a ritmo mentre la voce parla, si chiude in una linea sottile quando tace.
  if (mouthBar) {
    let target = 0.12;
    if (talking) target = 0.3 + 0.7 * Math.abs(Math.sin(t * 12.5 * speed) * Math.sin(t * 7.3 * speed + 0.7));
    target = Math.min(1, target + mouthPulse);
    mouthPulse *= 0.82;
    mouthOpen += (target - mouthOpen) * 0.35;
    mouthBar.scale.y = Math.max(0.1, mouthOpen);
    mouthBar.material.color.copy(color);
  }

  // Aureola del ragionamento.
  if (halo.visible) {
    halo.position.set(0, headHeight, 0);
    halo.children.forEach((c, i) => {
      if (c.geometry.type === 'TorusGeometry') c.rotation.z += dt * (0.6 + i * 0.35) * speed * (i % 2 ? -1 : 1);
    });
    orbs.forEach((o, i) => {
      const a = t * 1.6 * speed + (i / orbs.length) * Math.PI * 2;
      o.position.set(Math.cos(a) * 0.95, Math.sin(a * 2) * 0.12, Math.sin(a) * 0.95);
    });
  }

  renderer.render(scene, camera);
});
