// The 3D scenes and the off-axis projection.
import * as THREE from 'three';
import { cfg } from './config.js';

const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(window.devicePixelRatio);
const camera = new THREE.PerspectiveCamera();
const scene = new THREE.Scene();

// Physical size (metres) of the browser window on the screen.
// With F11 full screen this is the whole visible picture.
export const view = { w: 1, h: 0.56 };

export function resize() {
  const pxPerMetre = window.screen.width / (cfg.screenWcm / 100);
  view.w = window.innerWidth / pxPerMetre;
  view.h = window.innerHeight / pxPerMetre;
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  build();
}

// Off-axis (asymmetric frustum) projection: the screen acts as a window.
// The camera sits at the eye. The frustum edges always pass through the four screen corners.
// This is the same method as Johnny Lee's WiiDesktopVR. The FM26 mod will use it too.
function applyOffAxis(eye) {
  const near = 0.01, far = 50;
  const z = Math.max(eye.z, 0.05);
  const s = near / z;
  camera.position.set(eye.x, eye.y, z);
  camera.quaternion.identity();
  camera.updateMatrixWorld();
  camera.projectionMatrix.makePerspective(
    (-view.w / 2 - eye.x) * s, (view.w / 2 - eye.x) * s,
    (view.h / 2 - eye.y) * s, (-view.h / 2 - eye.y) * s, near, far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

export function render(eye, timeSec) {
  applyOffAxis(eye);
  animate(timeSec);
  renderer.render(scene, camera);
}

// ---------- helpers ----------
function rng(seed) { return () => (seed = (seed * 16807) % 2147483647) / 2147483647; }

// Brightness by depth: 1 at the glass (z = 0), fully black from 75 % of the depth to the back.
// So the back of the box cannot be seen at all.
const FADE_END = 0.75;
function depthFade(z, d) {
  const t = Math.max(0, -z / d) / FADE_END;
  return t >= 1 ? 0 : Math.pow(1 - t, 2);
}

function gridBox(w, h, d, divisions, color) {
  const pts = [], cols = [];
  const base = new THREE.Color(color);
  const add = (a, b) => {
    pts.push(...a, ...b);
    for (const p of [a, b]) { const f = depthFade(p[2], d); cols.push(base.r * f, base.g * f, base.b * f); }
  };
  const x0 = -w / 2, x1 = w / 2, y0 = -h / 2, y1 = h / 2, z1 = -d * FADE_END;
  for (let i = 0; i <= divisions; i++) {
    const t = i / divisions;
    // Rings that go back into the box. No ring at i = 0: that ring sits exactly on the
    // screen edge, and small tracking noise makes it flicker on and off.
    if (i > 0) {
      const z = -d * t;
      if (z >= z1) {
        add([x0, y0, z], [x1, y0, z]); add([x0, y1, z], [x1, y1, z]);
        add([x0, y0, z], [x0, y1, z]); add([x1, y0, z], [x1, y1, z]);
      }
    }
    // Lines along the depth on the four walls. They end where the fade reaches black.
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    add([x, y0, 0], [x, y0, z1]); add([x, y1, 0], [x, y1, z1]);
    add([x0, y, 0], [x0, y, z1]); add([x1, y, 0], [x1, y, z1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true }));
}

function targetTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  ['#d22', '#fff', '#d22', '#fff', '#d22'].forEach((col, i) => {
    g.fillStyle = col; g.beginPath(); g.arc(128, 128, 128 - i * 25, 0, Math.PI * 2); g.fill();
  });
  return new THREE.CanvasTexture(c);
}

function pitchTexture() {
  const c = document.createElement('canvas'); c.width = 680; c.height = 1050;
  const g = c.getContext('2d');
  for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#2f8a3a' : '#35963f'; g.fillRect(0, i * 75, 680, 75); }
  g.strokeStyle = '#fff'; g.lineWidth = 5;
  g.strokeRect(10, 10, 660, 1030);
  g.beginPath(); g.moveTo(10, 525); g.lineTo(670, 525); g.stroke();
  g.beginPath(); g.arc(340, 525, 92, 0, Math.PI * 2); g.stroke();
  g.strokeRect(138, 10, 404, 165); g.strokeRect(138, 875, 404, 165);
  g.strokeRect(248, 10, 184, 55); g.strokeRect(248, 985, 184, 55);
  const tex = new THREE.CanvasTexture(c); tex.anisotropy = 8; return tex;
}

let animated = [];

export function build() {
  const W = view.w, H = view.h;
  scene.clear();
  animated = [];
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(0.3, 1, 0.8); scene.add(sun);
  if (cfg.scene === 'targets') buildTargets(W, H); else buildPitch(W, H);
}

function buildTargets(W, H) {
  scene.background = new THREE.Color(0x000000);
  const depth = W;
  scene.add(gridBox(W, H, depth, 10, 0x9fc4ff));
  const tex = targetTexture();
  const rand = rng(42);
  const addTarget = (x, y, z, r) => {
    const f = z >= 0 ? 1 : depthFade(z, depth);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.MeshBasicMaterial({ map: tex }));
    disc.material.color.setScalar(0.3 + 0.7 * f);
    disc.position.set(x, y, z);
    scene.add(disc);
    // The string from each target goes back into the box and fades into the dark.
    // Long strings from the pop-out targets make it clear how far out they are.
    const lg = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x, y, z), new THREE.Vector3(x, y, -depth * FADE_END)]);
    lg.setAttribute('color', new THREE.Float32BufferAttribute([f, f, f, 0, 0, 0], 3));
    scene.add(new THREE.Line(lg, new THREE.LineBasicMaterial({ vertexColors: true })));
  };

  // 1. Targets inside the box, spread over the full width.
  for (let i = 0; i < 10; i++) {
    const r = W * (0.02 + rand() * 0.015);
    const z = -depth * 0.55 * (0.1 + 0.9 * rand());
    addTarget((rand() * 2 - 1) * (W / 2 - 2 * r) * 0.8, (rand() * 2 - 1) * (H / 2 - 2 * r) * 0.8, z, r);
  }

  // 2. Targets in front of the glass, clustered in the centre, in layers towards you.
  // "Pop-out" sets the nearest layer as a percentage of the viewing distance.
  // A target in front of the glass that crosses the screen edge gets cut off, and that breaks
  // the effect. So each target stays inside the area that is visible from any head position
  // up to HEAD_RANGE to the side of the planned position.
  const E = cfg.viewDistCm / 100;
  const maxPop = E * cfg.popOutPct / 100;
  const HEAD_RANGE = 0.2;
  const safeHalf = (half, z) => {
    const k = E / (E - z); // magnification of a point at z, seen from the eye, onto the screen
    return Math.max(0, (half + HEAD_RANGE) / k - HEAD_RANGE);
  };
  const N = 7;
  for (let i = 0; i < N; i++) {
    const z = maxPop * (0.3 + 0.7 * (i + rand() * 0.5) / N);
    const r = W * (0.022 + rand() * 0.012);
    const sx = Math.max(0, safeHalf(W / 2, z) - r) * 0.4;
    const sy = Math.max(0, safeHalf(H / 2, z) - r) * 0.45;
    addTarget((rand() * 2 - 1) * sx, (rand() * 2 - 1) * sy, z, r);
  }
}

function buildPitch(W, H) {
  scene.background = new THREE.Color(0x0b1020);
  // A miniature stadium like a table model. Anything at the glass (z = 0) stays still when you
  // move, as with a real window. "Pitch at the glass" moves part of the pitch in front of the glass.
  const pitchW = W * 0.9, pitchL = pitchW * 105 / 68;
  const EYE = cfg.viewDistCm / 100;
  const zFront = Math.min(cfg.pitchAnchor / 100 * pitchL, EYE * 0.6), zMid = zFront - pitchL / 2;
  // Lift the floor so that the near touchline stays inside the screen from the planned eye position.
  const floorY = -H / 2 * (EYE - zFront) / EYE;
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(pitchW, pitchL), new THREE.MeshStandardMaterial({ map: pitchTexture() }));
  pitch.rotation.x = -Math.PI / 2; pitch.position.set(0, floorY, zMid); scene.add(pitch);
  const standMat = new THREE.MeshStandardMaterial({ color: 0x40444f });
  const standH = H * 0.35;
  for (const side of [-1, 1]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(W * 0.06, standH, pitchL), standMat);
    s.position.set(side * (pitchW / 2 + W * 0.05), floorY + standH / 2, zMid); s.rotation.z = side * 0.35; scene.add(s);
  }
  const back = new THREE.Mesh(new THREE.BoxGeometry(pitchW * 1.2, standH * 1.3, W * 0.06), standMat);
  back.position.set(0, floorY + standH * 0.65, zMid - pitchL / 2 - W * 0.05); scene.add(back);
  const goalMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const gw = pitchW * 7.32 / 68, gh = gw * 2.44 / 7.32, post = pitchW * 0.004;
  for (const end of [-1, 1]) {
    const gz = zMid + end * pitchL / 2;
    for (const sx of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.CylinderGeometry(post, post, gh), goalMat);
      p.position.set(sx * gw / 2, floorY + gh / 2, gz); scene.add(p);
    }
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(post, post, gw), goalMat);
    bar.rotation.z = Math.PI / 2; bar.position.set(0, floorY + gh, gz); scene.add(bar);
  }
  const rand = rng(7);
  const ph = pitchW * 0.045, pr = ph * 0.22;
  for (let team = 0; team < 2; team++) {
    const mat = new THREE.MeshStandardMaterial({ color: team ? 0x2457d6 : 0xd62828 });
    for (let i = 0; i < 11; i++) {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(pr, ph - 2 * pr, 4, 10), mat);
      const home = new THREE.Vector3((rand() - 0.5) * pitchW * 0.85, floorY + ph / 2, zMid + (team ? -1 : 1) * rand() * pitchL * 0.45);
      m.position.copy(home); scene.add(m);
      animated.push({ m, home, phase: rand() * 10, amp: pitchW * 0.05 });
    }
  }
  const ball = new THREE.Mesh(new THREE.SphereGeometry(pr * 0.9, 16, 12), new THREE.MeshStandardMaterial({ color: 0xffffff }));
  scene.add(ball);
  animated.push({ ball, floorY, zMid, pitchW, pitchL, r: pr * 0.9 });
}

function animate(t) {
  for (const a of animated) {
    if (a.m) {
      a.m.position.x = a.home.x + Math.sin(t * 0.4 + a.phase) * a.amp;
      a.m.position.z = a.home.z + Math.cos(t * 0.3 + a.phase * 1.3) * a.amp;
    } else if (a.ball) {
      const u = t * 0.35;
      a.ball.position.set(Math.sin(u * 1.7) * a.pitchW * 0.35, a.floorY + a.r + Math.abs(Math.sin(u * 3)) * a.pitchW * 0.08, a.zMid + Math.sin(u) * a.pitchL * 0.4);
    }
  }
}
