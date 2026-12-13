# Part 3: head tracking drives the FM26 camera

The head-tracking app (part 1) sends your head position to the FM26 HeadCam plugin (part 2) over a local WebSocket (port 4243). The plugin moves the match camera with your head and shifts the lens, so the pitch acts like a window.

## How it works

1. The app tracks your head and sends its position (in metres, relative to the screen) about 30 times a second.
2. The plugin finds the **focus point**: the place where the centre of the view meets the pitch.
3. The plugin moves the camera with your head, along the current view. Scale = focus distance ÷ your viewing distance. So the pitch area at the focus point fills the screen like a real window.
4. The plugin shifts the lens (off-axis projection, the same maths as part 1). The focus point stays still on screen. Things in front of it and behind it move in opposite directions, and that gives the depth.
5. After each frame, the plugin restores the game camera. FM26's own camera logic is not changed.

## First test

### 1. Copy your settings (one time only)

The tracker for the game runs in its own Edge profile. It gets your setup and calibration from a settings file.

1. Close the old server window, if it is open. The server script changed.
2. Start the server:

   ```powershell
   powershell -ExecutionPolicy Bypass -File part1-head-tracking\serve.ps1
   ```

3. Open `http://localhost:8080` in your normal Edge. The app saves your settings to `part1-head-tracking\settings.json`.
4. Close that Edge tab.

### 2. Start the tracker

```powershell
powershell -ExecutionPolicy Bypass -File part1-head-tracking\start-for-game.ps1
```

1. A small Edge window opens: **FM26 head tracker**.
2. Allow camera access. The first time, select **Setup and calibration** and check that the phone is the camera device.
3. The window must show `Tracking 25/s` or more, and your head position.
4. Do not minimise this window. FM26 can cover it.

### 3. Start FM26

1. Start FM26 and start a match in the 3D view.
2. The tracker window must show `Game: connected, sending 30/s`.
3. The status text in FM26 must show `Head: tracking, 30/s`.
4. Sit in your normal position. Press **Ctrl+Num2** to set this position as the centre.
5. Move your head to the side, up and down, and forward and back.

### 4. Tune

| Key | Effect |
|---|---|
| Ctrl+Num1 | Head tracking on/off |
| Ctrl+Num2 | Set the centre to where your head is now |
| Ctrl+Num3 | Use the planned eye position from the app setup as the centre |
| Ctrl+Num8 | Window effect (lens shift) on/off. Off = the camera only moves. |
| Ctrl+Num4 / Ctrl+Num6 | Focus distance smaller / larger |
| Ctrl+Num7 / Ctrl+Num9 | Strength smaller / larger |

Strength 1 is the physically correct window for your screen and seat. Increase it for a stronger effect.

## If something goes wrong

| Problem | What to do |
|---|---|
| Tracker window: `Tracking` drops to 0 when FM26 is in front | Edge pauses the page. Tell me. Then we try FM26 in windowed mode, or opentrack. |
| Tracker window: `Game: waiting for FM26` | The plugin is not running, or another program uses port 4243. Check `BepInEx\LogOutput.log` for `Head link`. |
| FM26: `Head: waiting for the tracker app` | Start the tracker with `start-for-game.ps1`. |
| FM26: `Head: connected, no face found` | Your face is not in the camera picture. Check the tracker window. |
| The view moves the wrong way left/right | In the app setup, select or clear **Mirrored picture**, and calibrate again. |
| The view shakes | In the app, lower **Still smoothing**. In FM26, lower the strength (Ctrl+Num7). |
| The game breaks | Press Ctrl+Num1 (head off) or Num5 (all offsets off). To remove the plugin, delete `BepInEx\plugins\FM26HeadCam`. |

Send me `BepInEx\LogOutput.log` after the test.
