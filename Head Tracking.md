# Head tracking mod

## My thoughts and next steps

- Built with Claude Code; using a phone as a webcam worked well.
- The 3D window effect is limited by human depth perception. It may feel strongest with one eye covered.
- The head-tracking-to-game connection has been built and tested in side a match. It functions well and has tools to reduce sensitivity.
- The free moving camera was useful but could have some more intuitive controls
- I’d revisit the 3D effect with a VR headset, which could provide stereo input.

## What the project achieved

**In short:** it tracks your head with a camera and uses that movement to change the Football Manager 26 match view, making the screen feel more like a window onto the pitch.

### What’s working

- **Head-tracking demo:** a browser app uses the webcam to find your eyes and head position, then shifts a 3D scene to create a window-like effect.
- **Live camera mod:** a BepInEx plugin lets you move, turn, and zoom the FM26 match camera with the numpad. It was tested in a match.
- **Head tracking link:** the tracker app sends head position to the game plugin over a local connection. The plugin and app mode are built and installed; the connection was tested outside the game.

### How it works

1. The webcam tracks your head position relative to the screen.
2. The app sends that position to the FM26 plugin.
3. The plugin moves the match camera and shifts its lens so the pitch appears to move with your viewpoint, creating parallax.
4. The plugin restores the game camera after each frame, leaving FM26’s own camera behavior intact.

### Still to try

- If returning to the 3D effect, explore using a VR headset for stereo input.
