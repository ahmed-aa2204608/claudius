// How Claudius looks on the screen beside the bar. One light does everything: it lives in the wreath, flies out as a pointer to
// press things, shrinks to a dot to write and draw, and comes home again. Clicks go through all of it, except the small X that
// clears the drawings. The counterpart of mac/Look.swift. Places are real pixels from the top left of the main display, as the
// core gives them; sizes are drawn for the display they are on.
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text.Json.Nodes;
using System.Windows.Forms;

namespace Claudius;

static class Tone {
  public const string Ink = "#0d1512", Paper = "#f4f7f5"; public static readonly string[] Leaf = { "#ffb48a", "#f0733a", "#b23f14" }, Gold = { "#fff6de", "#ffc857", "#e08a1e" };
  public static (float r, float g, float b) Parts(string hex) { int v; try { v = Convert.ToInt32((hex ?? "").TrimStart('#'), 16); } catch { v = 0x12a273; } return ((v >> 16 & 255) / 255f, (v >> 8 & 255) / 255f, (v & 255) / 255f); }
  public static Color C(string hex, float a = 1) { var p = Parts(hex); return Color.FromArgb((int)Math.Round(Math.Clamp(a, 0, 1) * 255), (int)(p.r * 255), (int)(p.g * 255), (int)(p.b * 255)); }
  public static Color Mix(string a, string b, float k) { var p = Parts(a); var q = Parts(b); var t = Math.Clamp(k, 0, 1); return Color.FromArgb(255, (int)((p.r + (q.r - p.r) * t) * 255), (int)((p.g + (q.g - p.g) * t) * 255), (int)((p.b + (q.b - p.b) * t) * 255)); }
  public static bool Light(string hex) { var p = Parts(hex); return 0.2126 * p.r + 0.7152 * p.g + 0.0722 * p.b > 0.72; }
}

static class Calm {
  [DllImport("user32.dll")] static extern bool SystemParametersInfo(uint a, uint b, out bool v, uint c);
  // Windows' "Animation effects" off: nothing flies, it is simply there.
  public static bool Now => Environment.GetEnvironmentVariable("CLAUDIUS_CALM") != null || SystemParametersInfo(0x1042 /* SPI_GETCLIENTAREAANIMATION */, 0, out var on, 0) && !on;
  [DllImport("shcore.dll")] static extern int GetDpiForMonitor(IntPtr m, int kind, out uint x, out uint y);
  [DllImport("user32.dll")] static extern IntPtr MonitorFromPoint(Point p, uint flags);
  public static float Scale(Point p) => GetDpiForMonitor(MonitorFromPoint(p, 2), 0, out var x, out _) == 0 ? x / 96f : 1;
  public static float Scale(Screen s) => Scale(new Point(s.Bounds.Left + s.Bounds.Width / 2, s.Bounds.Top + s.Bounds.Height / 2));
}

// A spring, set the way Apple sets them: how long it feels, and how much it bounces.
struct Spring {
  public float At, To, V; float k, c;
  public Spring(float at, float time, float bounce = 0) { At = at; To = at; V = 0; k = 0; c = 0; Set(time, bounce); }
  public void Set(float time, float bounce = 0) { k = MathF.Pow(2 * MathF.PI / time, 2); c = 4 * MathF.PI * (1 - bounce) / time; }
  public void Step(float dt) { var n = Math.Max(1, (int)MathF.Ceiling(dt / 0.004f)); var h = dt / n; for (int i = 0; i < n; i++) { V += (k * (To - At) - c * V) * h; At += V * h; } if (MathF.Abs(To - At) < 1e-3f && MathF.Abs(V) < 1e-2f) { At = To; V = 0; } }
  public void Jump(float x) { At = x; To = x; V = 0; }
  public bool Still => At == To && V == 0;
}

// Runs what is moving, about once for every picture of the display, and stops when nothing moves.
static class Ticker {
  static readonly Dictionary<string, Func<float, bool>> jobs = new(); static System.Windows.Forms.Timer t; static long last;
  [DllImport("winmm.dll")] static extern uint timeBeginPeriod(uint ms); [DllImport("winmm.dll")] static extern uint timeEndPeriod(uint ms);
  public static void Run(string name, Func<float, bool> job) {
    jobs[name] = job; if (t != null) return; last = Environment.TickCount64; timeBeginPeriod(1);
    t = new System.Windows.Forms.Timer { Interval = 8 }; t.Tick += (_, _) => Tick(); t.Start();
  }
  static void Tick() {
    var now = Environment.TickCount64; var dt = Math.Min(0.25f, (now - last) / 1000f); last = now; if (dt <= 0) return;
    foreach (var (n, job) in jobs.ToList()) if (!job(dt)) jobs.Remove(n);
    if (jobs.Count == 0) { t.Stop(); t.Dispose(); t = null; timeEndPeriod(1); }
  }
}

// A window that is only looked at: drawn with its own transparency, above everything, never active, and clicks go through.
class Sheet : Form {
  readonly bool clicks;
  public Sheet(bool clicks = false) { this.clicks = clicks; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; Text = "Claudius"; }
  protected override bool ShowWithoutActivation => true;
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= 0x80000 /* layered */ | 0x80 /* tool */ | 0x8 /* topmost */ | 0x08000000 /* no activate */ | (clicks ? 0 : 0x20 /* transparent */); return p; } }
  protected override void WndProc(ref Message m) { if (m.Msg == 0x0021) { m.Result = (IntPtr)3; return; } base.WndProc(ref m); }        // a click does not activate it
  public bool Seen { get; private set; }
  // For tests: the last picture of each sheet, to look at our drawings alone.
  public static readonly bool Keep = Environment.GetEnvironmentVariable("CLAUDIUS_LOOKDEMO") is { Length: > 0 }; public Bitmap Last; public Point LastAt { get; private set; }
  public void Put(Bitmap b, int x, int y) {
    if (Keep) { Last?.Dispose(); Last = (Bitmap)b.Clone(); LastAt = new Point(x, y); }
    var screen = GetDC(IntPtr.Zero); var mem = CreateCompatibleDC(screen); var hb = b.GetHbitmap(Color.FromArgb(0)); var old = SelectObject(mem, hb);
    try { var size = new SIZE { cx = b.Width, cy = b.Height }; var at = new POINT { x = x, y = y }; var src = new POINT(); var blend = new BLEND { op = 0, flags = 0, alpha = 255, format = 1 }; UpdateLayeredWindow(Handle, screen, ref at, ref size, mem, ref src, 0, ref blend, 2); }
    finally { SelectObject(mem, old); DeleteObject(hb); DeleteDC(mem); ReleaseDC(IntPtr.Zero, screen); }
  }
  public void Front() { if (!Seen) { Seen = true; ShowWindow(Handle, 4); } SetWindowPos(Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x13); }
  public void Away() { if (Seen) { Seen = false; ShowWindow(Handle, 0); } }
  struct SIZE { public int cx, cy; } struct POINT { public int x, y; } [StructLayout(LayoutKind.Sequential, Pack = 1)] struct BLEND { public byte op, flags, alpha, format; }
  [DllImport("user32.dll")] static extern bool UpdateLayeredWindow(IntPtr h, IntPtr dst, ref POINT at, ref SIZE size, IntPtr src, ref POINT from, int key, ref BLEND b, int flags);
  [DllImport("user32.dll")] static extern IntPtr GetDC(IntPtr h); [DllImport("user32.dll")] static extern int ReleaseDC(IntPtr h, IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr CreateCompatibleDC(IntPtr dc); [DllImport("gdi32.dll")] static extern bool DeleteDC(IntPtr dc);
  [DllImport("gdi32.dll")] static extern IntPtr SelectObject(IntPtr dc, IntPtr o); [DllImport("gdi32.dll")] static extern bool DeleteObject(IntPtr o);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd); [DllImport("user32.dll")] static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int hh, uint f);
  public static Graphics Pen(Bitmap b) { var g = Graphics.FromImage(b); g.SmoothingMode = SmoothingMode.AntiAlias; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.CompositingQuality = CompositingQuality.HighQuality; g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit; g.Clear(Color.Transparent); return g; }
}

// ------------------------------------------------------------------ the light
sealed class Light {
  public static Light Now; const float SIDE = 170, MIDDLE = 17.5f, REST = -0.6f; const int COUNT = 144;
  // The outline of the pointer as distances from its middle, so that pointer and dot can melt into each other.
  static readonly float[] blade = Blade();
  static float[] Blade() {
    using var p = new GraphicsPath(); var at = new PointF(0, 0);
    foreach (var c in new[] { new[] { 2, 3.4f, 8.4f, 14.6f, 9.3f, 21.4f }, new[] { 9.9f, 26.2f, 8.3f, 30, 5.3f, 29.9f }, new[] { 3.2f, 29.8f, 1.9f, 27.2f, 0, 27.2f }, new[] { -1.9f, 27.2f, -3.2f, 29.8f, -5.3f, 29.9f }, new[] { -8.3f, 30, -9.9f, 26.2f, -9.3f, 21.4f }, new[] { -8.4f, 14.6f, -2, 3.4f, 0, 0 } }) { var to = new PointF(c[4], c[5]); p.AddBezier(at, new PointF(c[0], c[1]), new PointF(c[2], c[3]), to); at = to; }
    p.CloseFigure(); p.Flatten(null, 0.02f);
    return Enumerable.Range(0, COUNT).Select(i => { var a = i / (float)COUNT * 2 * MathF.PI; float lo = 0, hi = 22; for (int n = 0; n < 16; n++) { var m = (lo + hi) / 2; if (p.IsVisible(MathF.Cos(a) * m, MIDDLE + MathF.Sin(a) * m)) lo = m; else hi = m; } return lo; }).ToArray();
  }
  enum Job { None, Work, Draw }
  readonly Sheet panel = new(); PointF at, v; int presses; Job job = Job.None; bool out_;
  Spring form = new(0, 0.26f, 0.28f), size = new(0, 0.28f, 0.2f), tilt = new(REST, 0.32f, 0.3f), dip = new(1, 0.22f, 0.35f), tone = new(0, 0.2f); string ink = Tone.Leaf[1];
  sealed class Trip { public PointF from, to, mid; public float t, time; public Action done; }
  Trip trip; System.Windows.Forms.Timer leaving; long worked;
  public Func<PointF?> Nest = () => null; public Action<bool> Changed = _ => { };
  public Light() { _ = panel.Handle; }

  // Working with its hands: flies there in exactly this time, and presses when it arrives.
  public void Go(double x, double y, double ms, string press, bool hidden) {
    leaving?.Stop(); job = Job.Work; worked = Environment.TickCount64; var to = new PointF((float)x, (float)y);
    if (hidden) { trip = null; at = to; v = default; if (!out_) { out_ = true; Changed(true); } panel.Away(); return; }
    if (!out_ || !panel.Seen) Appear(ms < 10 ? to : out_ ? at : Nest() ?? new PointF((float)x + 160, (float)y - 160));
    form.To = 1; tone.To = 0; Fly(to, ms / 1000, () => { if (press != null) Press(press); });
  }
  // The work is over. It stays a moment, so that the last press can be seen.
  public void Leave() { leaving?.Stop(); leaving = new System.Windows.Forms.Timer { Interval = 900 }; leaving.Tick += (_, _) => { leaving.Stop(); Home(); }; leaving.Start(); }
  // Drawing. Work goes first: while it presses things, lines appear without it.
  bool Free => job != Job.Work || Environment.TickCount64 - worked > 1000;
  public void Hold(PointF p, string colour, double time) {
    if (!Free) return;
    if (job != Job.Draw) { leaving?.Stop(); job = Job.Draw; if (!out_ || !panel.Seen) Appear(out_ ? at : Nest() ?? p); form.To = 0; }
    ink = colour; tone.To = 1; if (time > 0) Fly(p, time, () => { }); else if (trip != null) trip.to = p; else { v = default; at = p; Draw(); Move(); }
  }
  public void Release() { if (job == Job.Draw) Home(); }
  public void Home() {
    leaving?.Stop(); job = Job.None; if (!out_) return;
    if (!panel.Seen || Calm.Now) { Settle(); return; }
    if (Nest() is not PointF n) { Settle(); return; }        // the bar is hidden
    ink = Tone.Leaf[1]; form.To = 0; tone.To = 1; Fly(n, 0.26, Settle);
  }
  void Settle() { trip = null; panel.Away(); if (out_) { out_ = false; Changed(false); } }
  void Appear(PointF p) {
    at = p; v = default; form.Jump(0); size.Jump(0.5f); size.To = 1; tone.Jump(0); tilt.Jump(REST); dip.Jump(1); Draw(); panel.Front();
    if (!out_) { out_ = true; Changed(true); }
  }
  // In a slight arc. A new flight starts from where it is.
  void Fly(PointF to, double time, Action done) {
    float dx = to.X - at.X, dy = to.Y - at.Y, d = MathF.Sqrt(dx * dx + dy * dy); if (d < 1 || time <= 0.01 || Calm.Now) { trip = null; at = to; Draw(); Move(); done(); return; }
    var bow = MathF.Min(70, d * 0.13f);
    trip = new Trip { from = at, to = to, mid = new PointF((at.X + to.X) / 2 - dy / d * bow, (at.Y + to.Y) / 2 + dx / d * bow), time = (float)time, done = done }; Move();
  }
  void Press(string kind) { presses++; if (kind == "hover") return; dip.At = 0.74f; dip.V = 0; dip.To = 1; Seal.Leave(at, kind); Move(); }
  void Move() => Ticker.Run("light", Step);
  bool Step(float dt) {
    var was = at; Action arrived = null;
    if (trip is Trip t) {
      t.t += dt; float k = MathF.Min(1, t.t / t.time), s = 1 - MathF.Pow(1 - k, 1.55f), e = s * s * s * (10 + s * (6 * s - 15)), i = 1 - e;        // sets off at once, lands softly
      at = new PointF(i * i * t.from.X + 2 * i * e * t.mid.X + e * e * t.to.X, i * i * t.from.Y + 2 * i * e * t.mid.Y + e * e * t.to.Y); if (k >= 1) { trip = null; arrived = t.done; }
      var f = 1 - MathF.Pow(0.0001f, dt * 6); v.X += ((at.X - was.X) / dt - v.X) * f; v.Y += ((at.Y - was.Y) / dt - v.Y) * f;
    } else { var f = MathF.Pow(0.0001f, dt * 6); v.X *= f; v.Y *= f; if (MathF.Sqrt(v.X * v.X + v.Y * v.Y) < 8) v = default; }
    tilt.To = REST + Math.Clamp(v.X / 5200, -0.42f, 0.42f); form.Step(dt); size.Step(dt); tilt.Step(dt); dip.Step(dt); tone.Step(dt);
    if (panel.Seen) Draw(); arrived?.Invoke();
    return out_ && (trip != null || v != default || !(form.Still && size.Still && tilt.Still && dip.Still && tone.Still));
  }
  void Draw() {
    var sc = Calm.Scale(Point.Round(at)); int px = (int)MathF.Ceiling(SIDE * sc);
    using var b = new Bitmap(px, px, PixelFormat.Format32bppPArgb); using (var g = Sheet.Pen(b)) { g.ScaleTransform(sc, sc); Paint(g); }
    panel.Put(b, (int)MathF.Round(at.X - px / 2f), (int)MathF.Round(at.Y - px / 2f));
  }
  void Paint(Graphics g) {
    float m = Math.Clamp(form.At, -0.1f, 1.15f), k = Math.Clamp(m, 0, 1), speed = MathF.Sqrt(v.X * v.X + v.Y * v.Y), lng = Calm.Now ? 1 : 1 + MathF.Min(0.85f, speed / 3400), z = size.At * (1 + (dip.At - 1) * k);
    g.TranslateTransform(SIDE / 2, SIDE / 2);        // from the tip, downwards
    if (speed > 60) { var head = MathF.Atan2(v.Y, v.X) * 180 / MathF.PI; g.RotateTransform(head); g.ScaleTransform(lng, 1 / MathF.Sqrt(lng)); g.RotateTransform(-head); }
    g.RotateTransform(tilt.At * k * 180 / MathF.PI); g.ScaleTransform(z, z);
    float cy = MIDDLE * Math.Clamp(m, 0, 1.1f);
    var pts = Enumerable.Range(0, COUNT).Select(i => { var a = i / (float)COUNT * 2 * MathF.PI; var r = 6.4f + (blade[i] - 6.4f) * m; return new PointF(MathF.Cos(a) * r, cy + MathF.Sin(a) * r); }).ToArray();
    using var p = new GraphicsPath(); p.AddPolygon(pts);
    // A soft shadow below it.
    for (int i = 3; i >= 1; i--) { using var sh = new Pen(Color.FromArgb(18, 0, 0, 0), 2.4f + 1.8f * k + i * 2.2f) { LineJoin = LineJoin.Round }; var st = g.Save(); g.TranslateTransform(0, 3 / Math.Max(0.3f, z)); g.DrawPath(sh, p); g.FillPath(new SolidBrush(Color.FromArgb(40, 0, 0, 0)), p); g.Restore(st); }
    using (var w = new Pen(Color.White, 2.4f + 1.8f * k) { LineJoin = LineJoin.Round }) g.DrawPath(w, p);
    var dot = tone.At > 0.01f ? Tone.Mix(Tone.Leaf[1], ink, tone.At) : Tone.C(Tone.Leaf[1]);
    g.SetClip(p); using (var br = new SolidBrush(dot)) g.FillRectangle(br, -40, -20, 80, 90); if (m <= 0.05f) return;
    int a8 = (int)(k * 255);
    using (var br = new SolidBrush(Color.FromArgb(a8, Tone.C(Tone.Leaf[1])))) g.FillRectangle(br, -40, -20, 80, 90);
    using (var br = new SolidBrush(Color.FromArgb(a8, Tone.C(Tone.Leaf[2])))) g.FillRectangle(br, 0, -4, 24, 50);
    g.SetClip(new RectangleF(-20, -4, 20, 50), CombineMode.Intersect);
    using var lg = new LinearGradientBrush(new PointF(-6, 30), new PointF(0, 2), Color.Transparent, Color.Transparent) { WrapMode = WrapMode.TileFlipXY };
    lg.InterpolationColors = new ColorBlend { Colors = new[] { Tone.C(Tone.Leaf[0], 0.75f * k), Tone.C(Tone.Leaf[0], 0), Tone.C(Tone.Leaf[0], 0) }, Positions = new[] { 0f, 0.55f, 1f } };
    g.FillRectangle(lg, -20, -4, 20, 50);
  }
}

// A press leaves a ring for a moment, which grows and gets thinner. It stays where it was pressed.
sealed class Seal {
  static readonly List<Seal> all = new(); readonly Sheet panel = new(); float t; string colour = Tone.Leaf[1]; PointF at;
  Seal() { _ = panel.Handle; }
  public static void Leave(PointF at, string kind) {
    if (all.Count < 4) all.Insert(0, new Seal()); else { var l = all[^1]; all.RemoveAt(all.Count - 1); all.Insert(0, l); }
    var s = all[0]; s.t = 0; s.at = at; s.colour = kind == "type" ? Tone.Gold[1] : Tone.Leaf[1]; s.Draw(); s.panel.Front();
    Ticker.Run("seals", dt => { foreach (var x in all.Where(x => x.panel.Seen)) { x.t += dt; if (x.t >= 0.42f) x.panel.Away(); else x.Draw(); } return all.Any(x => x.panel.Seen); });
  }
  void Draw() {
    var sc = Calm.Scale(Point.Round(at)); int px = (int)MathF.Ceiling(80 * sc); using var b = new Bitmap(px, px, PixelFormat.Format32bppPArgb);
    using (var g = Sheet.Pen(b)) {
      g.ScaleTransform(sc, sc); float k = Math.Clamp(t / 0.42f, 0, 1), e = 1 - MathF.Pow(1 - k, 3), r = 7 + 18 * e, a = 1 - k * k, wide = 4.5f - 3 * e;
      using (var p = new Pen(Color.FromArgb((int)(a * 0.9f * 255), 255, 255, 255), wide + 2)) g.DrawEllipse(p, 40 - r, 40 - r, 2 * r, 2 * r);
      using (var p = new Pen(Tone.C(colour, a), wide)) g.DrawEllipse(p, 40 - r, 40 - r, 2 * r, 2 * r);
    }
    panel.Put(b, (int)MathF.Round(at.X - px / 2f), (int)MathF.Round(at.Y - px / 2f));
  }
}

// -------------------------------------------------------------------- the ink
// Lines as if drawn by hand: they swell in the middle, thin at the ends, and are never quite straight.
static class Hand {
  public static float Hum(float s, float t) => MathF.Sin(t * 2.1f + s) * 0.6f + MathF.Sin(t * 4.7f + s * 2.3f) * 0.4f;
  public static PointF[] Loop(RectangleF r, float seed, bool square = false) {        // a little past where it began
    float a = r.Width / 2 + (square ? 9 : 12), b = r.Height / 2 + (square ? 7 : 9), q = square ? 0.28f : Math.Clamp(0.84f - r.Width / Math.Max(1, r.Height) * 0.035f, 0.55f, 0.84f), turn = square ? 1.04f : 1.09f, mx = r.X + r.Width / 2, my = r.Y + r.Height / 2;
    return Enumerable.Range(0, 111).Select(i => { float k = i / 110f, t = -2.05f + k * 2 * MathF.PI * turn, c = MathF.Cos(t), s = MathF.Sin(t), grow = square ? 1 + 0.012f * Hum(seed, t) + 0.015f * k : 0.985f + 0.07f * k + 0.022f * Hum(seed, t);
      return new PointF(mx + MathF.Sign(c) * MathF.Pow(MathF.Abs(c), q) * a * grow, my + (s < 0 ? -1 : 1) * MathF.Pow(MathF.Abs(s), q) * b * grow - 1.5f + k * 3); }).ToArray();
  }
  public static (PointF[] points, PointF control) Line(PointF from, PointF to, float seed, float bend = 0) {
    float dx = to.X - from.X, dy = to.Y - from.Y, d = Math.Max(1, MathF.Sqrt(dx * dx + dy * dy)), bow = d * bend * (dx * dy > 0 ? -1 : 1), shake = MathF.Min(0.8f, d / 260); var c = new PointF((from.X + to.X) / 2 - dy / d * bow, (from.Y + to.Y) / 2 + dx / d * bow);
    return (Enumerable.Range(0, 41).Select(i => { float k = i / 40f, j = 1 - k; return new PointF(j * j * from.X + 2 * j * k * c.X + k * k * to.X + Hum(seed, k * 6) * shake, j * j * from.Y + 2 * j * k * c.Y + k * k * to.Y + Hum(seed + 2, k * 6) * shake); }).ToArray(), c);
  }
  public static PointF[][] Arrow(PointF from, PointF to, float seed) {
    var l = Line(from, to, seed, 0.16f); float t = MathF.Atan2(to.Y - l.control.Y, to.X - l.control.X), h = MathF.Min(13, 6 + MathF.Sqrt(MathF.Pow(to.X - from.X, 2) + MathF.Pow(to.Y - from.Y, 2)) * 0.06f);
    return new[] { l.points, new[] { new PointF(to.X + MathF.Cos(t + 2.55f) * h, to.Y + MathF.Sin(t + 2.55f) * h), to, new PointF(to.X + MathF.Cos(t - 2.55f) * h, to.Y + MathF.Sin(t - 2.55f) * h) } };
  }
  public static PointF[] Under(RectangleF r, float seed) => Enumerable.Range(0, 41).Select(i => { var k = i / 40f; return new PointF(r.X - 2 + (r.Width + 5) * k, r.Bottom + 4 - MathF.Sin(k * MathF.PI) * 1.6f + Hum(seed, k * 5) * 0.9f); }).ToArray();
}

// Draws circles, arrows and notes over everything, on every display. Clicks go straight through to what is underneath,
// except on the small X that clears it. One sheet for each display; inside one, sizes are counted in its own points.
sealed class Board {
  public static Board Now; public string Back = Tone.Ink, Ink = Tone.Paper; public Action Wipe = () => { }; public Light Light;
  record Mark(string shape, string text, string colour, bool hidden, RectangleF at, PointF? to);
  List<Mark> marks = new(); readonly List<(Sheet sheet, Screen screen, float k, List<Action<Graphics>> paint)> sheets = new(); readonly Sheet cross = new(clicks: true);
  sealed class Part { public float from, time; public PointF start; public Func<float, PointF> run; public bool begun; }
  List<Part> parts = new(); List<Action> finish = new(); float clock; PointF crossAt;
  public Board() { cross.MouseClick += (_, _) => Wipe(); cross.Cursor = Cursors.Hand; _ = cross.Handle; }

  // One line. done is how much of its length is drawn.
  sealed class Stroke {
    readonly PointF[] p; readonly float[] at; readonly string colour; public float Long => at[^1]; public float Done;
    public Stroke(PointF[] points, string colour) { p = points; this.colour = colour; at = new float[p.Length]; for (int i = 1; i < p.Length; i++) at[i] = at[i - 1] + MathF.Sqrt(MathF.Pow(p[i].X - p[i - 1].X, 2) + MathF.Pow(p[i].Y - p[i - 1].Y, 2)); }
    public PointF PenAt(float done) { var i = Math.Max(1, Array.FindIndex(at, x => x >= done) is var f && f >= 0 ? f : p.Length - 1); var k = Math.Clamp((done - at[i - 1]) / Math.Max(0.001f, at[i] - at[i - 1]), 0, 1); return new PointF(p[i - 1].X + (p[i].X - p[i - 1].X) * k, p[i - 1].Y + (p[i].Y - p[i - 1].Y) * k); }
    public void Paint(Graphics g) {
      if (Done <= 0.5f) return; var l = new List<PointF>(); var r = new List<PointF>();
      for (int i = 0; i < p.Length; i++) {
        bool last = at[i] >= Done; var b = last ? PenAt(Done) : p[i]; PointF a = p[Math.Max(0, i - 1)], c = p[Math.Min(p.Length - 1, i + 1)]; float t = MathF.Atan2(c.Y - a.Y, c.X - a.X), here = Math.Min(at[i], Done);
        var w = 1.55f * (0.42f + 0.58f * MathF.Pow(MathF.Sin(MathF.PI * Math.Clamp(0.08f + here / Long * 0.84f, 0, 1)), 0.6f)) * (1 + 0.1f * Hand.Hum(3, here * 0.03f));
        l.Add(new PointF(b.X + MathF.Sin(t) * w, b.Y - MathF.Cos(t) * w)); r.Add(new PointF(b.X - MathF.Sin(t) * w, b.Y + MathF.Cos(t) * w)); if (last) break;
      }
      r.Reverse(); var poly = l.Concat(r).ToArray(); if (poly.Length < 3) return; using var path = new GraphicsPath(); path.AddPolygon(poly);
      // A light edge, or a dark one for light colours, keeps it readable on any background.
      var e = Tone.Light(colour) ? Tone.C(Tone.Ink, 0.7f) : Color.FromArgb(235, 255, 255, 255);
      var st = g.Save(); g.TranslateTransform(0, 1); using (var sp = new Pen(Color.FromArgb(40, 0, 0, 0), 5.5f) { LineJoin = LineJoin.Round }) g.DrawPath(sp, path); g.Restore(st);
      using (var ep = new Pen(e, 3.6f) { LineJoin = LineJoin.Round, StartCap = LineCap.Round, EndCap = LineCap.Round }) { g.DrawPath(ep, path); using var eb = new SolidBrush(e); g.FillPath(eb, path); }
      using (var lp = new Pen(Tone.C(colour), 0.9f) { LineJoin = LineJoin.Round }) { g.DrawPath(lp, path); using var lb = new SolidBrush(Tone.C(colour)); g.FillPath(lb, path); }
    }
  }
  // A few words on a small tag. done counts the words that can be read.
  sealed class Tag {
    static readonly Font font = new("Segoe UI Semibold", 16, GraphicsUnit.Pixel);
    readonly List<(string w, RectangleF r)> words = new(); public SizeF Fit; public RectangleF Place; public float Done, Opacity = 1; readonly string back, ink; public bool Rtl;
    public int Count => words.Count;
    public Tag(string text, string back, string ink) {
      this.back = back; this.ink = ink; Rtl = text.FirstOrDefault(char.IsLetter) is char c && c >= 0x590 && c <= 0x8ff;
      using var b = new Bitmap(1, 1); using var g = Graphics.FromImage(b); g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit; var f = StringFormat.GenericTypographic; f.FormatFlags |= StringFormatFlags.MeasureTrailingSpaces;
      float space = g.MeasureString(" ", font, 1000, f).Width, line = 21, x = 0, y = 0, widest = 0; var row = new List<int>();
      void End() { if (Rtl) { var shift = 280 - x + space; foreach (var i in row) { var r = words[i].r; words[i] = (words[i].w, new RectangleF(280 - r.Right, r.Y, r.Width, r.Height)); } } row.Clear(); }
      foreach (var w in text.Split(' ', StringSplitOptions.RemoveEmptyEntries)) {
        var size = g.MeasureString(w, font, 1000, f); if (x > 0 && x + size.Width > 280) { End(); x = 0; y += line; }
        words.Add((w, new RectangleF(x, y, size.Width, line))); row.Add(words.Count - 1); x += size.Width + space; widest = Math.Max(widest, x - space);
      }
      End(); if (Rtl) for (int i = 0; i < words.Count; i++) { var r = words[i].r; words[i] = (words[i].w, new RectangleF(r.X - (280 - widest), r.Y, r.Width, r.Height)); }
      Fit = new SizeF(MathF.Ceiling(widest) + 26, MathF.Ceiling(y + line) + 15);
    }
    public PointF Spot(int i) { if (words.Count == 0) return new PointF(Place.X + 8, Place.Y + Place.Height / 2); var r = words[Math.Clamp(i, 0, words.Count - 1)].r; return new PointF(Place.X + 13 + (Rtl ? r.Left - 8 : r.Right + 6), Place.Y + 7 + r.Y + r.Height / 2); }
    public void Paint(Graphics g) {
      if (Opacity <= 0) return; var r = new RectangleF(Place.X + 0.5f, Place.Y + 0.5f, Place.Width - 1, Place.Height - 1);
      using var path = Round(r, 12);
      for (int i = 3; i >= 1; i--) { var st = g.Save(); g.TranslateTransform(0, 4); using var sp = new Pen(Color.FromArgb((int)(16 * Opacity), 0, 0, 0), i * 5) { LineJoin = LineJoin.Round }; g.DrawPath(sp, path); g.Restore(st); }
      using (var br = new SolidBrush(Tone.C(back, 0.97f * Opacity))) g.FillPath(br, path); using (var pe = new Pen(Tone.C(ink, 0.22f * Opacity), 1)) g.DrawPath(pe, path);
      var f = StringFormat.GenericTypographic;
      for (int i = 0; i < words.Count; i++) { var a = Math.Clamp((Done - i) / 1.5f, 0, 1) * Opacity; if (a <= 0) continue; using var br = new SolidBrush(Tone.C(ink, a)); g.DrawString(words[i].w, font, br, Place.X + 13 + words[i].r.X, Place.Y + 7 + words[i].r.Y + 1, f); }
    }
    public static GraphicsPath Round(RectangleF r, float c) { var p = new GraphicsPath(); var d = Math.Min(2 * c, Math.Min(r.Width, r.Height)); p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p; }
  }

  public void Show(JsonArray list) {
    double N(JsonObject m, string k) => m[k] is JsonValue v && v.TryGetValue<double>(out var d) ? d : double.NaN;
    var next = (list ?? new JsonArray()).OfType<JsonObject>().Select(m => new Mark(m["shape"]?.ToString() ?? "", m["text"]?.ToString() ?? "", m["colour"]?.ToString() ?? "#12a273", m["hidden"] is JsonValue h && h.TryGetValue<bool>(out var hb) && hb,
      new RectangleF((float)Nz(N(m, "x")), (float)Nz(N(m, "y")), (float)Nz(N(m, "w")), (float)Nz(N(m, "h"))), double.IsNaN(N(m, "x2")) || double.IsNaN(N(m, "y2")) ? null : new PointF((float)N(m, "x2"), (float)N(m, "y2")))).ToList();
    var fresh = next.Count != marks.Count || next.Zip(marks).Any(p => p.First.shape != p.Second.shape || p.First.text != p.Second.text || (p.First.hidden != p.Second.hidden && !p.First.hidden));
    if (!fresh && next.SequenceEqual(marks)) return; marks = next; Draw(fresh);
  }
  static double Nz(double d) => double.IsNaN(d) ? 0 : d;
  public void Colours(string back, string ink) { if (back == null || ink == null || (back == Back && ink == Ink)) return; Back = back; Ink = ink; Draw(false); }

  public void Draw(bool animated) {
    parts = new(); finish = new(); Light?.Release();
    var seen = marks.Where(m => !m.hidden).ToList();
    if (seen.Count == 0) { foreach (var s in sheets) s.sheet.Away(); cross.Away(); return; }
    var screens = Screen.AllScreens;
    if (sheets.Count != screens.Length || sheets.Zip(screens).Any(p => p.First.screen.Bounds != p.Second.Bounds)) { foreach (var s in sheets) { s.sheet.Away(); s.sheet.Dispose(); } sheets.Clear(); foreach (var sc in screens) { var sh = new Sheet(); _ = sh.Handle; sheets.Add((sh, sc, Calm.Scale(sc), new())); } }
    PointF? corner = null; float time = 0; var tags = new List<RectangleF>();
    foreach (var (sheet, screen, k, paint) in sheets) {
      paint.Clear(); var f = screen.Bounds; var size = new SizeF(f.Width / k, f.Height / k);
      PointF Out(PointF q) => new(f.Left + q.X * k, f.Top + q.Y * k);        // its points, back to pixels of the whole desktop
      for (int i = 0; i < seen.Count; i++) {
        var m = seen[i]; var mid = new PointF(m.at.X + m.at.Width / 2, m.at.Y + m.at.Height / 2); if (!RectangleF.Inflate(f, 4, 4).Contains(mid)) continue;
        var r = new RectangleF((m.at.X - f.Left) / k, (m.at.Y - f.Top) / k, m.at.Width / k, m.at.Height / k); PointF? to = m.to is PointF t2 ? new PointF((t2.X - f.Left) / k, (t2.Y - f.Top) / k) : null;
        var (lines, area, above) = Shape(m, r, to, size, i + 1);
        for (int n = 0; n < lines.Length; n++) {
          var s = new Stroke(lines[n], m.colour); var tt = n > 0 ? 0.1f : Math.Clamp(s.Long / 1500, 0.16f, 0.46f); paint.Add(s.Paint); finish.Add(() => s.Done = s.Long);
          if (n == 0) time += 0.1f; parts.Add(new Part { from = time, time = tt, start = Out(s.PenAt(0)), run = x => { var e = x * x * (3 - 2 * x); s.Done = s.Long * e; return Out(s.PenAt(s.Long * e)); } }); time += tt;
        }
        var all = area;
        if (m.text.Length > 0) {
          var tg = new Tag(m.text, Back, Ink); var fit = tg.Fit;
          float y = m.shape == "note" ? area.Y + area.Height / 2 - fit.Height / 2 : above ? area.Top - fit.Height - 8 : area.Bottom + 8; if (y + fit.Height > size.Height - 8) y = area.Top - fit.Height - 8; if (y < 34) y = area.Bottom + 8;
          tg.Place = new RectangleF(MathF.Round(Math.Clamp(area.X + area.Width / 2 - fit.Width / 2, 8, Math.Max(8, size.Width - fit.Width - 8))), MathF.Round(Math.Min(y, size.Height - fit.Height - 8)), fit.Width, fit.Height);
          for (int n = 0; n < 4; n++) { var pl = tg.Place; var o = tags.FirstOrDefault(x => RectangleF.Inflate(x, 3, 3).IntersectsWith(pl)); if (o.IsEmpty) break; var below = o.Bottom + 6; tg.Place.Y = below + fit.Height < size.Height - 8 ? below : o.Top - fit.Height - 6; }        // two notes never cover each other
          tags.Add(tg.Place); paint.Add(tg.Paint); var nw = (float)tg.Count;
          finish.Add(() => { tg.Opacity = 1; tg.Done = nw + 2; }); var span = 0.05f * nw + 0.004f * m.text.Length; time += 0.09f;
          parts.Add(new Part { from = time, time = span, start = Out(new PointF(tg.Place.X + (tg.Rtl ? fit.Width - 8 : 8), tg.Place.Y + tg.Place.Height / 2)), run = x => { tg.Opacity = Math.Clamp(x * nw * 1.6f, 0, 1); tg.Done = x * (nw + 2); return Out(tg.Spot((int)(x * nw))); } });
          time += span; all = RectangleF.Union(all, tg.Place);
        }
        var c = Out(new PointF(all.X - 20, all.Y - 20)); if (corner == null || c.Y < corner.Value.Y) corner = c;
      }
    }
    var moves = animated && !Calm.Now; if (moves) foreach (var p in parts) p.run(0); else { foreach (var a in finish) a(); parts.Clear(); }
    foreach (var s in sheets) { if (s.paint.Count > 0) { Paint(s); s.sheet.Front(); } else s.sheet.Away(); }
    if (corner is PointF cc) { crossAt = cc; Cross(); }
    if (!moves) return;
    // The light draws them one after the other. Many marks go faster, so that nobody has to wait.
    var pace = Math.Max(1, time / 2.2f); var pen = seen[0].colour; clock = 0;
    Ticker.Run("board", dt => {
      if (parts.Count == 0) return false; clock += dt * pace; PointF? spot = null;
      foreach (var p in parts.Where(p => clock >= p.from - 0.1f)) { if (!p.begun) { p.begun = true; Light?.Hold(p.start, pen, 0.1 / pace); } if (clock >= p.from) spot = p.run(Math.Min(1, (clock - p.from) / p.time)); }
      if (spot is PointF sp && parts.LastOrDefault(p => p.begun) is Part l && clock >= l.from) Light?.Hold(sp, pen, 0);
      foreach (var s in sheets) if (s.paint.Count > 0) Paint(s);
      if (parts[^1] is var e && clock > e.from + e.time + 0.15f) { parts = new(); foreach (var a in finish) a(); foreach (var s in sheets) if (s.paint.Count > 0) Paint(s); Light?.Release(); return false; }
      return true;
    });
  }
  static void Paint((Sheet sheet, Screen screen, float k, List<Action<Graphics>> paint) s) {
    var f = s.screen.Bounds; using var b = new Bitmap(f.Width, f.Height, PixelFormat.Format32bppPArgb);
    using (var g = Sheet.Pen(b)) { g.ScaleTransform(s.k, s.k); foreach (var p in s.paint) p(g); }
    s.sheet.Put(b, f.Left, f.Top);
  }
  void Cross() {
    var k = Calm.Scale(Point.Round(crossAt)); int px = (int)MathF.Ceiling(26 * k); var scr = Screen.FromPoint(Point.Round(crossAt)).Bounds;
    int x = (int)Math.Clamp(crossAt.X, scr.Left + 4 * k, scr.Right - 30 * k), y = (int)Math.Clamp(crossAt.Y, scr.Top + 4 * k, scr.Bottom - 60 * k);
    using var b = new Bitmap(px, px, PixelFormat.Format32bppPArgb);
    using (var g = Sheet.Pen(b)) {
      g.ScaleTransform(k, k); using (var br = new SolidBrush(Tone.C(Back, 0.97f))) g.FillEllipse(br, 0.5f, 0.5f, 25, 25); using (var pe = new Pen(Tone.C(Ink, 0.25f), 1)) g.DrawEllipse(pe, 0.5f, 0.5f, 25, 25);
      using var xp = new Pen(Tone.C(Ink), 1.8f) { StartCap = LineCap.Round, EndCap = LineCap.Round }; g.DrawLine(xp, 9.5f, 9.5f, 16.5f, 16.5f); g.DrawLine(xp, 16.5f, 9.5f, 9.5f, 16.5f);
    }
    cross.Put(b, x, y); cross.Front();
  }
  public void Moved() { if (marks.Count > 0) Draw(false); }

  // The lines of one mark, the area they cover, and whether its words belong above them.
  static (PointF[][] lines, RectangleF area, bool above) Shape(Mark m, RectangleF r, PointF? to, SizeF size, float seed) {
    switch (m.shape) {
      case "circle": return (new[] { Hand.Loop(r, seed) }, RectangleF.Inflate(r, 15, 12), false);
      case "box": return (new[] { Hand.Loop(r, seed, square: true) }, RectangleF.Inflate(r, 11, 9), false);
      case "underline": return (new[] { Hand.Under(r, seed) }, RectangleF.Inflate(r, 3, 6), false);
      case "arrow" or "line": {
        PointF tip = to ?? default, tail = new(r.X + r.Width / 2, r.Y + r.Height / 2);
        if (to == null) {        // from the emptier side: towards the middle of the screen
          bool right = r.X + r.Width / 2 < size.Width / 2, down = r.Y + r.Height / 2 < size.Height / 2;
          tip = new PointF(right ? Math.Min(r.Right + 5, r.X + r.Width / 2 + 60) : Math.Max(r.Left - 5, r.X + r.Width / 2 - 60), down ? r.Bottom + 5 : r.Top - 5); tail = new PointF(tip.X + (right ? 78 : -78), tip.Y + (down ? 62 : -62));
        }
        var end = new RectangleF(tail.X - 1, tail.Y - 1, 2, 2);
        return (m.shape == "line" ? new[] { Hand.Line(tail, tip, seed).points } : Hand.Arrow(tail, tip, seed), end, tail.Y < tip.Y);
      }
      default: return (Array.Empty<PointF[]>(), r, false);
    }
  }
}
