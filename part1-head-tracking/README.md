# Part 1: Head-tracked 3D window

A browser demo of the Johnny Lee "window" effect. The app finds your eyes with a camera and moves a virtual camera to match your head. The screen then acts like a window into a 3D box.

## Run it

1. Open PowerShell in this folder.
2. Start the local server:

   ```powershell
   powershell -ExecutionPolicy Bypass -File serve.ps1
   ```

3. Open `http://localhost:8080` in Chrome or Edge, on the TV.
4. The setup screen opens the first time. Complete it (see below).
5. In the 3D view, press F11 for full screen. The effect is only correct in full screen.

The page loads three.js and the MediaPipe face tracker from the internet.

## Setup screen

The setup screen shows a front view and a side view of your TV, camera and head, to scale. The advice list updates as you type. To open it again, select **Setup** in the panel.

1. **Screen.** Select the Hisense R50B7120UK preset (visible picture 109.6 × 61.6 cm), or type your own sizes.
2. **Camera.** Select the Nothing Phone (3a) preset (about 72° horizontal field of view in 16:9 video). Use 1920 × 1080.
3. **Camera position.** Select the edge, and measure the gap, the side offset and the distance in front of the screen. Select **Point at my head** to get a first tilt value.
4. **You.** Measure the distance from the screen to your eyes, and your eye height compared with the picture centre.
5. **Calibrate.** Start the camera, sit at the planned position and select **Calibrate**. The app then calculates the true field of view, tilt and turn of the camera.
6. Move your head to the right. The red dot in the front view must move right. If it moves left, select **Mirrored picture** and calibrate again.

### Why the resolution matters

The app finds your distance from the gap between your pupils in the camera picture. At 180 cm with the phone camera, the gap is about 14 px at 640 × 480, but about 47 px at 1920 × 1080. More pixels give a steadier distance reading.

## Use a phone as the camera

The phone must show up in Windows as a normal webcam.

- **Android, Windows 11 built-in:** open **Settings > Bluetooth & devices > Mobile devices**, set **Allow this PC to access your mobile devices** to On, add the phone with **Manage devices** (the phone needs **Link to Windows**), and set **Use as a connected camera** to On.
- **Other apps:** Camo, DroidCam or Iriun. A USB cable gives less lag than Wi-Fi.

On the phone, turn off auto-framing, face-tracking zoom and video stabilisation, if the app has them. Keep the zoom at 1×.

## Controls in the 3D view

| Key or control | Effect |
|---|---|
| H | Hide or show the panel |
| C | Set the current head position as the centre |
| R | Reset the centre |
| Mouse mode + mouse wheel | Simulate head movement and distance |
| Still smoothing | Jitter filter when the head is still. Lower = smoother, but more lag. |
| Fast response | How fast the filter follows quick movement. Higher = less lag, more jitter. |
| Exaggerate | Multiply side and up/down movement |
| Pop-out (% of distance) | How far the nearest targets come out of the screen, as a percentage of your viewing distance. 40 % at 180 cm = 72 cm out. |
| Pitch at the glass (%) | How much of the pitch length is in front of the screen |

## Why some things stay still

The screen acts like a window. Anything at the glass stays still when you move your head. Things behind the glass move with your head. Things in front of the glass move the opposite way.

Targets that come out of the screen are kept near the centre. A target in front of the glass that touches a screen edge gets cut off by the edge, and that breaks the 3D effect.

## Files

| File | Contents |
|---|---|
| `index.html` | Page layout, setup screen and panel |
| `js/config.js` | Settings, presets, camera-to-screen geometry |
| `js/tracker.js` | Camera and MediaPipe face tracker |
| `js/scene.js` | 3D scenes and the off-axis projection |
| `js/setup.js` | Setup screen, drawings, advice, calibration |
| `js/main.js` | Filter, panel and main loop |
