// Main loop: reads the head position (webcam or mouse), renders the 3D view,
// and sends the head position to FM26 when "Send to game" is on.
//
// Game mode (index.html?game=1, opened by start-for-game.ps1): no 3D view, only tracking,
// a small status page, and sending to the game. The 3D view would only use GPU time that FM26 needs.
import { cfg, save, state, rawToCam, camToScreen } from './config.js';
import * as tracker from './tracker.js';
import * as view from './scene.js';
import * as setup from './setup.js';
import * as link from './link.js';

const GAME = new URLSearchParams(location.search).has('game');

// ---------- One Euro filter ----------
// Adaptive low-pass filter (Casiez et al., 2012). When the head is still, the cut-off is low
// (strong smoothing, no jitter). When the head moves fast, the cut-off rises (little lag).
class OneEuro {
  constructor() { this.x = null; this.dx = 0; this.t = 0; }
  static alpha(cutoff, dt) { const tau = 1 / (2 * Math.PI * cutoff); return 1 / (1 + tau / dt); }
  filter(value, t) {
    if (this.x === null) { this.x = value; this.t = t; return value; }
    const dt = Math.max(1e-3, t - this.t); this.t = t;
    this.dx += ((value - this.x) / dt - this.dx) * OneEuro.alpha(1.0, dt);
    this.x += (value - this.x) * OneEuro.alpha(cfg.minCutoff + cfg.beta * Math.abs(this.dx), dt);
    return this.x;
  }
}
let filters = null;
const resetFilters = () => { filters = { x: new OneEuro(), y: new OneEuro(), z: new OneEuro() }; };
resetFilters();

// ---------- panel ----------
const statusEl = document.getElementById('status');
const readoutEl = document.getElementById('readout');
const setStatus = (t) => { statusEl.textContent = t; gameStatusEl.textContent = t; };
const panel = document.getElementById('panel');
const preview = document.getElementById('preview');
const gameEl = document.getElementById('game');
const gameStatusEl = document.getElementById('gameCamStatus');
const gameLiveEl = document.getElementById('gameLive');
const gamePreview = document.getElementById('gamePreview');

for (const key of ['minCutoff', 'beta', 'exaggerate', 'pitchAnchor', 'popOutPct']) {
  const input = document.getElementById(key);
  const out = input.nextElementSibling;
  input.value = cfg[key]; out.textContent = cfg[key];
  input.addEventListener('input', () => {
    cfg[key] = parseFloat(input.value); out.textContent = input.value; save();
    if (key === 'pitchAnchor' || key === 'popOutPct') view.build();
  });
}
const sceneSel = document.getElementById('scene');
sceneSel.value = cfg.scene;
sceneSel.addEventListener('change', () => { cfg.scene = sceneSel.value; save(); view.build(); });
const showPreview = document.getElementById('showPreview');
showPreview.checked = cfg.showPreview;
showPreview.addEventListener('change', () => { cfg.showPreview = showPreview.checked; save(); });
const sendToGame = document.getElementById('sendToGame');
sendToGame.checked = cfg.sendToGame;
sendToGame.addEventListener('change', () => { cfg.sendToGame = sendToGame.checked; save(); });

const btnMouse = document.getElementById('btnMouse');
const btnCam = document.getElementById('btnCam');
function updateButtons() {
  btnMouse.classList.toggle('on', state.mode === 'mouse');
  btnCam.classList.toggle('on', state.mode === 'cam');
}

async function startCamera(onStatus = setStatus) {
  resetFilters();
  const ok = await tracker.start(onStatus);
  state.mode = ok ? 'cam' : 'mouse';
  updateButtons();
  return ok;
}
function useMouse() {
  tracker.stop(); state.mode = 'mouse'; state.tracked = null; state.raw = null;
  updateButtons(); setStatus('');
}
btnMouse.onclick = useMouse;
btnCam.onclick = () => startCamera();
document.getElementById('btnSetup').onclick = () => setup.show();
document.getElementById('btnGameSetup').onclick = () => setup.show();

setup.init({
  startCamera,
  startView: async (useCam) => {
    if (useCam && !tracker.running()) await startCamera();
    if (!useCam) useMouse();
    if (GAME) showGameMode(); else view.resize();
  },
  onSettingsChanged: () => { if (!GAME) view.resize(); },
});

const mouse = { x: 0.5, y: 0.5, z: null };
window.addEventListener('mousemove', (e) => { mouse.x = e.clientX / innerWidth; mouse.y = e.clientY / innerHeight; });
window.addEventListener('wheel', (e) => {
  if (setup.isOpen() || GAME) return;
  const z = mouse.z ?? cfg.viewDistCm / 100;
  mouse.z = Math.min(4, Math.max(0.15, z * (e.deltaY > 0 ? 1.08 : 0.93)));
});

let centre = { x: 0, y: 0 };
window.addEventListener('keydown', (e) => {
  if (setup.isOpen() || GAME || e.target.tagName === 'INPUT') return;
  if (e.key === 'h' || e.key === 'H') panel.classList.toggle('hidden');
  if ((e.key === 'c' || e.key === 'C') && state.tracked) centre = { x: state.tracked.x, y: state.tracked.y };
  if (e.key === 'r' || e.key === 'R') centre = { x: 0, y: 0 };
});

function showGameMode() {
  document.getElementById('c').style.display = 'none';
  panel.style.display = 'none';
  gameEl.hidden = false;
  if (!tracker.running()) startCamera();
}

window.addEventListener('resize', () => { if (!GAME) view.resize(); });
if (GAME) {
  cfg.sendToGame = true;
  document.title = 'FM26 head tracker';
  if (cfg.setupDone) showGameMode(); else setup.show();
} else {
  view.resize();
  if (!cfg.setupDone) setup.show();
}
updateButtons();

// ---------- tracking (runs on its own timer) ----------
// Edge stops drawing a page that is behind a full-screen game, so the tracking must not depend on
// requestAnimationFrame. A timer runs it about 100 times a second. tracker.poll() only does work
// when the camera has a new frame. start-for-game.ps1 starts Edge with flags that stop timer slow-down.
let trackCount = 0, rateT = performance.now();

function track() {
  const now = performance.now();
  link.update(now);
  if (tracker.running()) {
    const raw = tracker.poll(now);
    if (raw) {
      const p = camToScreen(rawToCam(raw));
      const t = now / 1000;
      state.raw = raw; state.rawSeq++;
      state.tracked = { x: filters.x.filter(p.x, t), y: filters.y.filter(p.y, t), z: filters.z.filter(p.z, t) };
      trackCount++;
      link.send(state.tracked);
    } else if (raw === null) {
      state.raw = null; // no face in this frame. Keep the last position.
      link.send(null);
    }
  }
  if (now - rateT >= 1000) { state.rate = trackCount * 1000 / (now - rateT); trackCount = 0; rateT = now; }
}
setInterval(track, 10);

function linkText() {
  if (!cfg.sendToGame) return 'Send to game: off';
  return link.link.connected
    ? `Game: connected, sending ${link.link.rate.toFixed(0)}/s`
    : `Game: waiting for FM26 (port ${cfg.gamePort}). Start a match with the HeadCam plugin.`;
}

// ---------- drawing ----------
let frameNo = 0;
function frame(now) {
  frameNo++;
  if (setup.isOpen()) {
    setup.update();
  } else if (GAME) {
    tracker.drawPreview(gamePreview, state.raw);
    if (frameNo % 10 === 0) {
      const t = state.tracked;
      gameLiveEl.textContent =
        `${linkText()}\n` +
        `Tracking ${state.rate.toFixed(0)}/s${state.raw ? '' : '  (no face found)'}\n` +
        (t ? `Head: x ${(t.x * 100).toFixed(0)} cm · height ${(t.y * 100).toFixed(0)} cm · distance ${(t.z * 100).toFixed(0)} cm` : 'Head: -');
    }
  } else {
    let head;
    if (state.mode === 'cam' && state.tracked) {
      head = { x: state.tracked.x - centre.x, y: state.tracked.y - centre.y, z: state.tracked.z };
    } else {
      head = { x: (mouse.x - 0.5) * view.view.w * 1.2, y: -(mouse.y - 0.5) * view.view.h * 1.2, z: mouse.z ?? cfg.viewDistCm / 100 };
    }
    view.render({ x: head.x * cfg.exaggerate, y: head.y * cfg.exaggerate, z: head.z }, now / 1000);
    if (cfg.showPreview && state.mode === 'cam') { preview.style.display = 'block'; tracker.drawPreview(preview, state.raw); }
    else preview.style.display = 'none';
    if (!panel.classList.contains('hidden') && frameNo % 6 === 0) {
      readoutEl.textContent =
        `head x ${(head.x * 100).toFixed(1).padStart(6)} cm\n` +
        `head y ${(head.y * 100).toFixed(1).padStart(6)} cm\n` +
        `head z ${(head.z * 100).toFixed(1).padStart(6)} cm` +
        (state.mode === 'cam' ? `\ntracking ${state.rate.toFixed(0).padStart(4)}/s${state.raw ? '' : '  (no face)'}` : '') +
        `\n${linkText()}`;
    }
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
