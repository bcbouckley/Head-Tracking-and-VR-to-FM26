# Head Tracking and VR to FM26

Move your head, and the Football Manager 26 match camera moves with you. The screen acts like a window onto the pitch.

A webcam or a phone tracks your head. A BepInEx plugin moves the FM26 match camera and shifts its lens to match. This gives depth from movement (parallax) on a normal screen.

**VR does not work yet.** The last part of this page gives the steps to watch a match in VR with a Meta Quest 3.

## Status

| Part | What it does | Status |
|---|---|---|
| [1. Head tracking app](part1-head-tracking/) | Finds your eyes with a camera and shows a 3D window demo in the browser | Works |
| [2. Camera mod](part2-camera-mod/) | Moves, turns and zooms the FM26 match camera with the numpad | Works, tested in a match |
| [3. Head tracking link](part3-head-to-game.md) | Sends your head position to the camera mod | Works, tested in a match |
| 4. VR on a Meta Quest 3 | Shows the match in stereo 3D in the headset | Not started. See [Next steps](#next-steps-watch-a-match-in-vr-on-a-meta-quest-3). |

[PLAN.md](PLAN.md) is the original build plan. Its status table is older than the one above.

## How it works

```
Camera  ->  Browser app  ->  WebSocket (localhost:4243)  ->  BepInEx plugin  ->  FM26 match camera
            (MediaPipe)                                      (off-axis lens)
```

1. The app measures the position of your eyes relative to the screen.
2. The app sends that position to the plugin about 30 times a second.
3. The plugin moves the camera just before Unity draws the frame. It also shifts the lens, so the focus point stays still on the screen.
4. The plugin restores the game camera after the frame. The camera logic of FM26 does not change.

The camera picture stays on your PC. The app downloads three.js and the MediaPipe face tracker from the internet.

## Install

### You need

- Windows, and Football Manager 26 on Steam
- [BepInEx 6](https://docs.bepinex.dev/master/articles/user_guide/installation/index.html), IL2CPP version. This project uses build `6.0.0-be.755`.
- [.NET SDK](https://dotnet.microsoft.com/download) 6 or newer, to build the plugin
- Microsoft Edge
- A webcam, or a phone that Windows shows as a webcam

### Steps

1. Install BepInEx in the FM26 folder.
2. Start FM26 one time, then close it. BepInEx makes the files that the build needs.
3. Open PowerShell in the folder of this repository.
4. Build the plugin. The build also copies it into the game.

   ```powershell
   dotnet build -c Release part2-camera-mod\FM26HeadCam
   ```

   If FM26 is not in the default Steam folder, add `-p:GameDir="D:\your\path\Football Manager 26"`.

5. Start the tracker.

   ```powershell
   powershell -ExecutionPolicy Bypass -File part1-head-tracking\start-for-game.ps1
   ```

6. Allow camera access. Then complete the setup and the calibration.
7. Start FM26 and open a match in the 3D view.
8. Sit in your normal position and press **Ctrl+Num2** to set the centre.

## Main keys (NumLock on)

| Key | Effect |
|---|---|
| Num5 | All offsets on or off |
| Num0 | Reset the camera offset |
| Ctrl+Num1 | Head tracking on or off |
| Ctrl+Num2 | Set the centre to your head position now |
| Ctrl+Num7 / Ctrl+Num9 | Less / more head movement strength |
| Ctrl+Num8 | Window effect on or off |

For all the keys, see [part 2](part2-camera-mod/README.md) and [part 3](part3-head-to-game.md).

## Next steps: watch a match in VR on a Meta Quest 3

The window effect on a flat screen has a limit. Both eyes see the same picture, so your brain still sees a flat screen. A headset gives each eye its own picture, and that gives real depth.

Two things must change for VR:

- **Stereo.** The game must draw the match two times, one time for each eye.
- **Head position.** The webcam cannot see your eyes when you wear a headset. The position must come from the Quest 3.

### Step 1. Check your PC

FM26 runs on the PC, and the PC sends the picture to the headset. The game does not run on the Quest 3 itself.

| Connection | Requirement |
|---|---|
| Meta Horizon Link (USB cable or Air Link) | A GPU on the [Meta supported list](https://www.meta.com/help/quest/140991407990979/). Meta lists the GTX 1050 Ti as **not** supported. |
| [Steam Link](https://help.steampowered.com/faqs/view/0E2C-406B-9135-38A4) | GTX 970, RX 570 or better, and 5 GHz Wi-Fi. The RX 6400 and the RX 6500 XT do not work. |
| Virtual Desktop (paid app) | Check its site for the GPU requirements. |

Stereo draws the match two times for each frame. Thus a GPU that only just runs FM26 is probably too slow for VR.

### Step 2. Watch on a large virtual screen (possible now, no stereo)

1. Connect the Quest 3 to the PC with one of the apps above.
2. Open the PC desktop in the headset and make the screen large.
3. Start FM26 and open a match in the 3D view.
4. Use the numpad keys of the camera mod to move the camera near the pitch.

This shows a flat picture on a large screen. It is a good test of the connection and of the picture quality. Set head tracking to off (Ctrl+Num1), because the webcam cannot track you.

### Step 3. Test an existing VR injector

[UnityVRMod](https://github.com/NewUnityModder/UnityVRMod) adds 6DOF stereo VR to Unity games that have no VR. On paper, it agrees with FM26:

| UnityVRMod needs | FM26 has |
|---|---|
| BepInEx 6 (build 647 or newer) | Build 755 works |
| Mono or IL2CPP | IL2CPP |
| DirectX 11, 64-bit | Direct3D 11 (from the game log) |
| About Unity 5.6 to the latest | Unity 6 (6000.0.52f1) |

**Nobody has tested this combination in this project.** UnityVRMod is a beta. The largest risk is that FM26 uses the Universal Render Pipeline (URP).

1. Make a backup of your saves.
2. Move the `BepInEx\plugins\FM26HeadCam` folder out of the game. Two mods must not control the same camera.
3. Install the **IL2CPP + OpenXR** version of UnityVRMod.
4. Set the OpenXR runtime on the PC to the app that connects your Quest 3.
5. Put on the headset, start FM26 and open a match.
6. If the view is wrong, set `Asserted Camera Overrides` to the match camera: `MatchPlaybackController/MainCamera`.
7. Change `VR World Scale` until the players have the correct size.
8. Press F11 to set VR to on or off.

If this works, steps 4 and 5 are not necessary. Go to step 6.

### Step 4. Add side-by-side 3D to this mod

This is the smallest change to the code in this repository. It gives real depth on a virtual screen.

1. In `CameraRig.cs`, draw the match two times, with the camera moved half of the eye distance to the left and to the right.
2. Use the existing `OffAxisMatrix()` for each eye. It already calculates the correct lens shift for an eye that is not in the centre.
3. Put the two pictures next to each other in one frame.
4. In Virtual Desktop, set the screen to side-by-side (SBS) mode.

The eye distance must use the same scale as the head movement: focus distance ÷ viewing distance. The menus will not be correct in this mode, so it needs a key to set it to on or off.

### Step 5. Add full VR to this mod

Do this if step 3 fails and you want to be *in* the stadium, not in front of a screen.

1. Add an OpenXR session to the plugin, with the Direct3D 11 device of the game.
2. Read the headset position and the two eye positions for each frame. They replace the data from the webcam.
3. Draw the match camera into one texture for each eye, with the lens shape that OpenXR gives.
4. Send the two textures to the headset.
5. Keep the save and restore method in `CameraRig.cs`, so the camera logic of FM26 does not change.

### Step 6. Make it comfortable

- **Do not follow the ball.** A camera that moves without your head can cause motion sickness. Lock the camera to one place in the stadium.
- **Add seats.** Make fixed positions: main stand, dugout, behind the goal, and a "tabletop" view with a small pitch in front of you.
- **Show the menus on a panel.** The FM26 menus are flat. Put them on a virtual screen in the stadium, or take off the headset between matches.
- **Keep the frame rate high.** Aim for a steady 72 frames a second. Decrease the match graphics quality first.

### Recommended order

Do step 1 and step 2 first, because they need no code. Then do step 3. It can save you the work of steps 4 and 5.

## Help is welcome

If you try UnityVRMod with FM26, open an issue. Tell us your GPU, your connection app and the result.

## Credits

- The window effect follows the idea of Johnny Lee's Wii Remote head tracking demo.
- Face tracking: [MediaPipe](https://github.com/google-ai-edge/mediapipe). Demo graphics: [three.js](https://threejs.org/). Mod loader: [BepInEx](https://github.com/BepInEx/BepInEx).
- Built with [Claude Code](https://claude.com/claude-code).

This is an unofficial fan project. It has no connection with Sports Interactive, SEGA or Meta. It contains no game files. Use mods at your own risk.
