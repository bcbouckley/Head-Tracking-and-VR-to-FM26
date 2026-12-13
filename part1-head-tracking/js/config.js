// Settings, presets and the geometry shared by the setup screen and the 3D view.
// Units: settings use cm, mm and degrees (easy to measure). Geometry functions use metres.
// Screen space: origin = centre of the visible picture, +x = right, +y = up, +z = towards the viewer.

export const DEG = Math.PI / 180;

export const SCREENS = {
  hisense50: {
    label: 'Hisense R50B7120UK (50")',
    // 49.5" visible diagonal, 16:9. Whole TV without stand: 112.7 x 65.6 x 8.6 cm.
    w: 109.6, h: 61.6, outerW: 112.7, outerH: 65.6, depth: 8.6,
  },
  custom: { label: 'Other screen (type the sizes)' },
};

export const CAMERAS = {
  // 24 mm equivalent lens, 84.5 deg diagonal. A 16:9 video keeps the full sensor width: about 72 deg horizontal.
  nothing3a: { label: 'Nothing Phone (3a), main camera', fov: 72 },
  laptop: { label: 'Typical laptop / USB webcam', fov: 60 },
  custom: { label: 'Other camera, or calibrated', fov: null },
};

export const DEFAULTS = {
  setupDone: false,
  screenPreset: 'hisense50', screenWcm: 109.6, screenHcm: 61.6,
  camPreset: 'nothing3a', fovDeg: 72, res: '1920x1080', camId: '', mirror: false,
  camPos: 'bottom', camGapCm: 6, camSlideCm: 0, camFrontCm: 8, camTiltDeg: 10, camYawDeg: 0,
  viewDistCm: 180, eyeHeightCm: 0, ipdMm: 63,
  minCutoff: 1, beta: 10, exaggerate: 1, showPreview: false, scene: 'targets', pitchAnchor: 25, popOutPct: 40,
  camLabel: '', sendToGame: false, gamePort: 4243, savedAt: 0,
};

// Settings are kept in two places:
//  - localStorage (this browser profile), and
//  - settings.json next to index.html (saved by serve.ps1), so that other browser profiles
//    (for example the tracker launcher for FM26) get the same setup and calibration.
// The newer copy wins.
const local = JSON.parse(localStorage.getItem('htcfg2') || 'null');
let remote = null;
try {
  const r = await fetch('settings.json', { cache: 'no-store' });
  if (r.ok) remote = await r.json();
} catch { /* no server copy */ }
const newest = !local ? remote : !remote ? local : ((remote.savedAt || 0) > (local.savedAt || 0) ? remote : local);

export const cfg = Object.assign({}, DEFAULTS, newest || {});

const pushRemote = () =>
  fetch('settings.json', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cfg) }).catch(() => {});

// This profile has the newest settings: copy them to settings.json.
if (local && newest === local && (!remote || (remote.savedAt || 0) < (local.savedAt || 0) || !local.savedAt)) pushRemote();

let saveTimer = 0;
export function save() {
  cfg.savedAt = Date.now();
  localStorage.setItem('htcfg2', JSON.stringify(cfg));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(pushRemote, 500);
}

// Live values shared between modules.
export const state = {
  mode: 'mouse',      // 'mouse' or 'cam'
  raw: null,          // newest raw face measurement from the tracker, or null
  rawSeq: 0,          // increases by 1 for each new raw measurement
  tracked: null,      // filtered head position in screen space (metres), or null
  rate: 0,            // tracker updates per second
};

export const resolution = () => cfg.res.split('x').map(Number);

// Webcam lens position in screen space (metres).
export function camPosition() {
  const W = cfg.screenWcm / 100, H = cfg.screenHcm / 100;
  const gap = cfg.camGapCm / 100, s = cfg.camSlideCm / 100, z = cfg.camFrontCm / 100;
  switch (cfg.camPos) {
    case 'top': return { x: s, y: H / 2 + gap, z };
    case 'bottom': return { x: s, y: -H / 2 - gap, z };
    case 'left': return { x: -W / 2 - gap, y: s, z };
    default: return { x: W / 2 + gap, y: s, z };
  }
}

// Focal length in pixels for a picture that is vw pixels wide.
export const focalPx = (vw) => (vw / 2) / Math.tan(cfg.fovDeg * DEG / 2);

// Raw tracker measurement -> head position in webcam space (metres).
// Webcam space: x = your right, y = up, z = along the lens axis, towards you.
export function rawToCam(raw) {
  const f = focalPx(raw.vw);
  const z = f * (cfg.ipdMm / 1000) / raw.dpx;
  // The raw camera picture is not mirrored: when you move right, you move left in the picture.
  // Some phone-webcam apps send a mirrored picture. "Mirror" corrects for that.
  const x = (cfg.mirror ? 1 : -1) * (raw.cx - 0.5) * raw.vw * z / f;
  const y = -(raw.cy - 0.5) * raw.vh * z / f;
  return { x, y, z };
}

// Rotates a webcam-space vector into screen space. Tilt first (lens points up), then turn (lens points to your right).
export function camDirToScreen(v, tiltDeg = cfg.camTiltDeg, yawDeg = cfg.camYawDeg) {
  const t = tiltDeg * DEG, a = yawDeg * DEG;
  const y1 = v.y * Math.cos(t) + v.z * Math.sin(t);
  const z1 = -v.y * Math.sin(t) + v.z * Math.cos(t);
  return { x: v.x * Math.cos(a) + z1 * Math.sin(a), y: y1, z: -v.x * Math.sin(a) + z1 * Math.cos(a) };
}

export function camToScreen(v) {
  const d = camDirToScreen(v), p = camPosition();
  return { x: p.x + d.x, y: p.y + d.y, z: p.z + d.z };
}
