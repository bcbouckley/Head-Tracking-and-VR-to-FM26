using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

namespace FM26HeadCam;

// Reads the keyboard with Win32. This works with any Unity input system the game uses.
internal static class Keys
{
    public const int Shift = 0x10, Ctrl = 0x11, Alt = 0x12;
    public const int Num0 = 0x60, Num1 = 0x61, Num2 = 0x62, Num3 = 0x63, Num4 = 0x64,
                     Num5 = 0x65, Num6 = 0x66, Num7 = 0x67, Num8 = 0x68, Num9 = 0x69,
                     NumMul = 0x6A, NumAdd = 0x6B, NumSub = 0x6D, NumDot = 0x6E, NumDiv = 0x6F;

    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int vKey);
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);

    private static readonly Dictionary<int, bool> Prev = new();
    private static readonly Dictionary<int, bool> Now = new();
    private static bool focused;

    // Call once per frame, before Held / Pressed / Released.
    public static void Tick()
    {
        GetWindowThreadProcessId(GetForegroundWindow(), out var pid);
        focused = pid == (uint)Environment.ProcessId;
        Prev.Clear();
        foreach (var kv in Now) Prev[kv.Key] = kv.Value;
        Now.Clear();
    }

    public static bool Held(int vk)
    {
        if (!focused) return false;
        if (!Now.TryGetValue(vk, out var v)) Now[vk] = v = (GetAsyncKeyState(vk) & 0x8000) != 0;
        return v;
    }

    public static bool Pressed(int vk) => Held(vk) && !(Prev.TryGetValue(vk, out var p) && p);
    public static bool Released(int vk) => !Held(vk) && Prev.TryGetValue(vk, out var p) && p;
}
