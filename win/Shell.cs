// Claudius for Windows: a small bar at the top of the screen, on top of other windows. It shows Claudius's own page
// (localhost only) in WebView2 and handles the shortcuts, the tray icon and the voice. The page draws the bar and its glass
// itself; the window around it is clear, and only the bar's shapes take the mouse. It makes no sound and does not control
// other apps; the local Claudius service does that. The counterpart of mac/Claudius.swift.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net.Http;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using Microsoft.Win32;
using static Claudius.Native;

namespace Claudius;

record Run(int pid, int port, string key);

static partial class Shell {
  // For tests: what the shell did, one line each, when CLAUDIUS_SHELL_LOG names a file.
  static readonly string logTo = Environment.GetEnvironmentVariable("CLAUDIUS_SHELL_LOG");
  public static void Log(string what) { if (logTo is { Length: > 0 }) try { File.AppendAllText(logTo, $"{DateTime.Now:HH:mm:ss.fff} {what}\n"); } catch { } }
  public static readonly string Home = Environment.GetEnvironmentVariable("CLAUDIUS_HOME") is { Length: > 0 } h ? h : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Claudius");
  public static Bar bar;
  public static int Run(string[] args) {
    using var quit = new EventWaitHandle(false, EventResetMode.AutoReset, $@"Local\{Program.QUIT}");
    using var show = new EventWaitHandle(false, EventResetMode.AutoReset, $@"Local\{Program.SHOW}");
    bar = new Bar();
    ThreadPool.RegisterWaitForSingleObject(quit, (_, _) => bar.BeginInvoke(() => bar.Quit()), null, -1, true);
    ThreadPool.RegisterWaitForSingleObject(show, (_, _) => bar.BeginInvoke(() => bar.Show(typing: true)), null, -1, false);
    Application.Run(new ApplicationContext(bar)); return 0;
  }
  public static T Read<T>(string name) { try { return JsonSerializer.Deserialize<T>(File.ReadAllText(Path.Combine(Home, name))); } catch { return default; } }
}

// One clear window that never changes its size. The page moves its shapes inside it.
sealed class Bar : Form {
  public static readonly Size Room = new(680, 900); const int EDGE = 30;
  const int WS_EX_NOACTIVATE = 0x08000000, WS_EX_TOOLWINDOW = 0x80, WS_EX_TOPMOST = 0x8, WS_EX_NOREDIRECTIONBITMAP = 0x00200000, WS_EX_LAYERED = 0x80000, WS_EX_TRANSPARENT = 0x20, GWL_EXSTYLE = -20;
  readonly WebView2 web = new() { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Transparent };
  readonly NotifyIcon tray = new(); readonly System.Windows.Forms.Timer tick = new() { Interval = 30 };
  static readonly HttpClient http = new() { Timeout = TimeSpan.FromSeconds(3) };
  Run run; bool starting, leaving, taken, shown, inside, counts, takesFiles, ready; bool? told; IntPtr before;
  RectangleF[] solid = { new(310, 30, 60, 60) }; SizeF size = new(90, 92);
  double along = 0.5, down = 0; Screen screen = Screen.PrimaryScreen;
  (Point mouse, Point spot)? grab; bool snapped = true;
  string why = ""; Dictionary<string, string> words = new();

  public Bar() {
    FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false; StartPosition = FormStartPosition.Manual; AutoScaleMode = AutoScaleMode.None; Text = "Claudius";
    BackColor = Color.Black; Controls.Add(web); Load_();
    var saved = Shell.Read<JsonObject>("shell.json"); along = saved?["along"]?.GetValue<double>() ?? 0.5; down = saved?["down"]?.GetValue<double>() ?? 0;
    if (Environment.GetEnvironmentVariable("CLAUDIUS_ALONG") is string a && double.TryParse(a, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var v)) { along = v; down = 0; }
    Tray(); tick.Tick += (_, _) => Tick(); tick.Start();
    Light.Now = new Light { Nest = Nest, Changed = on => Js("light", on) }; Board.Now = new Board { Light = Light.Now, Wipe = () => Js("wipe") };
    SystemEvents.DisplaySettingsChanged += (_, _) => BeginInvoke(() => { Place(); Board.Now.Moved(); });
    SystemEvents.UserPreferenceChanged += (_, _) => BeginInvoke(() => TellEyes());
  }
  protected override bool ShowWithoutActivation => true;
  protected override CreateParams CreateParams { get { var p = base.CreateParams; p.ExStyle |= WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW | WS_EX_TOPMOST | WS_EX_NOREDIRECTIONBITMAP; return p; } }
  protected override void SetVisibleCore(bool value) { base.SetVisibleCore(value && shown); }
  protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); Shortcuts(); }

  async void Load_() {
    Directory.CreateDirectory(Shell.Home);
    var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Shell.Home, "webview"), new CoreWebView2EnvironmentOptions("--disable-features=msSmartScreenProtection --autoplay-policy=no-user-gesture-required"));
    await web.EnsureCoreWebView2Async(env); var c = web.CoreWebView2;
    c.Settings.AreDefaultContextMenusEnabled = false; c.Settings.IsZoomControlEnabled = false; c.Settings.AreBrowserAcceleratorKeysEnabled = false; c.Settings.IsStatusBarEnabled = false; c.Settings.AreDevToolsEnabled = Environment.GetEnvironmentVariable("CLAUDIUS_DEVTOOLS") == "1";
    c.Settings.IsPasswordAutosaveEnabled = false; c.Settings.IsGeneralAutofillEnabled = false; c.Settings.IsSwipeNavigationEnabled = false; c.Settings.IsPinchZoomEnabled = false;
    // The page talks to its app as to the Mac's: window.webkit.messageHandlers.claudius. Here that goes to chrome.webview.
    // A press into a field asks for the keyboard (the window never takes it by itself).
    await c.AddScriptToExecuteOnDocumentCreatedAsync(@"if (location.hostname === 'localhost') {
      window.webkit = { messageHandlers: { claudius: { postMessage: m => chrome.webview.postMessage(m) } } };
      addEventListener('pointerdown', e => { if (e.button === 0 && e.target.closest('textarea,input,select,[contenteditable]')) chrome.webview.postMessage({ do: '_keys' }) }, true);
      addEventListener('keydown', e => { if (e.key === 'Escape') chrome.webview.postMessage({ do: '_esc' }) }, true) }");
    c.WebMessageReceived += (_, e) => Heard(e);
    c.NavigationStarting += (_, e) => Going(e);
    // For tests: a picture of the page alone, nothing of what lies behind it.
    if (Environment.GetEnvironmentVariable("CLAUDIUS_SHOT") is { Length: > 0 } shot) c.NavigationCompleted += async (_, _) => { if (!Ours(c.Source) && !c.Source.StartsWith("data:") && !c.Source.StartsWith("about:")) return; await Task.Delay(4000); using var f = File.Create(shot); await c.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, f); };
    c.NewWindowRequested += (_, e) => { e.Handled = true; Open(e.Uri); };
    c.ProcessFailed += (_, e) => { if (e.ProcessFailedKind is CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.BrowserProcessExited) BeginInvoke(Connect); };
    c.PermissionRequested += (_, e) => { e.State = e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead ? CoreWebView2PermissionState.Allow : CoreWebView2PermissionState.Deny; };
    if (Sheet.Keep) Demo();
    ready = true; Show(typing: false); Connect();        // it never takes the keyboard by itself
  }

  // For tests: the light flies, presses and draws on the main display, and a picture of only our drawings is saved.
  async void Demo() {
    await Task.Delay(2500); var v = Screen.PrimaryScreen.Bounds; float W = v.Width, H = v.Height;
    var path = Environment.GetEnvironmentVariable("CLAUDIUS_LOOKDEMO"); var frames = new List<(string, Bitmap, Point)>();
    void Grab(string name, Sheet s) { if (s?.Last != null) frames.Add((name, (Bitmap)s.Last.Clone(), s.LastAt)); }
    var light = typeof(Light).GetField("panel", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance);
    Light.Now.Go(W * 0.3, H * 0.45, 500, "click", false); await Task.Delay(560); Grab("light-pointer", light.GetValue(Light.Now) as Sheet);
    Light.Now.Go(W * 0.62, H * 0.6, 420, "type", false); await Task.Delay(200); Grab("light-flying", light.GetValue(Light.Now) as Sheet); await Task.Delay(400);
    Light.Now.Leave(); await Task.Delay(1600);
    Board.Now.Show(JsonNode.Parse($"[{{\"shape\":\"circle\",\"x\":{W * 0.25},\"y\":{H * 0.3},\"w\":{W * 0.12},\"h\":{H * 0.06},\"text\":\"This button saves the file\",\"colour\":\"#f0733a\"}},{{\"shape\":\"arrow\",\"x\":{W * 0.6},\"y\":{H * 0.55},\"w\":80,\"h\":30,\"text\":\"Then press here\",\"colour\":\"#12a273\"}},{{\"shape\":\"underline\",\"x\":{W * 0.4},\"y\":{H * 0.75},\"w\":{W * 0.15},\"h\":24,\"colour\":\"#ffc857\"}}]") as JsonArray);
    await Task.Delay(1400); Grab("light-drawing", light.GetValue(Light.Now) as Sheet); await Task.Delay(3500);
    var board = typeof(Board).GetField("sheets", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance).GetValue(Board.Now) as System.Collections.IList;
    var cross = typeof(Board).GetField("cross", System.Reflection.BindingFlags.NonPublic | System.Reflection.BindingFlags.Instance).GetValue(Board.Now) as Sheet;
    using var all = new Bitmap(v.Width, v.Height); using (var g = Graphics.FromImage(all)) {
      using (var bg = new System.Drawing.Drawing2D.LinearGradientBrush(new Rectangle(0, 0, v.Width, v.Height), Color.FromArgb(214, 220, 226), Color.FromArgb(70, 82, 96), 35f)) g.FillRectangle(bg, 0, 0, v.Width, v.Height);
      foreach (var o in board) { var t = o.GetType(); var sh = t.GetField("Item1").GetValue(o) as Sheet; if (sh?.Last != null && sh.Seen) g.DrawImage(sh.Last, sh.LastAt.X - v.Left, sh.LastAt.Y - v.Top); }
      if (cross?.Last != null) g.DrawImage(cross.Last, cross.LastAt.X - v.Left, cross.LastAt.Y - v.Top);
      foreach (var (n, b, at) in frames) g.DrawImage(b, at.X - v.Left, at.Y - v.Top);
    }
    all.Save(path, System.Drawing.Imaging.ImageFormat.Png); foreach (var (_, b, _) in frames) b.Dispose();
    Board.Now.Show(new JsonArray());
  }

  // ---- the service: found by running.json, or started by setup.json, as on the Mac.
  void Connect() {
    if (starting || !ready) return; starting = true; counts = false; Escape(false);
    size = new(90, 94); solid = new RectangleF[] { new(310, 30, 60, 60) }; Place();
    web.CoreWebView2.NavigateToString(Page($"<div style='margin:96px 0 0;text-align:center;font:600 13px/28px \"Segoe UI Variable Text\",\"Segoe UI\",system-ui;color:{Ink}'>{Asleep}{(Arabic ? "ÙŠØ¨Ø¯Ø£" : "Starting")}</div>"));
    Task.Run(async () => {
      var problem = "The setup file is missing. Run the installer again."; var found = Shell.Read<Run>("running.json"); if (found != null && !await Answers(found)) found = null;
      var setup = Shell.Read<JsonObject>("setup.json") ?? Shell.Read<JsonObject>("app.json");
      if (found == null && setup != null) {
        try {
          var p = new ProcessStartInfo(setup["node"]!.GetValue<string>()) { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true, RedirectStandardError = true };
          p.ArgumentList.Add(setup["launcher"]!.GetValue<string>()); p.ArgumentList.Add("start"); p.ArgumentList.Add("--no-open"); if (setup["path"]?.GetValue<string>() is string path) p.Environment["PATH"] = path;
          using var pr = Process.Start(p); var o = pr.StandardOutput.ReadToEndAsync(); var er = pr.StandardError.ReadToEndAsync(); pr.WaitForExit(60000);
          problem = ((await o) + (await er)).Trim(); found = Shell.Read<Run>("running.json"); if (found != null && !await Answers(found)) found = null;
        } catch (Exception e) { problem = $"Node could not be started. Run the installer again. ({e.Message})"; }
      }
      BeginInvoke(() => { starting = false; if (found != null) { run = found; told = null; web.CoreWebView2.Navigate($"http://localhost:{found.port}/bar#{found.key}"); } else Failed(problem); });
    });
  }
  static async Task<bool> Answers(Run r) { try { using var q = new HttpRequestMessage(HttpMethod.Get, $"http://127.0.0.1:{r.port}/status"); q.Headers.Add("x-claudius-key", r.key); return (await http.SendAsync(q)).IsSuccessStatusCode; } catch { return false; } }
  // It could not start: one plain sentence, a button that tries again, and the details only to copy.
  void Failed(string problem) {
    why = problem.Length > 4000 ? problem[..4000] : problem; var w = Arabic ? new[] { "Ù„Ù… ÙŠØ¨Ø¯Ø£ ÙƒÙ„Ø§ÙˆØ¯ÙŠÙˆØ³.", "Ø¥Ù†Ù‡Ø§Ø¡", "Ø­Ø§ÙˆÙ„ Ù…Ø¬Ø¯Ø¯Ù‹Ø§", "Ø­Ø§ÙˆÙ„ Ù…Ø¬Ø¯Ø¯Ù‹Ø§. Ø¥Ù† ØªÙƒØ±Ø± Ø°Ù„ÙƒØŒ ÙØ§Ù†Ø³Ø® Ø§Ù„ØªÙØ§ØµÙŠÙ„ ÙˆØ£Ø¹Ø·Ù‡Ø§ Ø¥Ù„Ù‰ Claude Code.", "Ø§Ù†Ø³Ø® Ø§Ù„ØªÙØ§ØµÙŠÙ„" } : new[] { "Claudius did not start.", "Quit", "Try again", "Try again. If it happens again, copy the details and give them to Claude Code.", "Copy details" };
    size = new(480, 230); solid = new RectangleF[] { new(310, 30, 60, 60), new(100, 96, 480, 166) }; Place();
    var font = "\"Segoe UI Variable Text\",\"Segoe UI\",system-ui";
    web.CoreWebView2.NavigateToString(Page($"<style>a{{flex:1;height:36px;border-radius:18px;background:{Ink}24;font:600 13px/36px {font};color:{Ink};text-align:center;text-decoration:none}}</style>{Asleep}<div dir='{(Arabic ? "rtl" : "ltr")}' style='box-sizing:border-box;margin:96px auto 0;width:480px;height:166px;padding:20px;display:flex;flex-direction:column;border-radius:24px;background:{Back};font:15px/22px {font};color:{Ink}'><b style='font:600 17px/23px {font}'>{w[0]}</b><div style='flex:1;margin-bottom:16px;opacity:.8'>{w[3]}</div><div style='display:flex;gap:8px'><a href='about:blank#quit'>{w[1]}</a><a id='details' href='about:blank#details'>{w[4]}</a><a href='about:blank#again' style='background:{Ink};color:{Back}'>{w[2]}</a></div></div>"));
    if (!shown) Show(typing: false);
  }
  static string Page(string body) => $"<!doctype html><meta charset=utf-8><body style='margin:0;background:transparent;overflow:hidden;cursor:default;user-select:none'>{body}";
  static bool Arabic => System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "ar";
  static string Ink => "#f4f7f5"; static string Back => "#0d1512";
  static readonly string Asleep = File.Exists(Path.Combine(AppContext.BaseDirectory, "asleep.png")) ? $"<img alt='' draggable='false' style='position:absolute;left:50%;top:32px;margin-left:-28px' width='56' height='56' src='data:image/png;base64,{Convert.ToBase64String(File.ReadAllBytes(Path.Combine(AppContext.BaseDirectory, "asleep.png")))}'>" : "";

  void Going(CoreWebView2NavigationStartingEventArgs e) {
    var u = new Uri(e.Uri); Shell.Log(u.Scheme == "data" ? "navigate data" : $"navigate {u.Scheme}://{u.Host}:{u.Port}{u.AbsolutePath}");
    if (u.Scheme == "about" && u.Fragment.Length > 1) { e.Cancel = true; switch (u.Fragment[1..]) { case "again": Connect(); break; case "quit": Quit(); break; case "details": Clipboard.SetText(why.Length > 0 ? why : " "); _ = web.CoreWebView2.ExecuteScriptAsync($"document.getElementById('details').textContent = {JsonSerializer.Serialize(Arabic ? "Ù†ÙØ³Ø®Øª" : "Copied")}; 0"); break; } return; }
    e.Cancel = !(u.Scheme is "about" or "data" || (u.Host == "localhost" && run != null && u.Port == run.port && u.AbsolutePath == "/bar"));
  }
  bool Ours(string source) => run != null && Uri.TryCreate(source, UriKind.Absolute, out var u) && u.Host == "localhost" && u.Port == run.port && u.AbsolutePath == "/bar";
  public void Js(string name, params object[] all) {
    if (web.CoreWebView2 == null || !Ours(web.CoreWebView2.Source)) return;
    _ = web.CoreWebView2.ExecuteScriptAsync($"window.native?.{name}(...{JsonSerializer.Serialize(all)}); 0");
  }

  // ---- messages from the page. Only Claudius's own page can load, so only it can send them.
  void Heard(CoreWebView2WebMessageReceivedEventArgs e) {
    if (!Ours(e.Source)) return; JsonObject b; try { b = JsonNode.Parse(e.WebMessageAsJson) as JsonObject; } catch { return; } if (b == null) return;
    string S(string k) => b[k] is JsonValue v && v.TryGetValue<string>(out var s) ? s : null; bool T(string k) => b[k] is JsonValue v && v.TryGetValue<bool>(out var x) && x; double? D(string k) => b[k] is JsonValue v && v.TryGetValue<double>(out var x) ? x : null;
    switch (S("do")) {
      case "_keys": Take(); break;
      case "_esc": escUsed = Environment.TickCount64; break;
      case "copy": if (S("text") is string t) try { Clipboard.SetText(t.Length > 0 ? t : " "); } catch { } break;
      case "shape":
        if (b["solid"] is not JsonArray all || D("w") is not double w || D("h") is not double h || w <= 40 || h <= 30) return;
        solid = all.OfType<JsonArray>().Where(r => r.Count == 4).Select(r => new RectangleF((float)r[0]!.GetValue<double>(), (float)r[1]!.GetValue<double>(), (float)r[2]!.GetValue<double>(), (float)r[3]!.GetValue<double>())).ToArray();
        var next = new SizeF((float)Math.Min(w, 640), (float)Math.Min(h, Room.Height - EDGE)); if (next != size) { size = next; Place(); } Look(); break;
      case "grab": grab = (Cursor.Position, Spot().Location); Shell.Log("grab"); break;
      case "move": Drag(); break;
      case "drop": grab = null; Save(); Look(); Shell.Log($"drop along={along:0.000} down={down:0}"); break;
      case "keepQuiet": Voice.Ear?.KeepQuiet(); break;
      case "listen": if (T("cut")) Voice.Ear?.Drop(); else if (T("on")) Voice.Ear?.Start(); else Voice.Ear?.Finish(T("send")); break;
      case "dictate": dictating = T("on"); break;
      case "patience": if (D("seconds") is double s) Voice.Patience = s; break;
      case "raised": if (taken || Environment.TickCount64 - keyLost < 1500) { foreach (var d in new[] { 100, 400 }) Task.Delay(d).ContinueWith(_ => BeginInvoke(() => { if (shown) Take(); })); } break;
      case "counts": counts = T("on"); break;
      case "hello": told = null; counts = false; takesFiles = false; Place(); TellKeys(); TellEyes(); Js("room", (int)Math.Min(screen.WorkingArea.Height / K - 12, Room.Height - EDGE - 24)); Voice.Tell(this); TellLogin(); if (taken) Js("focus"); Attend(); break;
      case "marks": Board.Now.Show(b["marks"] as JsonArray); break;
      case "point": if (T("gone")) Light.Now.Leave(); else if (D("x") is double x && D("y") is double y) Light.Now.Go(x, y, D("ms") ?? 0, S("press"), T("hidden")); break;
      case "colours": Board.Now.Colours(S("back"), S("text")); break;
      case "busy": Escape(T("on")); break;
      case "escaped": escUsed = Environment.TickCount64; escLast = 0; break;
      case "shortcut": learning = true; break;
      case "show": if (!shown) Show(typing: false); break;
      case "restart": Connect(); break;
      case "theme": Save(("light", T("light")), ("own", T("own")), ("back", S("back")), ("ink", S("ink"))); break;
      case "menu": Menu(b["items"] as JsonArray); break;
      case "names": if (b["words"] is JsonObject ws) { words = ws.ToDictionary(p => p.Key, p => p.Value?.ToString() ?? ""); TrayMenu(); } break;
      case "files": takesFiles = T("on"); break;
      case "speech": if (S("id") is string l) { Save(("speech", l)); Voice.Language = l; } break;
      case "open": Open(S("url")); break;
      case "privacy": Open("ms-settings:privacy-microphone", settings: true); break;
      case "login": Login(T("on")); break;
      case "quit": Quit(); break;
      case "bye": leaving = true; Task.Delay(600).ContinueWith(_ => BeginInvoke(Quit)); break;
    }
  }
  bool dictating;
  // Only these may be opened from an answer: http, https and mailto, without a name and password in them.
  void Open(string s, bool settings = false) {
    if (s == null || !Uri.TryCreate(s, UriKind.Absolute, out var u)) return;
    if (!(settings && u.Scheme == "ms-settings") && !((u.Scheme is "http" or "https" && u.Host.Length > 0 || u.Scheme == "mailto") && u.UserInfo.Length == 0)) return;
    if (Environment.GetEnvironmentVariable("CLAUDIUS_NOOPEN") == "1") { opened = u.AbsoluteUri; return; }
    try { Process.Start(new ProcessStartInfo(u.AbsoluteUri) { UseShellExecute = true }); } catch { }
  }
  public string opened;
  void TellLogin() { using var k = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run"); Js("login", k?.GetValue("Claudius") != null); }
  void Login(bool on) {
    using var k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run");
    if (on) k.SetValue("Claudius", $"\"{Application.ExecutablePath}\""); else k.DeleteValue("Claudius", false);
    Js("login", k.GetValue("Claudius") != null);
  }
  void Save(params (string k, object v)[] more) {
    var o = Shell.Read<JsonObject>("shell.json") ?? new JsonObject(); o["along"] = along; o["down"] = down; foreach (var (k, v) in more) o[k] = v is null ? null : JsonValue.Create(v);
    try { File.WriteAllText(Path.Combine(Shell.Home, "shell.json"), o.ToJsonString()); } catch { }
  }

  // The middle of the wreath, where the light lives, in pixels of the desktop. null when the bar is hidden.
  PointF? Nest() => shown && solid.Length > 0 ? new PointF(Left + (solid[0].X + solid[0].Width / 2) * K, Top + (solid[0].Y + solid[0].Height / 2) * K) : null;

  // ---- where it sits, in pixels of the screen. Spot is what can be seen of it; the window around it is larger.
  float K => DeviceDpi / 96f;
  Rectangle Spot() {
    var v = screen.WorkingArea; float k = K; int w = (int)Math.Round(size.Width * k), h = (int)Math.Round(size.Height * k);
    int top = v.Top + (int)Math.Round((down == 0 ? 6 : down) * k), x = (int)Math.Round(Math.Min(Math.Max(v.Left + v.Width * along - w / 2.0, v.Left), v.Right - w));
    return new Rectangle(x, Math.Min(top, v.Bottom - h), w, h);
  }
  void Place() {
    if (!Screen.AllScreens.Any(s => s.DeviceName == screen.DeviceName)) screen = Screen.PrimaryScreen;
    var f = Spot(); float k = K; int W = (int)Math.Round(Room.Width * k), H = (int)Math.Round(Room.Height * k);
    SetWindowPos(Handle, (IntPtr)(-1), f.X + f.Width / 2 - W / 2, f.Y - (int)Math.Round(EDGE * k), W, H, 0x10 /* no activate */);
    Through();
  }
  void Drag() {
    if (grab is not var (from, origin)) return; var now = Cursor.Position; var s = Screen.FromPoint(now); if (s.DeviceName != screen.DeviceName) { screen = s; }
    var v = screen.WorkingArea; float k = K; var f = Spot(); double top = origin.Y + now.Y - from.Y, middle = origin.X + f.Width / 2.0 + now.X - from.X;
    down = (top - v.Top) / k < 24 ? 0 : Math.Min((top - v.Top) / k, v.Height / k - 60); along = Math.Clamp((middle - v.Left) / v.Width, 0, 1);
    snapped = Math.Abs(along - 0.5) < 0.02; if (snapped) along = 0.5; Place();
  }
  protected override void WndProc(ref Message m) {
    switch (m.Msg) {
      case 0x0021: if (!taken) { m.Result = (IntPtr)3; return; } break;        // WM_MOUSEACTIVATE: a click does not bring it to the front
      case 0x0312: Hotkey((int)m.WParam); return;        // WM_HOTKEY
      case 0x02E0: base.WndProc(ref m); BeginInvoke(Place); return;        // WM_DPICHANGED: it places itself
      case 0x0006: if (((int)m.WParam & 0xFFFF) == 0 && taken) { taken = false; keyLost = Environment.TickCount64; NoActivate(true); Attend(); } break;        // WM_ACTIVATE, inactive
      case 0x0084: break;
    }
    base.WndProc(ref m);
  }
  long keyLost;

  // ---- only the shapes take the mouse. The rest of the window lets clicks through to what lies under it.
  bool through = true;
  bool Takes(Point screenPoint, float near = 0) {
    var k = K; var p = new PointF((screenPoint.X - Left) / k, (screenPoint.Y - Top) / k);
    return solid.Any(r => RectangleF.Inflate(r, near, near).Contains(p));
  }
  void Look() {
    if (!shown) return; if (MouseButtons != MouseButtons.None && grab == null) return;
    var on = Takes(Cursor.Position); if (on == through) { through = !on; Through(); } if (on != inside) { inside = on; Attend(); }
  }
  // WS_EX_LAYERED with WS_EX_TRANSPARENT lets the mouse through the whole window, and it stays as it is drawn.
  void Through() { var x = GetWindowLong(Handle, GWL_EXSTYLE); var want = through ? x | WS_EX_LAYERED | WS_EX_TRANSPARENT : x & ~(WS_EX_LAYERED | WS_EX_TRANSPARENT); if (want != x) { SetWindowLong(Handle, GWL_EXSTYLE, want); if (through) SetLayeredWindowAttributes(Handle, 0, 255, 2); } }
  [DllImport("user32.dll")] static extern bool SetLayeredWindowAttributes(IntPtr h, uint key, byte alpha, uint flags);

  // ---- showing, hiding and the keyboard.
  public void Show(bool typing) {
    if (!ready) return;
    if (!shown) { var s = Screen.FromPoint(Cursor.Position); if (s.DeviceName != screen.DeviceName) screen = s; shown = true; Place(); ShowWindow(Handle, 4 /* no activate */); Visible = true; }
    SetWindowPos(Handle, (IntPtr)(-1), 0, 0, 0, 0, 0x13); Look(); if (typing) Take();
    Js("shown"); Attend();
  }
  public void Hide_() { if (counts) return; GiveBack(); shown = false; ShowWindow(Handle, 0); Js("hidden"); Attend(); }
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int cmd);
  void Toggle() { Shell.Log($"toggle shown={shown} taken={taken}"); if (shown && taken) Hide_(); else Show(typing: true); }
  void NoActivate(bool on) { var x = GetWindowLong(Handle, GWL_EXSTYLE); SetWindowLong(Handle, GWL_EXSTYLE, on ? x | WS_EX_NOACTIVATE : x & ~WS_EX_NOACTIVATE); }
  // Takes the keyboard: only after a press into a field, or the shortcut. The window that had it gets it back afterwards.
  public void Take() {
    if (!shown) return; var f = GetForegroundWindow(); if (f != Handle && PidOf(f) != Environment.ProcessId) before = f;
    if (!taken) { taken = true; NoActivate(false); } SetForegroundWindow(Handle); web.Focus(); Js("focus"); Attend(); Shell.Log($"take front-is-bar={GetForegroundWindow() == Handle}");
  }
  void GiveBack() { if (!taken) return; taken = false; NoActivate(true); if (GetForegroundWindow() == Handle && before != IntPtr.Zero) SetForegroundWindow(before); keyLost = Environment.TickCount64; Shell.Log($"give back front-is-before={GetForegroundWindow() == before}"); }
  void Attend() { var on = shown && (taken || inside) || talking; if (on != told) { told = on; Js("attending", on); } }
  public void Quit() { leaving = true; tray.Visible = false; foreach (var id in new[] { 1, 2 }) UnregisterHotKey(Handle, id); Application.ExitThread(); }

  // ---- shortcuts that work in any app. The first free one of these shows and hides the bar.
  static readonly (uint mods, uint vk, string name)[] HOT = { (0x2 | 0x1, 0x20, "Ctrl+Alt+Space"), (0x2 | 0x4, 0x20, "Ctrl+Shift+Space"), (0x1 | 0x4, 0x20, "Alt+Shift+Space") };
  string hotName = ""; bool hotWorks, learning;
  void Shortcuts() {
    var saved = Shell.Read<JsonObject>("shell.json"); var list = HOT.ToList();
    if (saved?["hotVk"] is JsonNode sv && saved["hotMods"] is JsonNode sm) list.Insert(0, ((uint)sm.GetValue<double>(), (uint)sv.GetValue<double>(), saved["hotName"]?.GetValue<string>() ?? "your shortcut"));
    foreach (var (mods, vk, name) in list) if (RegisterHotKey(Handle, 1, mods | 0x4000 /* no repeat */, vk)) { hotName = name; hotWorks = true; break; } else Shell.Log($"shortcut taken: {name}");
    Shell.Log($"shortcut: {hotName} works={hotWorks}");
    if (!hotWorks) hotName = HOT[0].name;
  }
  long hotAt;
  void Hotkey(int id) { if (id != 1) return; var now = Environment.TickCount64; if (now - hotAt < 300) return; hotAt = now; Toggle(); }
  void TellKeys() => Js("keys", "Esc twice stops it Â· Right Ctrl held: talk", hotName + (hotWorks ? "" : " (taken)"));
  // The next key with Ctrl or Alt becomes the shortcut. Only while the bar has the keyboard.
  protected override bool ProcessCmdKey(ref Message msg, Keys keyData) {
    if (learning && msg.Msg is 0x100 or 0x104) {
      var key = keyData & Keys.KeyCode; var mods = keyData & Keys.Modifiers; if (key is Keys.ControlKey or Keys.Menu or Keys.ShiftKey or Keys.LWin or Keys.RWin) return true;
      learning = false; if (key == Keys.Escape) { TellKeys(); return true; }
      if ((mods & (Keys.Control | Keys.Alt)) == 0) { Js("note", "Use Ctrl or Alt together with another key."); return true; }
      uint m = (mods.HasFlag(Keys.Alt) ? 1u : 0) | (mods.HasFlag(Keys.Control) ? 2u : 0) | (mods.HasFlag(Keys.Shift) ? 4u : 0);
      UnregisterHotKey(Handle, 1);
      if (!RegisterHotKey(Handle, 1, m | 0x4000, (uint)key)) { if (hotWorks) Shortcuts(); Js("note", "Another app already uses that shortcut. Try a different one."); return true; }
      hotWorks = true; hotName = string.Join("+", new[] { mods.HasFlag(Keys.Control) ? "Ctrl" : null, mods.HasFlag(Keys.Alt) ? "Alt" : null, mods.HasFlag(Keys.Shift) ? "Shift" : null, key == Keys.Space ? "Space" : key.ToString() }.Where(x => x != null));
      Save(("hotVk", (int)key), ("hotMods", (int)m), ("hotName", hotName)); TellKeys(); return true;
    }
    if (keyData == (Keys.Control | Keys.D)) { Js("swap"); return true; }
    return base.ProcessCmdKey(ref msg, keyData);
  }

  // ---- Esc twice within a second stops the task, from any app. Only while it works. Also when Node does not answer the page.
  bool watchingEsc, escDown; long escLast, escUsed;
  void Escape(bool on) { watchingEsc = on; escLast = 0; escDown = (GetAsyncKeyState(0x1B) & 0x8000) != 0; }
  void EscapeIs(bool isDown) {
    var was = escDown; escDown = isDown; if (!isDown || was) return; var now = Environment.TickCount64;
    if (now - escUsed < 150) { escLast = 0; return; }        // the page used this Esc for something of its own
    if (now - escLast < 1000) { escLast = 0; StopTask(); } else escLast = now;
  }
  void StopTask() {
    Shell.Log("stop");
    if (talking) { talking = false; held = Pressed.Over; Voice.Ear?.LetGo(false); }
    Js("stop");
    if (run is Run r) Task.Run(async () => { try { using var q = new HttpRequestMessage(HttpMethod.Post, $"http://127.0.0.1:{r.port}/stop"); q.Headers.Add("x-claudius-key", r.key); await http.SendAsync(q); } catch { } });
  }

  // ---- Right Ctrl held alone: it listens until it is let go. Not Ctrl+Alt, which is AltGr on many keyboards.
  enum Pressed { No, Down, Talking, Over }
  Pressed held = Pressed.No; long heldAt; bool talking, fresh = true;
  void TalkKey() {
    bool r = (GetAsyncKeyState(0xA3) & 0x8000) != 0, others = (GetAsyncKeyState(0xA2) & 0x8000) != 0 || (GetAsyncKeyState(0x10) & 0x8000) != 0 || (GetAsyncKeyState(0x12) & 0x8000) != 0 || (GetAsyncKeyState(0x5B) & 0x8000) != 0;
    var now = Environment.TickCount64; if (!r) fresh = true;
    if (held == Pressed.No) { if (!r || others || !fresh || MouseButtons != MouseButtons.None) return; held = Pressed.Down; heldAt = now; Voice.Ear?.Press(); Attend(); return; }
    if (!r) { var was = held; held = Pressed.No; fresh = true; Shell.Log($"talk let go was={was}"); if (was == Pressed.Talking) { talking = false; Voice.Ear?.LetGo(true); } else if (was == Pressed.Down) Voice.Ear?.LetGo(false); Attend(); return; }
    if (held != Pressed.Over && (others || Input.OtherKey() || MouseButtons != MouseButtons.None)) { var was = held; held = Pressed.Over; fresh = false; if (was == Pressed.Talking) talking = false; Voice.Ear?.LetGo(false); Attend(); return; }
    if (held == Pressed.Down && now - heldAt >= 400) { held = Pressed.Talking; talking = true; Shell.Log("talk held"); Voice.Ear?.Hold(); if (!shown) Show(typing: false); Attend(); }
  }

  void Tick() {
    Look();
    if (watchingEsc) EscapeIs((GetAsyncKeyState(0x1B) & 0x8000) != 0);
    TalkKey();
    if (grab != null && MouseButtons == MouseButtons.None) { grab = null; Save(); }
  }

  // ---- what the eyes need: the solid look when Windows has transparency effects off, more contrast with a contrast theme.
  void TellEyes() {
    bool solidLook = Registry.GetValue(@"HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize", "EnableTransparency", 1) is int t && t == 0, sharp = SystemInformation.HighContrast;
    if (Environment.GetEnvironmentVariable("CLAUDIUS_EYES") is string e) { solidLook = e.Contains("solid"); sharp = e.Contains("sharp"); }
    Js("eyes", new { solid = solidLook, sharp });
  }

  // ---- the tray icon, and the menu of a right click on the wreath. The page gives the words.
  void Tray() {
    try { tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { tray.Icon = SystemIcons.Application; }
    tray.Text = "Claudius"; tray.MouseClick += (_, e) => { if (e.Button == MouseButtons.Left) Toggle(); }; TrayMenu(); tray.Visible = Environment.GetEnvironmentVariable("CLAUDIUS_NOTRAY") != "1";
  }
  void TrayMenu() {
    string W(string k, string plain) => words.TryGetValue(k, out var v) && v.Length > 0 ? v : plain; var m = new ContextMenuStrip();
    m.Items.Add(W("toggle", "Show or hide the bar"), null, (_, _) => Toggle()); m.Items.Add(W("stop", "Stop the current task"), null, (_, _) => StopTask());
    m.Items.Add(W("swap", "Switch between talking and typing"), null, (_, _) => { if (!shown || !taken) Show(typing: true); Js("swap"); }); m.Items.Add(new ToolStripSeparator()); m.Items.Add(W("quit", "Quit Claudius"), null, (_, _) => Quit());
    var old = tray.ContextMenuStrip; tray.ContextMenuStrip = m; old?.Dispose();
  }
  public ContextMenuStrip offered;
  void Menu(JsonArray items) {
    var m = new ContextMenuStrip(); foreach (var i in items?.OfType<JsonObject>() ?? Enumerable.Empty<JsonObject>()) {
      if (i["id"]?.GetValue<string>() is not string id || i["text"]?.GetValue<string>() is not string t) { m.Items.Add(new ToolStripSeparator()); continue; }
      var item = m.Items.Add(t, null, (_, _) => Js("picked", id)); item.Enabled = i["off"]?.GetValue<bool>() != true;
    }
    offered?.Dispose(); offered = m; if (Environment.GetEnvironmentVariable("CLAUDIUS_NOFOCUS") != null) return; m.Show(Cursor.Position);
  }
  protected override void OnFormClosing(FormClosingEventArgs e) { if (!leaving && e.CloseReason == CloseReason.UserClosing) { e.Cancel = true; Hide_(); return; } tray.Visible = false; base.OnFormClosing(e); }
}

// Placeholder until win/voice/ is connected.
// Is any key down besides the modifiers? Then Right Ctrl was part of a shortcut such as Ctrl+C, and nothing is heard.
static class Input { public static bool OtherKey() { for (int vk = 0x08; vk <= 0xFE; vk++) { if (vk is >= 0x10 and <= 0x12 or >= 0xA0 and <= 0xA5 or 0x5B or 0x5C) continue; if ((GetAsyncKeyState(vk) & 0x8000) != 0) return true; } return false; } }
static class Voice {
  public static Ear Ear; public static double Patience = 1.2; public static string Language = "";
  public static void Tell(Bar b) { }
}
sealed class Ear { public void KeepQuiet() { } public void Drop() { } public void Start() { } public void Finish(bool send) { } public void Press() { } public void Hold() { } public void LetGo(bool send) { } }
