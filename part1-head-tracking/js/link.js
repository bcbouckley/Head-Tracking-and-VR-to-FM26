// Sends the head position to the FM26 HeadCam plugin over a local WebSocket.
import { cfg } from './config.js';

export const link = { connected: false, sent: 0, rate: 0 };

let ws = null, retryAt = 0, countT = performance.now(), count = 0;

// Call often. Opens the connection when "Send to game" is on, and retries every 2 s.
export function update(now) {
  if (now - countT >= 1000) { link.rate = count * 1000 / (now - countT); count = 0; countT = now; }
  if (!cfg.sendToGame) {
    if (ws) { ws.onclose = null; ws.close(); ws = null; }
    link.connected = false;
    return;
  }
  if (!ws && now >= retryAt) connect();
}

function connect() {
  try {
    ws = new WebSocket(`ws://localhost:${cfg.gamePort}/headcam`);
  } catch {
    ws = null; retryAt = performance.now() + 2000; return;
  }
  ws.onopen = () => { link.connected = true; };
  ws.onclose = () => { link.connected = false; ws = null; retryAt = performance.now() + 2000; };
  ws.onerror = () => { /* onclose follows */ };
}

// head: filtered head position in screen space (metres), or null when no face is found.
export function send(head) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  const msg = {
    ok: !!head,
    x: head ? head.x : 0, y: head ? head.y : 0, z: head ? head.z : 0,
    // Planned eye position from the setup. The plugin uses it as the centre (no head offset).
    ex: 0, ey: cfg.eyeHeightCm / 100, ez: cfg.viewDistCm / 100,
    sw: cfg.screenWcm / 100, sh: cfg.screenHcm / 100,
  };
  ws.send(JSON.stringify(msg));
  link.sent++; count++;
}
