# Part 2: FM26 live camera mod (FM26 HeadCam)

A BepInEx plugin that adds a live offset to the FM26 match camera. You move, turn and zoom the camera with the numpad while a match plays.

The plugin changes the camera just before Unity draws each frame. After the frame, it puts the camera back. The game's own camera logic (Cinemachine and FM's camera director) always sees its own pose, so the offset never builds up and the game camera still works normally.

## Install

The plugin is already built and installed in:

`C:\Program Files (x86)\Steam\steamapps\common\Football Manager 26\BepInEx\plugins\FM26HeadCam\FM26HeadCam.dll`

To build it again (close FM26 first):

```powershell
dotnet build -c Release part2-camera-mod\FM26HeadCam
```

The build copies the DLL into the game folder. To build without the copy, add `-p:Deploy=false`.

## First test

1. Turn NumLock on.
2. Start FM26 and load a save.
3. At the top left of the screen, look for the text `HeadCam ON | camera: ...`. If it is there, the plugin runs.
4. Start a match. Use the 3D match view.
5. Press **Num.** (numpad decimal point). The plugin writes a list of all cameras to the log.
6. Hold **Num6**. The camera must move to the right. Hold **Num4** to move it back.
7. Press **Num0** to reset the offset.
8. Close FM26. Send me the log file: `C:\Program Files (x86)\Steam\steamapps\common\Football Manager 26\BepInEx\LogOutput.log`

## Keys (NumLock on)

The move keys move the camera along the view you see on screen, after any turn and tilt. Forward always moves into the picture, right always moves to the right of the picture. The turn is about the world vertical axis, so the horizon stays level, like when you turn your head. The tilt is about the view's own left-right axis, like when you look up or down. The offset is relative to the game camera, so it follows the game camera when that moves.

| Key | Effect |
|---|---|
| Num5 | Offset on/off |
| Num4 / Num6 | Move left / right |
| Num2 / Num8 | Move down / up |
| Num7 / Num9 | Move back / forward |
| Num1 / Num3 | Turn left / right |
| Num- / Num+ | Tilt down / up |
| Num/ / Num* | Field of view smaller / larger |
| Num0 | Reset the offset |
| Num. | Write the camera list to the log |
| Shift (hold) | 4x faster |
| Alt (hold) | 4x slower |
| Ctrl+Num5 | Use the next camera on screen |
| Ctrl+Num0 | Reload the config file |
| Ctrl+Num. | Show or hide the status text |

The keys only work when the FM26 window has focus.

## Settings file

`BepInEx\config\fm26.headcam.cfg`

The plugin saves the offset when you release a key. You can edit the file while the game runs, then press **Ctrl+Num0** to load it.

| Setting | Meaning |
|---|---|
| `Enabled` | Apply the offset |
| `TargetCamera` | Part of the camera name. Empty = automatic (the camera with a `CinemachineBrain`). |
| `ShowOverlay` | Show the status text |
| `Right`, `Up`, `Forward` | Position offset in Unity units, along the camera axes |
| `TurnDeg`, `TiltDeg` | Rotation offset in degrees |
| `FovDeltaDeg` | Added to the vertical field of view |
| `MoveSpeed`, `TurnSpeed`, `FovSpeed` | Key speeds |

## If something goes wrong

- **No status text:** look in `LogOutput.log` for `FM26 HeadCam`. If you see an error, send me the log.
- **The camera does not move:** press **Num.** and send me the log. The plugin may have picked the wrong camera. Use **Ctrl+Num5** to try the next camera.
- **The log says "Fallback mode: LateUpdate":** the plugin could not use the render events. The offset can still work, but it may flicker. Send me the log.
- **Remove the mod:** delete the `BepInEx\plugins\FM26HeadCam` folder.

## Files

| File | Contents |
|---|---|
| `FM26HeadCam/Plugin.cs` | Plugin entry point |
| `FM26HeadCam/Settings.cs` | Config file entries |
| `FM26HeadCam/Keys.cs` | Keyboard input (Win32) |
| `FM26HeadCam/CameraRig.cs` | Camera finder, offset, render hooks, overlay |
