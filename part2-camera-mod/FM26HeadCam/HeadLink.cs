using System;
using System.Diagnostics;
using System.Net;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace FM26HeadCam;

// Receives head positions from the head-tracking web app (part 1) over a WebSocket on localhost.
// The receive loop runs on a background thread. It never calls Unity. The game thread reads Latest.
internal sealed class HeadLink
{
    // One head measurement, in metres, in screen space:
    // origin = centre of the visible picture, x = right, y = up, z = distance from the screen to the eyes.
    public readonly struct Pose
    {
        public readonly bool Ok;                 // false = no face in the camera picture
        public readonly double X, Y, Z;          // head position
        public readonly double Ex, Ey, Ez;       // planned eye position from the app setup (no-offset position)
        public readonly double ScreenW, ScreenH; // visible picture size
        public readonly long Stamp;              // Stopwatch timestamp when received

        public Pose(bool ok, double x, double y, double z, double ex, double ey, double ez, double sw, double sh, long stamp)
        { Ok = ok; X = x; Y = y; Z = z; Ex = ex; Ey = ey; Ez = ez; ScreenW = sw; ScreenH = sh; Stamp = stamp; }

        public double AgeSeconds => Stamp == 0 ? double.MaxValue : (Stopwatch.GetTimestamp() - Stamp) / (double)Stopwatch.Frequency;
    }

    private readonly object gate = new();
    private Pose latest;
    private int received;
    private volatile int clients;
    private HttpListener listener;

    public int Port { get; private set; }
    public bool Listening => listener != null && listener.IsListening;
    public bool Connected => clients > 0;
    public string Error { get; private set; } = "";

    public Pose Latest { get { lock (gate) return latest; } }

    // Number of messages received since the last call.
    public int TakeReceivedCount() => Interlocked.Exchange(ref received, 0);

    public void Start(int port)
    {
        Port = port;
        try
        {
            listener = new HttpListener();
            listener.Prefixes.Add($"http://localhost:{port}/");
            listener.Start();
            Task.Run(AcceptLoop);
            Plugin.L.LogInfo($"Head link: listening on ws://localhost:{port}/headcam");
        }
        catch (Exception e)
        {
            Error = e.Message;
            listener = null;
            Plugin.L.LogError($"Head link: cannot listen on port {port}: {e.Message}");
        }
    }

    private async Task AcceptLoop()
    {
        while (listener != null && listener.IsListening)
        {
            HttpListenerContext ctx;
            try { ctx = await listener.GetContextAsync(); }
            catch { break; }
            if (ctx.Request.IsWebSocketRequest) _ = Task.Run(() => HandleClient(ctx));
            else
            {
                // A normal HTTP request: answer with a short status (useful to test the link in a browser).
                var bytes = Encoding.UTF8.GetBytes("FM26 HeadCam head link. Connect with a WebSocket to /headcam.");
                ctx.Response.ContentType = "text/plain";
                ctx.Response.OutputStream.Write(bytes, 0, bytes.Length);
                ctx.Response.Close();
            }
        }
    }

    private async Task HandleClient(HttpListenerContext ctx)
    {
        WebSocket ws = null;
        Interlocked.Increment(ref clients);
        try
        {
            ws = (await ctx.AcceptWebSocketAsync(null)).WebSocket;
            Plugin.L.LogInfo("Head link: tracker app connected.");
            var buffer = new byte[4096];
            while (ws.State == WebSocketState.Open)
            {
                int count = 0;
                WebSocketReceiveResult r;
                do
                {
                    r = await ws.ReceiveAsync(new ArraySegment<byte>(buffer, count, buffer.Length - count), CancellationToken.None);
                    if (r.MessageType == WebSocketMessageType.Close) break;
                    count += r.Count;
                } while (!r.EndOfMessage && count < buffer.Length);
                if (r.MessageType == WebSocketMessageType.Close) break;
                Parse(buffer, count);
            }
        }
        catch (Exception e)
        {
            Plugin.L.LogWarning("Head link: connection ended: " + e.Message);
        }
        finally
        {
            Interlocked.Decrement(ref clients);
            try { ws?.Dispose(); } catch { }
            Plugin.L.LogInfo("Head link: tracker app disconnected.");
        }
    }

    private void Parse(byte[] buffer, int count)
    {
        try
        {
            using var doc = JsonDocument.Parse(new ReadOnlyMemory<byte>(buffer, 0, count));
            var o = doc.RootElement;
            double D(string k) => o.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDouble() : 0;
            bool ok = o.TryGetProperty("ok", out var okv) && okv.ValueKind == JsonValueKind.True;
            var pose = new Pose(ok, D("x"), D("y"), D("z"), D("ex"), D("ey"), D("ez"), D("sw"), D("sh"), Stopwatch.GetTimestamp());
            lock (gate) latest = pose;
            Interlocked.Increment(ref received);
        }
        catch { /* ignore a bad message */ }
    }
}
