# FM26 head-tracking mod: plan

## Status

| Part | What | Status |
|---|---|---|
| 1 | Head-tracking demo app | Done: `part1-head-tracking/` |
| 2 | Live camera mod for FM26 | Done and tested in a match: `part2-camera-mod/` (numpad keys, view-relative). |
| 3 | Head movement drives the FM26 camera | Built and installed (plugin 0.3.0 + app game mode). Link tested outside the game. Not yet tested in a match. Steps: `part3-head-to-game.md`. |

## What we know about FM26

These facts come from the local install at `C:\Program Files (x86)\Steam\steamapps\common\Football Manager 26`.

- Engine: Unity 6 (6000.0.52f1), compiled with **IL2CPP** (`GameAssembly.dll`).
- Render pipeline: **URP** (Universal Render Pipeline).
- Camera system: **Cinemachine 3** (`Unity.Cinemachine.dll`).
- Match code: `FM.Match.dll`, `SI.Match.dll`, `SI.MatchTypes.dll`.
- Mod loader: **BepInEx 6.0.0-be.755 (IL2CPP)** is installed and works. The interop assemblies are in `BepInEx\interop`. One plugin is already installed (`FM26PlayerExport`).

## Part 2: live camera mod

Goal: a BepInEx plugin that changes the match camera while a match plays.

### Steps

1. Install the .NET 6 SDK (or newer, targeting `net6.0`).
2. Create a class library project. Reference these files:
   - `BepInEx\core\BepInEx.Core.dll`, `BepInEx.Unity.IL2CPP.dll`, `Il2CppInterop.Runtime.dll`, `0Harmony.dll`
   - `BepInEx\interop\UnityEngine.CoreModule.dll`, `Il2Cppmscorlib.dll`, `Unity.Cinemachine.dll`, `Unity.RenderPipelines.Core.Runtime.dll`
3. **Find the camera.** Write a first plugin that logs every active `Camera` and every `CinemachineBrain` in each scene. Start a match and read `BepInEx\LogOutput.log`. Record the name of the match camera.
4. **Move the camera.** Add the offset after Cinemachine sets the pose in each frame:
   - Subscribe to `RenderPipelineManager.beginCameraRendering`. Save the camera pose, then apply the offset.
   - Subscribe to `endCameraRendering`. Restore the saved pose.
   - This keeps the FM camera logic unchanged. The offset never accumulates.
   - Fallback: a Harmony postfix on `CinemachineBrain` update, if the event does not work under IL2CPP.
5. **Live control.** Hotkeys to move, rotate and zoom the offset, and a hotkey to reset. Save values in the BepInEx config file (`BepInEx\config`). BepInEx reloads that file while the game runs.

Risk: SI can change class names in a patch. The plan uses only Unity and Cinemachine types where possible, because those names stay stable.

## Part 3: head tracking drives the camera

### Data link

The plugin listens on UDP port 4242 for the **opentrack** format: 6 doubles (x, y, z in cm, yaw, pitch, roll in degrees).

- Option A (recommended): use [opentrack](https://github.com/opentrack/opentrack) with its "neuralnet" webcam tracker and the "UDP over network" output. opentrack runs as a desktop app, so it keeps tracking while FM26 has focus.
- Option B: the part 1 browser app. A browser cannot send UDP, so the plugin also needs a WebSocket listener. Browsers slow down or stop pages that are not visible. This option only works if the browser window stays visible (for example on a second monitor).

### The 3D effect in the game

The FM camera sits high above the pitch. A head movement of a few cm must become a much larger movement in the game world.

1. Pick a focus distance `D`: the distance from the camera to the point it looks at (from Cinemachine).
2. Move the camera parallel to its image plane by `headOffset × worldScale`.
3. Shift the projection (lens shift) by `-cameraOffset × near / D` so the focus point stays at the same place on screen. Things in front of the focus point move one way and things behind it move the other way. That gives the parallax.
4. Use `camera.projectionMatrix` for the shifted frustum, or `camera.usePhysicalProperties` with `lensShift`. Call `ResetProjectionMatrix()` in `endCameraRendering`.
5. Add head yaw/pitch later as an option (look around). The window effect itself needs position only.

This is the same off-axis maths as `applyOffAxis()` in part 1, scaled to the game world.
