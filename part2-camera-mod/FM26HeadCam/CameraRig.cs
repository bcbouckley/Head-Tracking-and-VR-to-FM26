using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using BepInEx.Configuration;
using Il2CppInterop.Runtime;
using Il2CppInterop.Runtime.Attributes;
using Unity.Cinemachine;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using Il2CppCameraList = Il2CppSystem.Collections.Generic.List<UnityEngine.Camera>;

namespace FM26HeadCam;

// Finds the game camera and adds a live offset to it.
//
// How the offset is applied without changing the game's own camera logic:
//   beginContextRendering (before the frame is drawn): save the camera pose, then apply the offset.
//   endContextRendering   (after the frame is drawn):  restore the saved pose.
// So Cinemachine and FM's camera scripts always see their own pose, and the offset never accumulates.
// If the render events cannot be used, the plugin falls back to LateUpdate (apply) + next Update (restore).
public class CameraRig : MonoBehaviour
{
    public CameraRig(IntPtr ptr) : base(ptr) { }

    private static CameraRig instance;
    // [HideFromIl2Cpp]: plugin-only members that Unity never calls. This stops interop warnings in the log.
    [HideFromIl2Cpp] private Settings S => Plugin.S;

    private Camera target;
    private string targetPath = "";
    private bool renderHooks;
    // Keep references to the converted delegates, so that the garbage collector does not remove them.
    private static Il2CppSystem.Action<ScriptableRenderContext, Il2CppCameraList> beginDelegate, endDelegate;

    // Saved poses of the cameras that we changed in this frame. proj = we set a custom projection matrix.
    private readonly List<(Camera cam, Vector3 pos, Quaternion rot, float fov, bool proj)> saved = new();

    private float nextScan;
    private string lastSignature = "";
    private int cycleIndex = -1;
    private string status = "";

    // ---------------- head tracking state ----------------
    private HeadLink head;
    // Head offset from the centre position, in metres, in screen space (x = right, y = up, z = towards you).
    private Vector3 headOffset;
    private Vector3 lastHeadAbs;
    private bool hasHeadAbs;
    // Centre position set with Ctrl+Num2. Null = use the planned eye position from the app setup.
    private Vector3? headCentre;
    private float eyeDistance = 1.8f;
    private float lastFocus, headRate, rateT;
    private string headState = "starting";

    private void Start()
    {
        instance = this;
        HookRenderEvents();
        head = new HeadLink();
        head.Start(S.HeadPort.Value);
    }

    // ---------------- render hooks ----------------

    private void HookRenderEvents()
    {
        try
        {
            beginDelegate = DelegateSupport.ConvertDelegate<Il2CppSystem.Action<ScriptableRenderContext, Il2CppCameraList>>(
                new Action<ScriptableRenderContext, Il2CppCameraList>(OnBeginContext));
            endDelegate = DelegateSupport.ConvertDelegate<Il2CppSystem.Action<ScriptableRenderContext, Il2CppCameraList>>(
                new Action<ScriptableRenderContext, Il2CppCameraList>(OnEndContext));
            RenderPipelineManager.add_beginContextRendering(beginDelegate);
            RenderPipelineManager.add_endContextRendering(endDelegate);
            renderHooks = true;
            Plugin.L.LogInfo("Camera offset mode: render events (beginContextRendering / endContextRendering).");
        }
        catch (Exception e)
        {
            renderHooks = false;
            Plugin.L.LogWarning("Render events not available. Fallback mode: LateUpdate. Reason: " + e.Message);
        }
    }

    private static void OnBeginContext(ScriptableRenderContext ctx, Il2CppCameraList cams)
    {
        try { instance?.ApplyOffset(); }
        catch (Exception e) { Plugin.L.LogError("ApplyOffset: " + e); }
    }

    private static void OnEndContext(ScriptableRenderContext ctx, Il2CppCameraList cams)
    {
        try { instance?.RestorePoses(); }
        catch (Exception e) { Plugin.L.LogError("RestorePoses: " + e); }
    }

    // ---------------- Unity loop ----------------

    private void Update()
    {
        if (!renderHooks) RestorePoses();
        Keys.Tick();
        HandleKeys(Time.unscaledDeltaTime);
        UpdateHead(Time.unscaledDeltaTime);
        if (Time.unscaledTime >= nextScan)
        {
            nextScan = Time.unscaledTime + 2f;
            ScanCameras();
        }
    }

    private void LateUpdate()
    {
        if (!renderHooks) ApplyOffset();
    }

    // ---------------- offset ----------------

    private void ApplyOffset()
    {
        if (saved.Count > 0) RestorePoses();
        if (target == null || !target.isActiveAndEnabled) return;

        var t = target.transform;
        Vector3 oldPos = t.position;
        Quaternion oldRot = t.rotation;
        lastGameRot = oldRot;
        if (!S.Enabled.Value) return;
        bool useHead = S.HeadEnabled.Value && headOffset != Vector3.zero;
        if (!S.HasOffset && !useHead) return;

        // 1. Numpad offset. It is relative to the game camera, so it follows the game camera (for example the ball).
        Vector3 basePos = oldPos + oldRot * OffsetPosition;
        Quaternion baseRot = ViewRotation(oldRot);

        // 2. Head offset, along the current view. This is the part 1 window effect, scaled to the game world:
        //    the focus point (where the view centre hits the pitch) acts as the screen plane.
        //    Scale = focus distance (game units) / your distance to the screen (metres), so the pitch area
        //    at the focus point fills the screen like a real window.
        Vector3 o = Vector3.zero;
        float focus = 0f;
        if (useHead)
        {
            focus = FocusDistance(basePos, baseRot);
            lastFocus = focus;
            float scale = focus / Mathf.Max(0.2f, eyeDistance) * S.Strength.Value;
            // Screen space z points towards you. Camera space z points into the scene.
            o = new Vector3(headOffset.x * scale, headOffset.y * scale, -headOffset.z * scale);
            o.z = Mathf.Min(o.z, 0.8f * focus); // never move through the focus plane
        }
        Vector3 newPos = basePos + baseRot * o;
        Quaternion newRot = baseRot;
        Quaternion delta = newRot * Quaternion.Inverse(oldRot);
        bool offAxis = useHead && S.OffAxis.Value;

        Move(target, newPos, newRot, offAxis, o, focus);

        // Overlay cameras stacked on this camera (URP camera stack) must move the same way.
        foreach (var overlay in StackOf(target))
        {
            var ot = overlay.transform;
            Move(overlay, newPos + delta * (ot.position - oldPos), delta * ot.rotation, offAxis, o, focus);
        }
    }

    // Distance from the camera to the focus point, in Unity units.
    [HideFromIl2Cpp]
    private float FocusDistance(Vector3 pos, Quaternion rot)
    {
        Vector3 fwd = rot * Vector3.forward;
        float d = S.FixedFocus.Value;
        if (string.Equals(S.FocusMode.Value, "Ground", StringComparison.OrdinalIgnoreCase) && fwd.y < -0.05f)
            d = (pos.y - S.GroundHeight.Value) / -fwd.y;
        return Mathf.Clamp(d * S.FocusScale.Value, S.MinFocus.Value, S.MaxFocus.Value);
    }

    // Off-axis (asymmetric) frustum, the same maths as applyOffAxis() in part 1.
    // The rectangle that the original camera sees at the focus distance stays fixed on screen,
    // while the camera itself is moved by o (camera axes).
    [HideFromIl2Cpp]
    private static Matrix4x4 OffAxisMatrix(Camera cam, Vector3 o, float focus)
    {
        float n = cam.nearClipPlane, f = cam.farClipPlane;
        float h = focus * Mathf.Tan(cam.fieldOfView * 0.5f * Mathf.Deg2Rad), w = h * cam.aspect;
        float k = n / Mathf.Max(focus - o.z, 0.05f * focus);
        return Matrix4x4.Frustum((-w - o.x) * k, (w - o.x) * k, (-h - o.y) * k, (h - o.y) * k, n, f);
    }

    // Reads the newest head position from the app (game thread).
    [HideFromIl2Cpp]
    private void UpdateHead(float dt)
    {
        if (Time.unscaledTime - rateT >= 1f)
        {
            headRate = head.TakeReceivedCount() / Mathf.Max(0.001f, Time.unscaledTime - rateT);
            rateT = Time.unscaledTime;
        }
        var p = head.Latest;
        bool tracking = false;
        if (!S.HeadEnabled.Value) headState = "off (Ctrl+Num1)";
        else if (!head.Listening) headState = $"cannot listen on port {head.Port}: {head.Error}";
        else if (!head.Connected) headState = "waiting for the tracker app";
        else if (p.AgeSeconds > 0.5) headState = "connected, no data";
        else if (!p.Ok) headState = "connected, no face found";
        else
        {
            tracking = true;
            headState = "tracking";
            lastHeadAbs = new Vector3((float)p.X, (float)p.Y, (float)p.Z);
            hasHeadAbs = true;
            var centre = headCentre ?? new Vector3((float)p.Ex, (float)p.Ey, (float)p.Ez);
            eyeDistance = centre.z;
            headOffset = lastHeadAbs - centre;
        }
        // No head data: move the camera back to the centre slowly, so the view does not jump.
        if (!tracking) headOffset = Vector3.MoveTowards(headOffset, Vector3.zero, 0.5f * dt);
    }

    // Offset position, in the game camera's axes.
    private Vector3 OffsetPosition => new(S.Right.Value, S.Up.Value, S.Forward.Value);

    // Game camera rotation in the last frame. MoveInView needs it, because the turn axis is the world vertical.
    private Quaternion lastGameRot = Quaternion.identity;

    // Final view rotation, from the game camera rotation:
    //   turn = about the world vertical axis, so the horizon stays level (like turning your head),
    //   tilt = about the view's own left-right axis (like looking up or down).
    // Unity: positive rotation about x looks down, so tilt up = negative angle.
    [HideFromIl2Cpp]
    private Quaternion ViewRotation(Quaternion gameRot) =>
        Quaternion.AngleAxis(S.TurnDeg.Value, Vector3.up) * gameRot * Quaternion.AngleAxis(-S.TiltDeg.Value, Vector3.right);

    // Moves the offset along the current view: x = right, y = up, z = forward, as you see it on screen.
    // Part 3 uses the same method for head movement.
    [HideFromIl2Cpp]
    private void MoveInView(Vector3 step)
    {
        // View rotation relative to the game camera, so that the step can be stored in the game camera's axes.
        Quaternion rel = Quaternion.Inverse(lastGameRot) * ViewRotation(lastGameRot);
        Vector3 p = OffsetPosition + rel * step;
        S.Right.Value = p.x; S.Up.Value = p.y; S.Forward.Value = p.z;
    }

    [HideFromIl2Cpp]
    private void Move(Camera cam, Vector3 pos, Quaternion rot, bool offAxis, Vector3 o, float focus)
    {
        var t = cam.transform;
        saved.Add((cam, t.position, t.rotation, cam.fieldOfView, offAxis));
        t.SetPositionAndRotation(pos, rot);
        if (S.FovDeltaDeg.Value != 0)
            cam.fieldOfView = Mathf.Clamp(cam.fieldOfView + S.FovDeltaDeg.Value, 5f, 140f);
        if (offAxis) cam.projectionMatrix = OffAxisMatrix(cam, o, focus);
    }

    private void RestorePoses()
    {
        foreach (var (cam, pos, rot, fov, proj) in saved)
        {
            if (cam == null) continue;
            cam.transform.SetPositionAndRotation(pos, rot);
            cam.fieldOfView = fov;
            if (proj) cam.ResetProjectionMatrix();
        }
        saved.Clear();
    }

    private static IEnumerable<Camera> StackOf(Camera cam)
    {
        var data = cam.GetComponent<UniversalAdditionalCameraData>();
        if (data == null || data.renderType != CameraRenderType.Base) yield break;
        var stack = data.cameraStack;
        if (stack == null) yield break;
        for (int i = 0; i < stack.Count; i++)
        {
            var c = stack[i];
            if (c != null && c.isActiveAndEnabled) yield return c;
        }
    }

    // ---------------- keys ----------------

    private void HandleKeys(float dt)
    {
        bool ctrl = Keys.Held(Keys.Ctrl);
        float k = Keys.Held(Keys.Shift) ? 4f : Keys.Held(Keys.Alt) ? 0.25f : 1f;
        float move = S.MoveSpeed.Value * k * dt, turn = S.TurnSpeed.Value * k * dt, fov = S.FovSpeed.Value * k * dt;
        bool changed = false;

        void Axis(ConfigEntry<float> entry, int keyPlus, int keyMinus, float step)
        {
            if (Keys.Held(keyPlus)) { entry.Value += step; changed = true; }
            if (Keys.Held(keyMinus)) { entry.Value -= step; changed = true; }
        }

        float AxisValue(int keyPlus, int keyMinus) => (Keys.Held(keyPlus) ? 1f : 0f) - (Keys.Held(keyMinus) ? 1f : 0f);

        if (!ctrl)
        {
            // Movement follows the current view (after turn and tilt), as you see it on screen.
            var step = new Vector3(AxisValue(Keys.Num6, Keys.Num4), AxisValue(Keys.Num8, Keys.Num2), AxisValue(Keys.Num9, Keys.Num7));
            if (step != Vector3.zero) { MoveInView(step * move); changed = true; }

            Axis(S.TurnDeg, Keys.Num3, Keys.Num1, turn);
            Axis(S.TiltDeg, Keys.NumAdd, Keys.NumSub, turn);
            Axis(S.FovDeltaDeg, Keys.NumMul, Keys.NumDiv, fov);
            // Keep the angles in a normal range: turn -180..180, tilt -89..89 (no flip over the top).
            S.TurnDeg.Value = Mathf.DeltaAngle(0f, S.TurnDeg.Value);
            S.TiltDeg.Value = Mathf.Clamp(S.TiltDeg.Value, -89f, 89f);
        }

        if (!ctrl && Keys.Pressed(Keys.Num5))
        {
            S.Enabled.Value = !S.Enabled.Value; S.File.Save();
            Plugin.L.LogInfo("Offset " + (S.Enabled.Value ? "ON" : "OFF"));
        }
        if (!ctrl && Keys.Pressed(Keys.Num0)) { S.ResetOffset(); S.File.Save(); Plugin.L.LogInfo("Offset reset."); }
        if (!ctrl && Keys.Pressed(Keys.NumDot)) DumpCameras();

        if (ctrl && Keys.Pressed(Keys.Num5)) CycleTarget();
        if (ctrl && Keys.Pressed(Keys.Num0)) { S.File.Reload(); Plugin.L.LogInfo("Config file reloaded."); ScanCameras(force: true); }
        if (ctrl && Keys.Pressed(Keys.NumDot)) { S.ShowOverlay.Value = !S.ShowOverlay.Value; S.File.Save(); }

        // Head tracking keys (Ctrl + numpad).
        if (ctrl && Keys.Pressed(Keys.Num1))
        {
            S.HeadEnabled.Value = !S.HeadEnabled.Value; S.File.Save();
            Plugin.L.LogInfo("Head tracking " + (S.HeadEnabled.Value ? "ON" : "OFF"));
        }
        if (ctrl && Keys.Pressed(Keys.Num2) && hasHeadAbs) { headCentre = lastHeadAbs; Plugin.L.LogInfo($"Head centre set here: {lastHeadAbs * 100f} cm"); }
        if (ctrl && Keys.Pressed(Keys.Num3)) { headCentre = null; Plugin.L.LogInfo("Head centre: planned eye position from the app setup."); }
        if (ctrl && Keys.Pressed(Keys.Num8))
        {
            S.OffAxis.Value = !S.OffAxis.Value; S.File.Save();
            Plugin.L.LogInfo("Window effect (off-axis lens) " + (S.OffAxis.Value ? "ON" : "OFF"));
        }
        if (ctrl)
        {
            // Hold to change smoothly: about 2x per second (Shift 4x faster, Alt 4x slower).
            float m = Mathf.Exp(0.7f * k * dt);
            if (Keys.Held(Keys.Num6)) { S.FocusScale.Value *= m; changed = true; }
            if (Keys.Held(Keys.Num4)) { S.FocusScale.Value /= m; changed = true; }
            if (Keys.Held(Keys.Num9)) { S.Strength.Value *= m; changed = true; }
            if (Keys.Held(Keys.Num7)) { S.Strength.Value /= m; changed = true; }
        }

        // Save once when a move key is released, not every frame.
        int[] moveKeys = { Keys.Num1, Keys.Num2, Keys.Num3, Keys.Num4, Keys.Num6, Keys.Num7, Keys.Num8, Keys.Num9,
                           Keys.NumAdd, Keys.NumSub, Keys.NumMul, Keys.NumDiv };
        if (moveKeys.Any(Keys.Released)) S.File.Save();

        if (changed || Time.frameCount % 15 == 0) UpdateStatus();
    }

    // ---------------- camera discovery ----------------

    private static string PathOf(Transform t)
    {
        var parts = new List<string>();
        for (var p = t; p != null; p = p.parent) parts.Add(p.name);
        parts.Reverse();
        return string.Join("/", parts);
    }

    private static List<Camera> ScreenCameras()
    {
        var list = new List<Camera>();
        foreach (var c in Camera.allCameras)
            if (c != null && c.isActiveAndEnabled && c.targetTexture == null) list.Add(c);
        return list;
    }

    private void ScanCameras(bool force = false)
    {
        var cams = ScreenCameras();
        string signature = string.Join("|", cams.Select(c => c.name + "#" + c.GetInstanceID()));
        bool changed = signature != lastSignature;
        lastSignature = signature;

        if (changed)
        {
            Plugin.L.LogInfo($"Cameras on screen changed ({cams.Count}): " + string.Join(", ", cams.Select(c => $"'{c.name}' depth {c.depth}")));
        }
        if (changed || force || target == null || !target.isActiveAndEnabled) PickTarget(cams);
    }

    [HideFromIl2Cpp]
    private void PickTarget(List<Camera> cams)
    {
        Camera pick = null;
        string want = S.TargetCamera.Value?.Trim() ?? "";
        if (want.Length > 0)
            pick = cams.FirstOrDefault(c => c.name.IndexOf(want, StringComparison.OrdinalIgnoreCase) >= 0);
        if (pick == null)
            pick = cams.Where(c => c.GetComponent<CinemachineBrain>() != null).OrderByDescending(c => c.depth).FirstOrDefault();
        if (pick == null) pick = Camera.main;

        if (pick != target)
        {
            target = pick;
            targetPath = pick != null ? PathOf(pick.transform) : "";
            Plugin.L.LogInfo(pick != null ? $"Target camera: {targetPath}" : "Target camera: none");
        }
        UpdateStatus();
    }

    private void CycleTarget()
    {
        var cams = ScreenCameras();
        if (cams.Count == 0) { Plugin.L.LogInfo("No cameras on screen."); return; }
        cycleIndex = (cycleIndex + 1) % cams.Count;
        S.TargetCamera.Value = cams[cycleIndex].name;
        S.File.Save();
        PickTarget(cams);
    }

    private void DumpCameras()
    {
        var sb = new StringBuilder();
        sb.AppendLine("===== FM26 HeadCam: camera list =====");
        foreach (var c in Camera.allCameras)
        {
            if (c == null) continue;
            var t = c.transform;
            sb.AppendLine($"Camera '{c.name}'  path={PathOf(t)}");
            sb.AppendLine($"  enabled={c.isActiveAndEnabled} depth={c.depth} fov={c.fieldOfView:F1} near={c.nearClipPlane} far={c.farClipPlane} " +
                          $"ortho={c.orthographic} targetTexture={(c.targetTexture != null ? c.targetTexture.name : "screen")} cullingMask=0x{c.cullingMask:X8}");
            sb.AppendLine($"  position={t.position} rotation={t.eulerAngles}");
            var data = c.GetComponent<UniversalAdditionalCameraData>();
            if (data != null)
            {
                sb.Append($"  URP renderType={data.renderType}");
                var stack = data.cameraStack;
                if (stack != null && stack.Count > 0)
                {
                    var names = new List<string>();
                    for (int i = 0; i < stack.Count; i++) if (stack[i] != null) names.Add(stack[i].name);
                    sb.Append(" stack=[" + string.Join(", ", names) + "]");
                }
                sb.AppendLine();
            }
            var brain = c.GetComponent<CinemachineBrain>();
            if (brain != null)
            {
                string active = "none";
                try { var vc = brain.ActiveVirtualCamera; if (vc != null) active = vc.Name; } catch { }
                sb.AppendLine($"  CinemachineBrain: active virtual camera = {active}");
            }
            var comps = c.gameObject.GetComponents(Il2CppType.Of<Component>());
            sb.AppendLine("  components: " + string.Join(", ", comps.Select(x => x == null ? "null" : x.GetIl2CppType().FullName)));
        }

        try
        {
            var vcams = UnityEngine.Object.FindObjectsByType(Il2CppType.Of<CinemachineCamera>(), FindObjectsSortMode.None);
            sb.AppendLine($"CinemachineCamera objects: {vcams.Length}");
            foreach (var o in vcams)
            {
                var vc = o.Cast<CinemachineCamera>();
                sb.AppendLine($"  '{vc.name}' active={vc.isActiveAndEnabled} path={PathOf(vc.transform)}");
            }
        }
        catch (Exception e) { sb.AppendLine("CinemachineCamera list failed: " + e.Message); }

        sb.AppendLine($"Target camera: {(target != null ? targetPath : "none")}");
        sb.AppendLine("=====================================");
        Plugin.L.LogInfo(sb.ToString());
    }

    // ---------------- overlay ----------------

    private void UpdateStatus()
    {
        var h = headOffset * 100f;
        status = $"HeadCam {(S.Enabled.Value ? "ON" : "OFF")} | camera: {(target != null ? target.name : "none")}\n" +
                 $"right {S.Right.Value:F2}  up {S.Up.Value:F2}  forward {S.Forward.Value:F2}  " +
                 $"turn {S.TurnDeg.Value:F1}°  tilt {S.TiltDeg.Value:F1}°  fov {S.FovDeltaDeg.Value:+0.0;-0.0;0}°\n" +
                 $"Head: {headState}, {headRate:F0}/s | offset x {h.x:F0} y {h.y:F0} z {h.z:F0} cm" +
                 $"{(headCentre.HasValue ? " (own centre)" : "")}\n" +
                 $"focus {lastFocus:F0} (x{S.FocusScale.Value:F2})  strength x{S.Strength.Value:F2}  " +
                 $"window effect {(S.OffAxis.Value ? "ON" : "OFF")}";
    }

    private void OnGUI()
    {
        if (!S.ShowOverlay.Value) return;
        GUI.Box(new Rect(8, 8, 640, 78), "");
        GUI.Label(new Rect(14, 11, 630, 76), status);
    }
}
