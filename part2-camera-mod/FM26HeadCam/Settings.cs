using BepInEx.Configuration;

namespace FM26HeadCam;

// All values are saved in BepInEx\config\fm26.headcam.cfg.
// You can edit that file while the game runs, then press Ctrl+Num0 to reload it.
internal class Settings
{
    public readonly ConfigFile File;

    public readonly ConfigEntry<bool> Enabled;
    public readonly ConfigEntry<string> TargetCamera;
    public readonly ConfigEntry<bool> ShowOverlay;

    // Offset from the game's own camera pose, so the offset follows the game camera.
    // Position is in the game camera's axes, in Unity units. The keys move along your current view
    // (after turn and tilt) and convert that movement into these values.
    public readonly ConfigEntry<float> Right, Up, Forward;
    public readonly ConfigEntry<float> TurnDeg, TiltDeg, FovDeltaDeg;

    public readonly ConfigEntry<float> MoveSpeed, TurnSpeed, FovSpeed;

    // Head tracking (part 3).
    public readonly ConfigEntry<bool> HeadEnabled, OffAxis;
    public readonly ConfigEntry<int> HeadPort;
    public readonly ConfigEntry<float> Strength, FocusScale, GroundHeight, FixedFocus, MinFocus, MaxFocus;
    public readonly ConfigEntry<string> FocusMode;

    public Settings(ConfigFile file)
    {
        File = file;
        // Do not write the file on each change (that happens every frame while a key is held).
        // The plugin saves when you release a key.
        File.SaveOnConfigSet = false;

        Enabled = file.Bind("General", "Enabled", true, "Apply the camera offset.");
        TargetCamera = file.Bind("General", "TargetCamera", "",
            "Part of the name of the camera to change. Empty = choose automatically (the camera with a CinemachineBrain).");
        ShowOverlay = file.Bind("General", "ShowOverlay", true, "Show the status text at the top left of the screen.");

        Right = file.Bind("Offset", "Right", 0f, "Position offset to the right, in Unity units, along the game camera's axes.");
        Up = file.Bind("Offset", "Up", 0f, "Position offset up, in Unity units, along the game camera's axes.");
        Forward = file.Bind("Offset", "Forward", 0f, "Position offset forward, in Unity units, along the game camera's axes.");
        TurnDeg = file.Bind("Offset", "TurnDeg", 0f, "Turn to the right, in degrees (-180 to 180), about the world vertical axis. The horizon stays level.");
        TiltDeg = file.Bind("Offset", "TiltDeg", 0f, "Tilt up, in degrees (-89 to 89), about the view's own left-right axis.");
        FovDeltaDeg = file.Bind("Offset", "FovDeltaDeg", 0f, "Add to the vertical field of view, in degrees.");

        MoveSpeed = file.Bind("Keys", "MoveSpeed", 5f, "Units per second while a move key is held.");
        TurnSpeed = file.Bind("Keys", "TurnSpeed", 20f, "Degrees per second while a turn or tilt key is held.");
        FovSpeed = file.Bind("Keys", "FovSpeed", 10f, "Degrees per second while a field-of-view key is held.");

        HeadEnabled = file.Bind("Head", "Enabled", true, "Use the head position from the head-tracking app.");
        HeadPort = file.Bind("Head", "Port", 4243, "Local port for the WebSocket from the head-tracking app. Restart the game after a change.");
        OffAxis = file.Bind("Head", "OffAxis", true,
            "Window effect: shift the lens so that the focus point stays still on screen while the camera moves. Off = the camera only moves.");
        Strength = file.Bind("Head", "Strength", 1f,
            "Multiplies the head movement. 1 = physically correct window effect for your screen and seat.");
        FocusMode = file.Bind("Head", "FocusMode", "Ground",
            "Ground = the focus point is where the view centre hits the pitch. Fixed = use FixedFocus.");
        FocusScale = file.Bind("Head", "FocusScale", 1f, "Multiplies the focus distance. Larger = the screen plane is further into the scene.");
        GroundHeight = file.Bind("Head", "GroundHeight", 0f, "Height (Unity y) of the pitch surface, for FocusMode = Ground.");
        FixedFocus = file.Bind("Head", "FixedFocus", 50f, "Focus distance in Unity units, for FocusMode = Fixed, or when the view does not hit the pitch.");
        MinFocus = file.Bind("Head", "MinFocus", 5f, "Smallest allowed focus distance, in Unity units.");
        MaxFocus = file.Bind("Head", "MaxFocus", 400f, "Largest allowed focus distance, in Unity units.");

        File.Save();
    }

    public bool HasOffset =>
        Right.Value != 0 || Up.Value != 0 || Forward.Value != 0 ||
        TurnDeg.Value != 0 || TiltDeg.Value != 0 || FovDeltaDeg.Value != 0;

    public void ResetOffset()
    {
        Right.Value = Up.Value = Forward.Value = 0;
        TurnDeg.Value = TiltDeg.Value = FovDeltaDeg.Value = 0;
    }
}
