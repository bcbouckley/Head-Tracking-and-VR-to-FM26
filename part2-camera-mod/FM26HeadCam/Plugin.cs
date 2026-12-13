using BepInEx;
using BepInEx.Logging;
using BepInEx.Unity.IL2CPP;

namespace FM26HeadCam;

[BepInPlugin(Guid, Name, Version)]
public class Plugin : BasePlugin
{
    public const string Guid = "fm26.headcam";
    public const string Name = "FM26 HeadCam";
    public const string Version = "0.3.0";

    internal static ManualLogSource L;
    internal static Settings S;

    public override void Load()
    {
        L = Log;
        S = new Settings(Config);
        L.LogInfo($"{Name} v{Version}");
        L.LogInfo("Keys (NumLock on): Num5 = on/off, Num4/6 = left/right, Num8/2 = up/down, Num7/9 = forward/back,");
        L.LogInfo("  Num1/3 = turn, Num-/+ = tilt, Num/ and Num* = field of view, Num0 = reset, Num. = list cameras,");
        L.LogInfo("  Ctrl+Num5 = next camera, Ctrl+Num0 = reload config file, Ctrl+Num. = show/hide overlay.");
        L.LogInfo("  Hold Shift = 4x faster, Alt = 4x slower.");
        L.LogInfo("Head: Ctrl+Num1 = on/off, Ctrl+Num2 = centre here, Ctrl+Num3 = planned centre, Ctrl+Num8 = window effect on/off,");
        L.LogInfo("  Ctrl+Num4/6 = focus distance, Ctrl+Num7/9 = strength.");
        AddComponent<CameraRig>();
    }
}
