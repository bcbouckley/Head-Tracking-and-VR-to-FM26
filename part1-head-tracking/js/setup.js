// Setup screen: inputs, front and side drawings to scale, live advice, and auto-calibration.
import { cfg, save, state, SCREENS, CAMERAS, DEG, camPosition, resolution, camDirToScreen } from './config.js';
import * as tracker from './tracker.js';

const el = document.getElementById('setup');
const frontEl = document.getElementById('svgFront');
const sideEl = document.getElementById('svgSide');
const adviceEl = document.getElementById('advice');
const previewEl = document.getElementById('setupPreview');
const liveEl = document.getElementById('setupLive');
const calibMsgEl = document.getElementById('calibMsg');
const camStatusEl = document.getElementById('setupCamStatus');

let open = false;
let hooks = null;
let frameNo = 0;
export const isOpen = () => open;

export function init(h) {
  hooks = h;
  // Fill the preset lists.
  fillSelect('screenPreset', SCREENS);
  fillSelect('camPreset', CAMERAS);
  el.addEventListener('input', onInput);
  document.getElementById('btnBestAim').onclick = () => {
    const a = bestAim();
    cfg.camTiltDeg = round1(a.tilt); cfg.camYawDeg = round1(a.yaw);
    save(); fill(); refresh();
  };
  document.getElementById('btnSetupCam').onclick = async () => {
    await hooks.startCamera((t) => (camStatusEl.textContent = t));
    await fillCameraList();
  };
  document.getElementById('btnCalibrate').onclick = startCalibration;
  document.getElementById('btnStartCam').onclick = () => finish(true);
  document.getElementById('btnStartMouse').onclick = () => finish(false);
  navigator.mediaDevices?.addEventListener?.('devicechange', fillCameraList);
}

export function show() {
  open = true; el.hidden = false;
  fill(); fillCameraList(); refresh();
}

function finish(useCam) {
  cfg.setupDone = true; save();
  open = false; el.hidden = true;
  hooks.startView(useCam);
}

// ---------- inputs ----------
function fillSelect(key, presets) {
  const s = el.querySelector(`[data-key="${key}"]`);
  s.innerHTML = Object.entries(presets).map(([k, p]) => `<option value="${k}">${p.label}</option>`).join('');
}

async function fillCameraList() {
  const s = el.querySelector('[data-key="camId"]');
  const devices = await tracker.listCameras();
  s.innerHTML = '<option value="">Default camera</option>' +
    devices.map((d, i) => `<option value="${d.deviceId}">${d.label || 'Camera ' + (i + 1) + ' (start the camera to see names)'}</option>`).join('');
  s.value = devices.some((d) => d.deviceId === cfg.camId) ? cfg.camId : '';
}

function fill() {
  for (const inp of el.querySelectorAll('[data-key]')) {
    const k = inp.dataset.key;
    if (k === 'camId') continue;
    if (inp.type === 'checkbox') inp.checked = !!cfg[k]; else inp.value = cfg[k];
  }
}

function setField(k, v) {
  const inp = el.querySelector(`[data-key="${k}"]`);
  if (inp) inp.value = v;
}

function onInput(e) {
  const inp = e.target, k = inp.dataset?.key;
  if (!k) return;
  let v = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? parseFloat(inp.value) : inp.value;
  if (inp.type === 'number' && !Number.isFinite(v)) return;
  cfg[k] = v;
  if (k === 'screenPreset' && SCREENS[v].w) {
    cfg.screenWcm = SCREENS[v].w; cfg.screenHcm = SCREENS[v].h;
    setField('screenWcm', cfg.screenWcm); setField('screenHcm', cfg.screenHcm);
  }
  if (k === 'screenWcm' || k === 'screenHcm') { cfg.screenPreset = 'custom'; setField('screenPreset', 'custom'); }
  if (k === 'camPreset' && CAMERAS[v].fov) { cfg.fovDeg = CAMERAS[v].fov; setField('fovDeg', cfg.fovDeg); }
  if (k === 'fovDeg') { cfg.camPreset = 'custom'; setField('camPreset', 'custom'); }
  if (k === 'camId') cfg.camLabel = v ? (inp.selectedOptions[0]?.textContent || '') : '';
  save();
  if ((k === 'camId' || k === 'res') && tracker.running()) hooks.startCamera((t) => (camStatusEl.textContent = t));
  hooks.onSettingsChanged?.();
  refresh();
}

const round1 = (v) => Math.round(v * 10) / 10;

// ---------- geometry for advice ----------
function plannedEye() { return { x: 0, y: cfg.eyeHeightCm / 100, z: cfg.viewDistCm / 100 }; }

// Lens angles that point straight at the planned eye position.
function bestAim() {
  const c = camPosition(), e = plannedEye();
  const v = { x: e.x - c.x, y: e.y - c.y, z: e.z - c.z };
  return { tilt: Math.atan2(v.y, Math.hypot(v.x, v.z)) / DEG, yaw: Math.atan2(v.x, v.z) / DEG, range: Math.hypot(v.x, v.y, v.z) };
}

function vfovDeg() {
  const [rw, rh] = resolution();
  return 2 * Math.atan(Math.tan(cfg.fovDeg * DEG / 2) * rh / rw) / DEG;
}

function advice() {
  const out = [];
  const [rw] = resolution();
  const aim = bestAim();
  const fpx = (rw / 2) / Math.tan(cfg.fovDeg * DEG / 2);
  const dpx = fpx * (cfg.ipdMm / 1000) / aim.range;
  const dist = cfg.viewDistCm;

  // 1. Pixel distance between the eyes: this sets how steady the distance reading is.
  if (dpx < 20) out.push(['bad', `At ${dist} cm your eyes are only ${dpx.toFixed(0)} px apart in the camera picture. The distance reading will jitter a lot. Use 1920x1080, or sit closer.`]);
  else if (dpx < 32) out.push(['warn', `At ${dist} cm your eyes are about ${dpx.toFixed(0)} px apart in the camera picture. This can work, but 32 px or more gives a steadier picture.${rw < 1920 ? ' Try 1920x1080.' : ' Sit a little closer if you see jitter.'}`]);
  else out.push(['ok', `Your eyes are about ${dpx.toFixed(0)} px apart in the camera picture. That is enough for steady tracking.`]);

  // 2. Is the planned head position inside the camera picture?
  const offV = (aim.tilt - cfg.camTiltDeg) * DEG, offH = (aim.yaw - cfg.camYawDeg) * DEG;
  const fy = Math.abs(Math.tan(offV) / Math.tan(vfovDeg() * DEG / 2));
  const fx = Math.abs(Math.tan(offH) / Math.tan(cfg.fovDeg * DEG / 2));
  const best = `Best angles: tilt up ${aim.tilt.toFixed(0)}°, turn ${aim.yaw.toFixed(0)}°. Select "Point at my head".`;
  if (fx > 0.9 || fy > 0.9) out.push(['bad', `Your head is outside the camera picture. ${best}`]);
  else if (fx > 0.5 || fy > 0.5) out.push(['warn', `Your head is near the edge of the camera picture. Tracking is less accurate there, and you can move out of view. ${best}`]);
  else out.push(['ok', 'Your head is near the middle of the camera picture. You can move to each side and stay in view.']);

  // 3. Centre the camera along its edge.
  if (Math.abs(cfg.camSlideCm) > 5) out.push(['warn', 'Put the camera at the middle of the edge. Then the tracking errors are the same to the left and to the right.']);

  // 4. Does the phone hide part of the picture?
  if (cfg.camPos === 'bottom' && cfg.camFrontCm > 0) {
    const H = cfg.screenHcm, phoneTop = -H / 2 - cfg.camGapCm + 3.75;
    // Height of the line from the eye to the bottom of the picture, where it passes the phone.
    const lineY = -H / 2 + (cfg.eyeHeightCm + H / 2) * cfg.camFrontCm / cfg.viewDistCm;
    const hidden = phoneTop - lineY;
    if (hidden > 0.5) out.push(['warn', `From your seat, the phone hides about ${hidden.toFixed(0)} cm at the bottom of the picture. Move the phone down or back.`]);
  }

  // 5. Where to put the camera.
  if (cfg.camPos === 'bottom') out.push(['info', 'Bottom edge: good for a TV on a stand. The camera looks up at your face, so it needs some tilt. Faces are easy to track from slightly below.']);
  if (cfg.camPos === 'top') out.push(['info', 'Top edge: the camera looks down at your face. This is good if your eyes are level with or above the top of the screen.']);
  if (cfg.camPos === 'left' || cfg.camPos === 'right') out.push(['info', 'Side edge: this works, but the camera sees your face from the side. A camera at the middle of the top or bottom edge gives better results.']);

  // 6. Effect strength.
  const ang = (d) => (Math.atan(0.1 / (d / 100)) / DEG).toFixed(1);
  out.push(['info', `At ${dist} cm, a 10 cm head movement changes your view by ${ang(dist)}°. Sit closer for a stronger effect (at 120 cm: ${ang(120)}°).`]);

  // 7. Phone settings and lighting.
  out.push(['info', 'On the phone: turn off auto-framing, face-tracking zoom and video stabilisation if the webcam app has them. Keep the zoom at 1x. These change the picture size, and then the distance readings are wrong.']);
  out.push(['info', 'Hold the phone in landscape, and fix it so that it cannot move. If it moves, do the calibration again.']);
  out.push(['info', 'Light your face from the front. A bright window behind you makes tracking worse.']);
  return out;
}

// ---------- drawings ----------
const esc = (n) => Number(n.toFixed(2));

function frontSvg() {
  const W = cfg.screenWcm, H = cfg.screenHcm;
  const sp = SCREENS[cfg.screenPreset];
  const OW = sp?.outerW ?? W + 3, OH = sp?.outerH ?? H + 4;
  const c = camPosition(), cx = c.x * 100, cy = c.y * 100;
  const eyeY = cfg.eyeHeightCm;
  const minX = Math.min(-OW / 2, cx - 12) - 14, maxX = Math.max(OW / 2, cx + 12) + 14;
  const minY = Math.min(-OH / 2, cy - 10, eyeY - 8) - 12, maxY = Math.max(OH / 2, cy + 10, eyeY + 8) + 10;
  const X = (x) => esc(x - minX), Y = (y) => esc(maxY - y);
  const fs = (maxX - minX) / 38;
  const side = cfg.camPos === 'left' || cfg.camPos === 'right';
  const pw = side ? 7.5 : 16, ph = side ? 16 : 7.5;
  let s = `<svg viewBox="0 0 ${esc(maxX - minX)} ${esc(maxY - minY)}" font-size="${esc(fs)}">`;
  s += `<rect x="${X(-OW / 2)}" y="${Y(OH / 2)}" width="${esc(OW)}" height="${esc(OH)}" fill="#26272c" rx="1"/>`;
  s += `<rect x="${X(-W / 2)}" y="${Y(H / 2)}" width="${esc(W)}" height="${esc(H)}" fill="#05070c" stroke="#4a7fd4" vector-effect="non-scaling-stroke"/>`;
  s += `<path d="M${X(-4)} ${Y(0)}H${X(4)}M${X(0)} ${Y(-4)}V${Y(4)}" stroke="#666" vector-effect="non-scaling-stroke"/>`;
  s += `<text x="${X(0)}" y="${Y(H / 2) + fs * 1.6}" fill="#8ab" text-anchor="middle">visible picture ${W} × ${H} cm</text>`;
  // planned eye height
  s += `<path d="M${X(-W / 2 - 6)} ${Y(eyeY)}H${X(W / 2 + 6)}" stroke="#e9b949" stroke-dasharray="1.5 1.5" stroke-width="0.4"/>`;
  s += `<text x="${X(W / 2 + 6)}" y="${Y(eyeY) - fs * 0.4}" fill="#e9b949" text-anchor="end">your eyes (planned)</text>`;
  // phone + lens
  s += `<rect x="${X(cx - pw / 2)}" y="${Y(cy + ph / 2)}" width="${pw}" height="${ph}" rx="1" fill="#3a3d46" stroke="#9aa" vector-effect="non-scaling-stroke"/>`;
  s += `<circle cx="${X(cx)}" cy="${Y(cy)}" r="1.4" fill="#4fd1ff"/>`;
  const labelBelow = cfg.camPos === 'bottom';
  s += `<text x="${X(cx)}" y="${labelBelow ? Y(cy - ph / 2) + fs * 1.2 : Y(cy + ph / 2) - fs * 0.4}" fill="#4fd1ff" text-anchor="middle">camera</text>`;
  s += liveDotFront(X, Y, minX, maxX, minY, maxY);
  return s + '</svg>';
}

function liveDotFront(X, Y, minX, maxX, minY, maxY) {
  if (!state.tracked) return '';
  const x = Math.min(maxX - 2, Math.max(minX + 2, state.tracked.x * 100));
  const y = Math.min(maxY - 2, Math.max(minY + 2, state.tracked.y * 100));
  return `<circle cx="${X(x)}" cy="${Y(y)}" r="2.5" fill="#ff4d4d"/><text x="${X(x) + 3.5}" y="${Y(y) + 1.2}" fill="#ff4d4d" font-size="${esc((maxX - minX) / 42)}">you (live)</text>`;
}

function sideSvg() {
  const H = cfg.screenHcm;
  const sp = SCREENS[cfg.screenPreset];
  const OH = sp?.outerH ?? H + 4, TD = sp?.depth ?? 8;
  const c = camPosition(), cu = c.z * 100, cy = c.y * 100;
  const D = cfg.viewDistCm, eyeY = cfg.eyeHeightCm;
  const minU = -TD - 20, maxU = D + 45;
  const minY = Math.min(-OH / 2, cy, eyeY) - 40, maxY = Math.max(OH / 2, cy, eyeY) + 40;
  const X = (u) => esc(u - minU), Y = (y) => esc(maxY - y);
  const fs = (maxU - minU) / 42;
  let s = `<svg viewBox="0 0 ${esc(maxU - minU)} ${esc(maxY - minY)}" font-size="${esc(fs)}">`;
  // floor-less side view: TV body, screen face
  s += `<rect x="${X(-TD)}" y="${Y(OH / 2)}" width="${TD}" height="${OH}" fill="#26272c"/>`;
  s += `<path d="M${X(0)} ${Y(H / 2)}V${Y(-H / 2)}" stroke="#4a7fd4" stroke-width="1.2"/>`;
  s += `<text x="${X(-TD) - 1}" y="${Y(OH / 2) - fs * 0.5}" fill="#8ab">screen</text>`;
  // camera field of view
  const vf = vfovDeg();
  const ray = (aDeg) => {
    const a = aDeg * DEG, R = (maxU - cu) / Math.max(0.2, Math.cos(a));
    return `${X(cu + R * Math.cos(a))} ${Y(cy + R * Math.sin(a))}`;
  };
  s += `<path d="M${X(cu)} ${Y(cy)}L${ray(cfg.camTiltDeg - vf / 2)}L${ray(cfg.camTiltDeg + vf / 2)}Z" fill="rgba(79,209,255,.10)" stroke="rgba(79,209,255,.5)" vector-effect="non-scaling-stroke"/>`;
  s += `<path d="M${X(cu)} ${Y(cy)}L${ray(cfg.camTiltDeg)}" stroke="rgba(79,209,255,.6)" stroke-dasharray="2 2" stroke-width="0.4"/>`;
  s += `<rect x="${X(cu - 0.5)}" y="${Y(cy + 3.75)}" width="1" height="7.5" fill="#9aa"/>`;
  s += `<circle cx="${X(cu)}" cy="${Y(cy)}" r="1.4" fill="#4fd1ff"/>`;
  s += `<text x="${X(cu) + 3}" y="${Y(cy) + fs * 1.4}" fill="#4fd1ff">camera, tilt ${cfg.camTiltDeg}°</text>`;
  // planned head
  const aim = bestAim();
  const inView = Math.abs(aim.tilt - cfg.camTiltDeg) < vf / 2 * 0.9;
  const col = inView ? '#e9b949' : '#ff6b6b';
  s += `<circle cx="${X(D + 8)}" cy="${Y(eyeY)}" r="10" fill="none" stroke="${col}" stroke-width="0.6"/>`;
  s += `<circle cx="${X(D)}" cy="${Y(eyeY)}" r="1.2" fill="${col}"/>`;
  s += `<text x="${X(D + 8)}" y="${Y(eyeY + 10) - fs * 0.5}" fill="${col}" text-anchor="middle">you (planned)${inView ? '' : ' — out of view'}</text>`;
  s += `<path d="M${X(D)} ${Y(eyeY)}L${X(0)} ${Y(0)}" stroke="#555" stroke-dasharray="1.5 2" stroke-width="0.3"/>`;
  // distance dimension
  const dy = minY + 12;
  s += `<path d="M${X(0)} ${Y(dy)}H${X(D)}M${X(0)} ${Y(dy - 3)}V${Y(dy + 3)}M${X(D)} ${Y(dy - 3)}V${Y(dy + 3)}" stroke="#888" stroke-width="0.4"/>`;
  s += `<text x="${X(D / 2)}" y="${Y(dy) - fs * 0.4}" fill="#aaa" text-anchor="middle">${D} cm from screen to eyes</text>`;
  // live head
  if (state.tracked) {
    const u = Math.min(maxU - 2, Math.max(minU + 2, state.tracked.z * 100));
    const y = Math.min(maxY - 2, Math.max(minY + 2, state.tracked.y * 100));
    s += `<circle cx="${X(u)}" cy="${Y(y)}" r="2.5" fill="#ff4d4d"/><text x="${X(u)}" y="${Y(y) + fs * 1.8}" fill="#ff4d4d" text-anchor="middle">you (live)</text>`;
  }
  return s + '</svg>';
}

function refresh() {
  frontEl.innerHTML = frontSvg();
  sideEl.innerHTML = sideSvg();
  const icon = { ok: '✓', warn: '!', bad: '✗', info: '•' };
  adviceEl.innerHTML = advice().map(([lvl, t]) => `<li class="${lvl}"><span>${icon[lvl]}</span>${t}</li>`).join('');
}

// ---------- live update + calibration ----------
let calib = null;

export function update() {
  if (!open) return;
  frameNo++;
  const hasCam = tracker.drawPreview(previewEl, state.raw);
  previewEl.style.display = hasCam ? 'block' : 'none';
  if (frameNo % 4 === 0) {
    frontEl.innerHTML = frontSvg();
    sideEl.innerHTML = sideSvg();
    if (hasCam) {
      const t = state.tracked;
      liveEl.textContent = state.raw && t
        ? `Eyes ${state.raw.dpx.toFixed(0)} px apart · tracking ${state.rate.toFixed(0)}/s\n` +
          `x ${(t.x * 100).toFixed(0)} cm · height ${(t.y * 100).toFixed(0)} cm · distance ${(t.z * 100).toFixed(0)} cm`
        : 'No face found. Look at the screen, with your face in view of the camera.';
    } else liveEl.textContent = '';
  }
  if (calib && state.raw && state.rawSeq !== calib.seq) {
    calib.seq = state.rawSeq;
    calib.samples.push(state.raw);
    calibMsgEl.textContent = `Measuring... keep still (${calib.samples.length}/45)`;
    if (calib.samples.length >= 45) finishCalibration();
  }
}

function startCalibration() {
  if (!tracker.running()) { calibMsgEl.textContent = 'Start the camera first.'; return; }
  calib = { samples: [], seq: state.rawSeq };
  calibMsgEl.textContent = 'Measuring... keep still.';
}

// Uses the known eye position (planned position, measured with a tape) to find the camera
// field of view, tilt and turn. Then the tracked position matches the real position.
function finishCalibration() {
  const S = calib.samples; calib = null;
  const med = (k) => { const a = S.map((r) => r[k]).sort((p, q) => p - q); return a[a.length >> 1]; };
  const raw = { cx: med('cx'), cy: med('cy'), dpx: med('dpx'), vw: S[0].vw, vh: S[0].vh };
  const r = solveCalibration(raw);
  if (!r) {
    calibMsgEl.textContent = 'Calibration failed: the result is not possible. Check the distance and the eye distance values.';
    return;
  }
  cfg.fovDeg = round1(r.fov); cfg.camTiltDeg = round1(r.tilt); cfg.camYawDeg = round1(r.yaw);
  cfg.camPreset = 'custom';
  save(); fill(); refresh();
  hooks.onSettingsChanged?.();
  calibMsgEl.textContent = `Done. Field of view ${cfg.fovDeg}°, tilt up ${cfg.camTiltDeg}°, turn ${cfg.camYawDeg}°. ` +
    'Now move your head to the right: the red dot in the front view must move right. If it moves left, select "Mirrored picture" and calibrate again.';
}

// Pure calculation (exported for testing). Returns { fov, tilt, yaw } in degrees, or null.
export function solveCalibration(raw) {
  const c = camPosition(), e = plannedEye();
  const v = { x: e.x - c.x, y: e.y - c.y, z: e.z - c.z };
  const range = Math.hypot(v.x, v.y, v.z);
  const px = (cfg.mirror ? 1 : -1) * (raw.cx - 0.5) * raw.vw;
  const py = -(raw.cy - 0.5) * raw.vh;
  // dpx = f * IPD / depth, with depth = range * cos(angle off the lens axis). Solve for f.
  let f = range * raw.dpx / (cfg.ipdMm / 1000);
  for (let i = 0; i < 4; i++) {
    const off = Math.atan(Math.hypot(px, py) / f);
    f = range * Math.cos(off) * raw.dpx / (cfg.ipdMm / 1000);
  }
  const fov = 2 * Math.atan((raw.vw / 2) / f) / DEG;
  if (!(fov > 25 && fov < 130)) return null;
  // Direction to the eye in camera space, then the tilt and turn that rotate it onto the real direction.
  const d = { x: px / f, y: py / f, z: 1 };
  const tilt = Math.atan2(v.y, Math.hypot(v.x, v.z)) - Math.atan2(d.y, Math.hypot(d.x, d.z));
  const dt = camDirToScreen(d, tilt / DEG, 0);
  const yaw = Math.atan2(v.x, v.z) - Math.atan2(dt.x, dt.z);
  return { fov, tilt: tilt / DEG, yaw: yaw / DEG };
}
