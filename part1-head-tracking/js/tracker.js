// Webcam + MediaPipe Face Landmarker. Produces raw eye measurements in camera pixels.
import { cfg } from './config.js';

const MP_VER = '0.10.14';
const MP_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/vision_bundle.mjs`;
const MP_WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VER}/wasm`;
const MP_MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Iris landmarks in the 478-point face mesh: centre + 4 points on the iris edge.
const LEFT_IRIS = [468, 469, 470, 471, 472];
const RIGHT_IRIS = [473, 474, 475, 476, 477];

const video = document.getElementById('video');
let landmarker = null, stream = null, lastVideoTime = -1;

export const running = () => !!stream;

export async function listCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
}

export async function start(onStatus) {
  try {
    onStatus('Loading the face tracker...');
    if (!landmarker) {
      const vision = await import(MP_URL);
      const fileset = await vision.FilesetResolver.forVisionTasks(MP_WASM);
      landmarker = await vision.FaceLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MP_MODEL, delegate: 'GPU' },
        runningMode: 'VIDEO', numFaces: 1,
      });
    }
    onStatus('Starting the camera...');
    stop();
    // Camera IDs are different in each browser profile. If the saved ID is not found, find the camera by name.
    const pickId = async () => {
      const devs = await listCameras();
      if (cfg.camId && devs.some((d) => d.deviceId === cfg.camId)) return cfg.camId;
      const byName = cfg.camLabel && devs.find((d) => d.label && d.label === cfg.camLabel);
      return byName ? byName.deviceId : '';
    };
    const open = async (id) => {
      const [w, h] = cfg.res.split('x').map(Number);
      const c = { width: { ideal: w }, height: { ideal: h } };
      if (id) c.deviceId = { exact: id };
      return navigator.mediaDevices.getUserMedia({ video: c });
    };
    let id = await pickId();
    try { stream = await open(id); } catch (e) { if (!id) throw e; stream = await open(''); }
    // Camera names are only visible after camera access is allowed. Check again, and switch if needed.
    if (cfg.camLabel && stream.getVideoTracks()[0]?.label !== cfg.camLabel) {
      const id2 = await pickId();
      if (id2) { stop(); stream = await open(id2); }
    }
    video.srcObject = stream;
    await video.play();
    lastVideoTime = -1;
    const label = stream.getVideoTracks()[0]?.label || 'camera';
    onStatus(`Camera: ${label}, ${video.videoWidth}x${video.videoHeight}`);
    return true;
  } catch (err) {
    console.error(err);
    onStatus('Camera failed: ' + err.message);
    stop();
    return false;
  }
}

export function stop() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
}

const mean = (lm, ids) => {
  let x = 0, y = 0;
  for (const i of ids) { x += lm[i].x; y += lm[i].y; }
  return { x: x / ids.length, y: y / ids.length };
};

// Returns: undefined = no new camera frame, null = no face found, else a raw measurement:
// cx, cy = eye midpoint (0..1 of the picture), dpx = distance between the irises in pixels.
export function poll(nowMs) {
  if (!landmarker || !stream || video.readyState < 2 || video.currentTime === lastVideoTime) return undefined;
  lastVideoTime = video.currentTime;
  const res = landmarker.detectForVideo(video, nowMs);
  if (!res.faceLandmarks || res.faceLandmarks.length === 0) return null;
  const lm = res.faceLandmarks[0];
  const a = mean(lm, LEFT_IRIS), b = mean(lm, RIGHT_IRIS);
  const vw = video.videoWidth, vh = video.videoHeight;
  return {
    cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2,
    dpx: Math.hypot((a.x - b.x) * vw, (a.y - b.y) * vh),
    vw, vh, a, b,
  };
}

// Draws the camera picture as a mirror (move right -> you move right in the picture),
// when the "Mirror" setting is correct.
export function drawPreview(canvas, raw) {
  if (!stream || video.readyState < 2) return false;
  const ctx = canvas.getContext('2d');
  const h = Math.round(canvas.width * video.videoHeight / video.videoWidth);
  if (canvas.height !== h) canvas.height = h;
  const cw = canvas.width, ch = canvas.height;
  ctx.save();
  if (!cfg.mirror) { ctx.translate(cw, 0); ctx.scale(-1, 1); }
  ctx.drawImage(video, 0, 0, cw, ch);
  if (raw) {
    ctx.fillStyle = '#3f3';
    for (const p of [raw.a, raw.b]) { ctx.beginPath(); ctx.arc(p.x * cw, p.y * ch, 4, 0, 7); ctx.fill(); }
  }
  ctx.restore();
  // Centre cross: aim the camera so that your eyes are near it.
  ctx.strokeStyle = 'rgba(255,255,255,.5)';
  ctx.beginPath(); ctx.moveTo(cw / 2 - 12, ch / 2); ctx.lineTo(cw / 2 + 12, ch / 2);
  ctx.moveTo(cw / 2, ch / 2 - 12); ctx.lineTo(cw / 2, ch / 2 + 12); ctx.stroke();
  return true;
}
