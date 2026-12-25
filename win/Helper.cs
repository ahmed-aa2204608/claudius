// "Claudius.exe helper": answers questions about the system, one JSON object a line over stdin and stdout.
// Question {"id":1,"ask":"idle"}, answer {"id":1,"ok":true,...} or {"id":1,"ok":false,"why":"..."}. Ends when stdin closes.
// With "watch" on, it also writes {"event":"used","pid":..,"exe":".."} when the person clicks, types or scrolls.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;
using static Claudius.Native;

namespace Claudius;

static class Helper {
  static readonly object outLock = new();
  static readonly Stream stdout = Console.OpenStandardOutput();
  static void Say(JsonObject o) { var b = Encoding.UTF8.GetBytes(o.ToJsonString() + "\n"); lock (outLock) { stdout.Write(b); stdout.Flush(); } }

  // The last real key, click or wheel, as a tick count. Raw input sees only real devices; until the first one comes, Windows' own count is used.
  static long lastReal = -1; static volatile bool watching; static Input input;
  static readonly List<IntPtr> jobs = new();       // kept open until the helper ends: closing them ends what they hold

  public static int Run() {
    input = new Input(); input.Start();
    var reader = new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)); string line;
    while ((line = reader.ReadLine()) != null) {
      if (line.Trim().Length == 0) continue; JsonObject q; JsonNode id = null;
      try { q = JsonNode.Parse(line) as JsonObject ?? throw new Exception("not an object"); id = q["id"]?.DeepClone(); }
      catch (Exception e) { Say(new JsonObject { ["id"] = null, ["ok"] = false, ["why"] = $"not JSON: {e.Message}" }); continue; }
      var ask = q["ask"]?.GetValue<string>() ?? "";
      // Slow questions go on their own thread, so that "idle" and "front" never wait behind them.
      void Answer() {
        JsonObject r;
        try { r = Ask(ask, q) ?? new JsonObject(); r = Merge(new JsonObject { ["id"] = id?.DeepClone(), ["ok"] = true }, r); }
        catch (Exception e) { r = new JsonObject { ["id"] = id?.DeepClone(), ["ok"] = false, ["why"] = e.Message }; }
        Say(r);
      }
      if (ask is "apps" or "holders" or "shrink" or "launch" or "password" or "focus" or "volume" or "running") new Thread(Answer) { IsBackground = true }.Start(); else Answer();
    }
    return 0;
  }
  static JsonObject Merge(JsonObject a, JsonObject b) { foreach (var (k, v) in b.ToList()) { b.Remove(k); if (k is "id" or "ok" && v is null) continue; a[k] = v; } return a; }
  static string S(JsonObject q, string k) => q[k]?.GetValue<string>();
  static int? I(JsonObject q, string k) { var n = q[k]; if (n is null) return null; return n.GetValueKind() == JsonValueKind.Number ? (int)Math.Round(n.GetValue<double>()) : int.Parse(n.GetValue<string>()); }
  static bool? B(JsonObject q, string k) { var n = q[k]; if (n is null) return null; return n.GetValueKind() switch { JsonValueKind.True => true, JsonValueKind.False => false, _ => throw new Exception($"{k} must be true or false") }; }
  static string Exe(string path) => path is null ? null : Path.GetFileName(path);

  static JsonObject Ask(string ask, JsonObject q) {
    switch (ask) {
      case "idle": return new JsonObject { ["ms"] = Idle() };
      case "front": return Front();
      case "watch": { var on = B(q, "on") ?? throw new Exception("watch needs on"); watching = on; return new JsonObject { ["on"] = on }; }
      case "age": return new JsonObject { ["ms"] = Age((uint)(I(q, "pid") ?? throw new Exception("age needs pid"))) };
      case "password": return Password();
      case "focus": return Focus();
      case "holders": return new JsonObject { ["list"] = Holders(S(q, "path") ?? throw new Exception("holders needs path")) };
      case "port": return Port(I(q, "port") ?? throw new Exception("port needs port"));
      case "places": return Places();
      case "apps": return new JsonObject { ["list"] = Apps() };
      case "running": return new JsonObject { ["list"] = Running() };
      // The app's AppUserModelID comes as "app". "id" is the question's own number, so it counts only when it is text.
      case "launch": return Launch(S(q, "app") ?? (q["id"]?.GetValueKind() == JsonValueKind.String ? S(q, "id") : null), S(q, "path"));
      case "browser": return Browser();
      case "shrink": return Shrink(S(q, "from"), S(q, "to"), I(q, "width") ?? throw new Exception("shrink needs width"), S(q, "kind") ?? "png", I(q, "quality") ?? 80);
      case "replace": { var at = S(q, "at") ?? throw new Exception("replace needs at"); var from = S(q, "from") ?? throw new Exception("replace needs from");
        if (!ReplaceFile(at, from, null, 0x2 /* ignore merge errors */, IntPtr.Zero, IntPtr.Zero)) throw new Exception($"ReplaceFile failed: {new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()).Message}"); return null; }
      case "volume": return Volume.Ask(I(q, "level"), B(q, "mute"));
      case "hold": return Hold((uint)(I(q, "pid") ?? throw new Exception("hold needs pid")), B(q, "children") ?? true);
      case "open": return Open(S(q, "url") ?? throw new Exception("open needs url"));
      case "": throw new Exception("no ask");
      default: throw new Exception($"unknown ask: {ask}");
    }
  }

  static long Idle() {
    var now = (long)GetTickCount64(); var real = Interlocked.Read(ref lastReal);
    if (real >= 0) return Math.Max(0, now - real);
    var i = new LASTINPUTINFO { cbSize = (uint)Marshal.SizeOf<LASTINPUTINFO>() }; GetLastInputInfo(ref i);
    return Math.Max(0, (long)unchecked(GetTickCount() - i.dwTime));
  }
  internal static void Used(bool fromDevice) {
    if (!fromDevice) return; Interlocked.Exchange(ref lastReal, (long)GetTickCount64());
    if (!watching) return; var pid = PidOf(GetForegroundWindow()); var now = Environment.TickCount64;
    // A flood of keys becomes one line per program every 250 ms: enough to know who was used.
    lock (outLock) { if (pid == lastPid && now - lastSaid < 250) return; lastPid = pid; lastSaid = now; }
    Say(new JsonObject { ["event"] = "used", ["pid"] = pid, ["exe"] = Exe(ProcessPath(pid)) });
  }
  static uint lastPid; static long lastSaid;

  static JsonObject Front() {
    var h = GetForegroundWindow(); if (h == IntPtr.Zero) throw new Exception("no window is in front");
    var pid = PidOf(h); var p = ProcessPath(pid);
    return new JsonObject { ["pid"] = pid, ["hwnd"] = (long)h, ["exe"] = Exe(p), ["path"] = p, ["title"] = Title(h) };
  }
  static long Age(uint pid) {
    var h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid); if (h == IntPtr.Zero) throw new Exception($"no program with pid {pid}");
    try { if (!GetProcessTimes(h, out var made, out _, out _, out _)) throw new Exception("its start time is not readable"); return (long)(DateTime.UtcNow - DateTime.FromFileTimeUtc(made)).TotalMilliseconds; } finally { CloseHandle(h); }
  }
  static JsonObject Password() {
    var e = System.Windows.Automation.AutomationElement.FocusedElement; if (e is null) return new JsonObject { ["on"] = false, ["pid"] = null };
    bool on; int pid; try { on = e.Current.IsPassword; pid = e.Current.ProcessId; } catch (System.Windows.Automation.ElementNotAvailableException) { return new JsonObject { ["on"] = false, ["pid"] = null }; }
    return new JsonObject { ["on"] = on, ["pid"] = pid };
  }
  // The element that has the keyboard, by UI Automation. Its value only when it is not a password.
  static JsonObject Focus() {
    var e = System.Windows.Automation.AutomationElement.FocusedElement; if (e is null) throw new Exception("nothing has the focus");
    try {
      var c = e.Current; var r = c.BoundingRectangle; string value = null;
      if (!c.IsPassword && e.TryGetCurrentPattern(System.Windows.Automation.ValuePattern.Pattern, out var v)) { value = ((System.Windows.Automation.ValuePattern)v).Current.Value; if (value?.Length > 2000) value = value[..2000]; }
      var h = (IntPtr)c.NativeWindowHandle; if (h == IntPtr.Zero) h = GetForegroundWindow(); var top = GetAncestor(h, 2 /* GA_ROOT */);
      return new JsonObject { ["pid"] = c.ProcessId, ["hwnd"] = (long)(top == IntPtr.Zero ? h : top), ["role"] = c.ControlType?.ProgrammaticName?.Replace("ControlType.", "").ToLowerInvariant(), ["name"] = c.Name, ["value"] = value,
        ["rect"] = r.IsEmpty || double.IsInfinity(r.Width) ? null : new JsonArray((int)Math.Round(r.X), (int)Math.Round(r.Y), (int)Math.Round(r.Width), (int)Math.Round(r.Height)), ["password"] = c.IsPassword };
    } catch (System.Windows.Automation.ElementNotAvailableException) { throw new Exception("the focused element went away"); }
  }
  [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr h, uint flags);
  // The command line of a program, which Windows gives since 8.1 without reading its memory.
  [DllImport("ntdll.dll")] static extern int NtQueryInformationProcess(IntPtr h, int cls, IntPtr info, int size, out int need);
  internal static string CommandLine(uint pid) {
    var h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid); if (h == IntPtr.Zero) return null;
    try {
      NtQueryInformationProcess(h, 60, IntPtr.Zero, 0, out var need); if (need <= 0 || need > 1 << 20) return null; var b = Marshal.AllocHGlobal(need);
      try { if (NtQueryInformationProcess(h, 60, b, need, out _) != 0) return null; var len = Marshal.ReadInt16(b); var at = Marshal.ReadIntPtr(b, IntPtr.Size); return Marshal.PtrToStringUni(at, len / 2); } finally { Marshal.FreeHGlobal(b); }
    } finally { CloseHandle(h); }
  }

  static JsonArray Holders(string path) {
    path = Path.GetFullPath(path); if (!File.Exists(path) && !Directory.Exists(path)) throw new Exception("there is no such file");
    if (RmStartSession(out var s, 0, new StringBuilder(64)) != 0) throw new Exception("Restart Manager did not start");
    try {
      if (RmRegisterResources(s, 1, new[] { path }, 0, null, 0, null) is var r && r != 0) throw new Exception($"Restart Manager: {r}");
      uint count = 0, reasons = 0; var e = RmGetList(s, out var need, ref count, null, ref reasons); var list = new JsonArray(); if (e == 0) return list;
      if (e != 234) throw new Exception($"Restart Manager: {e}");
      var all = new RM_PROCESS_INFO[need]; count = need; e = RmGetList(s, out need, ref count, all, ref reasons); if (e != 0) throw new Exception($"Restart Manager: {e}");
      foreach (var p in all.Take((int)count)) list.Add(new JsonObject { ["pid"] = p.Process.dwProcessId, ["exe"] = Exe(ProcessPath((uint)p.Process.dwProcessId)), ["name"] = p.strAppName });
      return list;
    } finally { RmEndSession(s); }
  }
  static JsonObject Port(int port) {
    foreach (var af in new[] { AF_INET, AF_INET6 }) {
      int size = 0; GetExtendedTcpTable(IntPtr.Zero, ref size, false, af, TCP_TABLE_OWNER_PID_LISTENER, 0); var buf = Marshal.AllocHGlobal(size);
      try {
        if (GetExtendedTcpTable(buf, ref size, false, af, TCP_TABLE_OWNER_PID_LISTENER, 0) != 0) continue;
        int n = Marshal.ReadInt32(buf), row = af == AF_INET ? 24 : 56, portAt = af == AF_INET ? 8 : 20, pidAt = af == AF_INET ? 20 : 52;
        for (int i = 0; i < n; i++) {
          var at = buf + 4 + i * row; var raw = (uint)Marshal.ReadInt32(at + portAt); var p = (int)(((raw & 0xFF) << 8) | ((raw >> 8) & 0xFF));
          if (p != port) continue; var pid = (uint)Marshal.ReadInt32(at + pidAt); var path = ProcessPath(pid);
          return new JsonObject { ["pid"] = pid, ["exe"] = Exe(path) ?? (pid == 4 ? "System" : null), ["path"] = path };
        }
      } finally { Marshal.FreeHGlobal(buf); }
    }
    throw new Exception($"nothing listens on port {port}");
  }
  static JsonObject Places() {
    string K(string g) => KnownFolder(new Guid(g));
    var one = new List<string>();
    foreach (var v in new[] { "OneDrive", "OneDriveConsumer", "OneDriveCommercial" }) if (Environment.GetEnvironmentVariable(v) is { Length: > 0 } d) one.Add(d);
    try { using var acc = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\OneDrive\Accounts"); foreach (var n in acc?.GetSubKeyNames() ?? Array.Empty<string>()) if (acc.OpenSubKey(n)?.GetValue("UserFolder") is string d && d.Length > 0) one.Add(d); } catch { }
    var od = new JsonArray(); foreach (var d in one.Select(d => d.TrimEnd('\\')).Distinct(StringComparer.OrdinalIgnoreCase).Where(Directory.Exists)) od.Add(d);
    return new JsonObject {
      ["home"] = K("5E6C858F-0E22-4760-9AFE-EA3317B67173"), ["desktop"] = K("B4BFCC3A-DB2C-424C-B029-7FE99A87C641"), ["documents"] = K("FDD39AD0-238F-46AF-ADB4-6C85480369C7"),
      ["downloads"] = K("374DE290-123F-4565-9164-39C4925E467B"), ["pictures"] = K("33E28130-4E1E-4676-835A-98395C3BC3BB"), ["music"] = K("4BD8D571-6D19-48D3-BE97-422220080E43"),
      ["videos"] = K("18989B1D-99B5-455B-841C-AB7C74E4DDFC"), ["onedrive"] = od };
  }

  // The Apps folder lists what the Start menu lists, with the AppUserModelID as each one's name for the shell.
  static readonly Dictionary<string, string> FOLDERS = new(StringComparer.OrdinalIgnoreCase) {
    ["{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}"] = Environment.GetFolderPath(Environment.SpecialFolder.System), ["{6D809377-6AF0-444B-8957-A3773F02200E}"] = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles),
    ["{7C5A40EF-A0FB-4BFC-874A-C0F2E0B9FA8E}"] = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), ["{F38BF404-1D43-42F2-9305-67DE0B28FC23}"] = Environment.GetFolderPath(Environment.SpecialFolder.Windows),
    ["{D65231B0-B2F1-4857-A4CE-A8E7C6EA7D27}"] = Environment.GetFolderPath(Environment.SpecialFolder.SystemX86), ["{F1B32785-6FBA-4FCF-9D55-7B8E7F157091}"] = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
    ["{905e63b6-c1bf-494e-b29c-65b732d3d21a}"] = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), ["{6365D5A7-0F0D-45E5-87F6-0DA56B6A4F7D}"] = Environment.GetFolderPath(Environment.SpecialFolder.CommonProgramFiles),
    ["{5CD7AEE2-2219-4A67-B85D-6C9CE15660CB}"] = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs") };
  static string WherePath(string id) {
    if (id.Length > 38 && id[0] == '{' && id[37] == '}' && FOLDERS.TryGetValue(id[..38], out var root)) { var p = Path.Combine(root, id[39..]); return File.Exists(p) ? p : null; }
    return File.Exists(id) ? id : null;
  }
  static JsonArray Apps() {
    var list = new JsonArray(); Exception fault = null;
    var t = new Thread(() => {
      try {
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("Shell.Application")); dynamic folder = shell.NameSpace("shell:AppsFolder");
        foreach (dynamic item in folder.Items()) { string name = item.Name, id = item.Path; if (string.IsNullOrEmpty(id)) continue; list.Add(new JsonObject { ["name"] = name, ["id"] = id, ["path"] = WherePath(id) }); }
      } catch (Exception e) { fault = e; }
    }); t.SetApartmentState(ApartmentState.STA); t.Start(); t.Join();
    if (fault != null) throw new Exception($"the Apps folder is not readable: {fault.Message}"); return list;
  }
  static JsonArray Running() {
    var seen = new HashSet<uint>(); var list = new JsonArray();
    EnumWindows((h, _) => {
      if (!IsWindowVisible(h) || GetWindow(h, 4 /* GW_OWNER */) != IntPtr.Zero || GetWindowTextLength(h) == 0) return true;
      if ((GetWindowLong(h, -20) & 0x80 /* WS_EX_TOOLWINDOW */) != 0) return true; if (Cloaked(h)) return true;
      var pid = PidOf(h); if (!seen.Add(pid)) return true; var path = ProcessPath(pid); string name = null;
      try { if (path != null) name = FileVersionInfo.GetVersionInfo(path).FileDescription; } catch { }
      var o = new JsonObject { ["pid"] = pid, ["exe"] = Exe(path), ["path"] = path, ["name"] = string.IsNullOrWhiteSpace(name) ? Path.GetFileNameWithoutExtension(path ?? "") : name.Trim() };
      if (CommandLine(pid)?.Contains("--user-data-dir", StringComparison.OrdinalIgnoreCase) == true) o["own"] = true;        // a browser with a profile of its own, such as Claudius's
      list.Add(o);
      return true;
    }, IntPtr.Zero);
    return list;
  }
  delegate bool EachWindow(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EachWindow f, IntPtr l);
  [DllImport("dwmapi.dll")] static extern int DwmGetWindowAttribute(IntPtr h, int a, out int v, int size);
  static bool Cloaked(IntPtr h) => DwmGetWindowAttribute(h, 14 /* DWMWA_CLOAKED */, out var c, 4) == 0 && c != 0;

  static JsonObject Launch(string id, string path) {
    if (id is null && path is null) throw new Exception("launch needs app or path");
    var file = id != null ? $"shell:AppsFolder\\{id}" : Path.GetFullPath(path); if (id is null && !File.Exists(file)) throw new Exception("there is no such program");
    var i = new SHELLEXECUTEINFO { cbSize = Marshal.SizeOf<SHELLEXECUTEINFO>(), fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC, lpVerb = "open", lpFile = file, nShow = SW_SHOWNOACTIVATE };
    if (!ShellExecuteEx(ref i)) throw new Exception($"it did not start: {new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()).Message}");
    uint pid = 0; if (i.hProcess != IntPtr.Zero) { pid = GetProcessId(i.hProcess); CloseHandle(i.hProcess); }
    return new JsonObject { ["pid"] = pid == 0 ? null : pid };
  }
  static JsonObject Browser() {
    string Q(uint what) { uint n = 1024; var s = new StringBuilder((int)n); return AssocQueryString(ASSOCF_IS_PROTOCOL, what, "https", "open", s, ref n) == 0 ? s.ToString() : null; }
    var path = Q(ASSOCSTR_EXECUTABLE) ?? throw new Exception("no browser is set for https"); var name = Q(ASSOCSTR_FRIENDLYAPPNAME);
    return new JsonObject { ["exe"] = Exe(path), ["path"] = path, ["name"] = name ?? Path.GetFileNameWithoutExtension(path) };
  }
  static JsonObject Shrink(string from, string to, int width, string kind, int quality) {
    if (from is null || to is null) throw new Exception("shrink needs from and to"); if (kind is not ("png" or "jpeg")) throw new Exception("kind is png or jpeg"); if (width < 1) throw new Exception("width must be at least 1");
    using var src = Image.FromFile(from); var w = Math.Min(width, src.Width); var h = Math.Max(1, (int)Math.Round(src.Height * (double)w / src.Width));
    using var bmp = new Bitmap(w, h, kind == "png" ? PixelFormat.Format32bppArgb : PixelFormat.Format24bppRgb);
    using (var g = Graphics.FromImage(bmp)) { g.InterpolationMode = InterpolationMode.HighQualityBicubic; g.PixelOffsetMode = PixelOffsetMode.HighQuality; g.CompositingQuality = CompositingQuality.HighQuality; if (kind == "jpeg") g.Clear(Color.White); using var a = new ImageAttributes(); a.SetWrapMode(WrapMode.TileFlipXY); g.DrawImage(src, new Rectangle(0, 0, w, h), 0, 0, src.Width, src.Height, GraphicsUnit.Pixel, a); }
    var tmp = to + ".part";
    if (kind == "png") bmp.Save(tmp, ImageFormat.Png);
    else { var codec = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid); using var p = new EncoderParameters(1); p.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, (long)Math.Clamp(quality, 1, 100)); bmp.Save(tmp, codec, p); }
    File.Move(tmp, to, true); return new JsonObject { ["w"] = w, ["h"] = h };
  }
  static JsonObject Hold(uint pid, bool children) {
    var job = CreateJobObject(IntPtr.Zero, null); if (job == IntPtr.Zero) throw new Exception("no job could be made");
    var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION(); info.Basic.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | (children ? 0 : JOB_OBJECT_LIMIT_SILENT_BREAKAWAY_OK);
    if (!SetInformationJobObject(job, 9, ref info, (uint)Marshal.SizeOf<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>())) { CloseHandle(job); throw new Exception("the job could not be set up"); }
    var p = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, false, pid); if (p == IntPtr.Zero) { CloseHandle(job); throw new Exception($"no program with pid {pid} that may be held"); }
    try { if (!AssignProcessToJobObject(job, p)) { CloseHandle(job); throw new Exception($"it could not be held: {new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()).Message}"); } } finally { CloseHandle(p); }
    lock (jobs) jobs.Add(job); return new JsonObject { ["pid"] = pid, ["children"] = children };
  }
  static JsonObject Open(string url) {
    if (!Uri.TryCreate(url, UriKind.Absolute, out var u)) throw new Exception("not an address");
    if (u.Scheme is not ("http" or "https" or "mailto" or "ms-settings")) throw new Exception($"{u.Scheme}: is not opened");
    var i = new SHELLEXECUTEINFO { cbSize = Marshal.SizeOf<SHELLEXECUTEINFO>(), fMask = SEE_MASK_FLAG_NO_UI | SEE_MASK_NOASYNC, lpVerb = "open", lpFile = u.AbsoluteUri, nShow = SW_SHOWNORMAL };
    if (!ShellExecuteEx(ref i)) throw new Exception($"it did not open: {new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()).Message}");
    return null;
  }

  // A window of its own that hears raw input from the keyboard and the mouse, also when another program is in front.
  sealed class Input : NativeWindow {
    public void Start() { var ready = new ManualResetEventSlim(); var t = new Thread(() => { CreateHandle(new CreateParams { Parent = (IntPtr)(-3) /* message only */ });
      var d = new[] { new RAWINPUTDEVICE { usUsagePage = 1, usUsage = 2, dwFlags = RIDEV_INPUTSINK, hwndTarget = Handle }, new RAWINPUTDEVICE { usUsagePage = 1, usUsage = 6, dwFlags = RIDEV_INPUTSINK, hwndTarget = Handle } };
      RegisterRawInputDevices(d, 2, (uint)Marshal.SizeOf<RAWINPUTDEVICE>()); ready.Set(); Application.Run(); }) { IsBackground = true, Name = "raw input" };
      t.SetApartmentState(ApartmentState.STA); t.Start(); ready.Wait(3000); }
    protected override void WndProc(ref Message m) {
      if (m.Msg == WM_INPUT) {
        uint size = 0, head = (uint)Marshal.SizeOf<RAWINPUTHEADER>(); GetRawInputData(m.LParam, RID_INPUT, IntPtr.Zero, ref size, head);
        if (size > 0 && size < 4096) { var buf = Marshal.AllocHGlobal((int)size); try { if (GetRawInputData(m.LParam, RID_INPUT, buf, ref size, head) == size) {
          var h = Marshal.PtrToStructure<RAWINPUTHEADER>(buf); var body = buf + (int)head; bool real = h.hDevice != IntPtr.Zero, used = false;
          if (h.dwType == RIM_TYPEKEYBOARD) { var k = Marshal.PtrToStructure<RAWKEYBOARD>(body); used = (k.Flags & 1) == 0; }        // a key goes down
          else if (h.dwType == RIM_TYPEMOUSE) { var ms = Marshal.PtrToStructure<RAWMOUSE>(body); used = (ms.usButtonFlags & 0x0D55) != 0; }        // a button goes down, or a wheel turns: not moving
          if (used) Used(real);
        } } finally { Marshal.FreeHGlobal(buf); } }
      }
      base.WndProc(ref m);
    }
  }
}

// The loudness of the default output device, through Core Audio.
static class Volume {
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class MMDeviceEnumerator { }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDeviceEnumerator { int EnumAudioEndpoints(int flow, int mask, out IntPtr devices); int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device); }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IMMDevice { int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IAudioEndpointVolume {
    int RegisterControlChangeNotify(IntPtr p); int UnregisterControlChangeNotify(IntPtr p); int GetChannelCount(out uint n); int SetMasterVolumeLevel(float db, ref Guid ctx); int SetMasterVolumeLevelScalar(float level, ref Guid ctx);
    int GetMasterVolumeLevel(out float db); int GetMasterVolumeLevelScalar(out float level); int SetChannelVolumeLevel(uint c, float db, ref Guid ctx); int SetChannelVolumeLevelScalar(uint c, float l, ref Guid ctx);
    int GetChannelVolumeLevel(uint c, out float db); int GetChannelVolumeLevelScalar(uint c, out float l); int SetMute([MarshalAs(UnmanagedType.Bool)] bool mute, ref Guid ctx); int GetMute([MarshalAs(UnmanagedType.Bool)] out bool mute); }
  public static JsonObject Ask(int? level, bool? mute) {
    var e = (IMMDeviceEnumerator)new MMDeviceEnumerator(); if (e.GetDefaultAudioEndpoint(0, 1, out var dev) != 0 || dev is null) throw new Exception("there is no sound output");
    var iid = typeof(IAudioEndpointVolume).GUID; Marshal.ThrowExceptionForHR(dev.Activate(ref iid, 23, IntPtr.Zero, out var o)); var v = (IAudioEndpointVolume)o; var none = Guid.Empty;
    if (level is int l) Marshal.ThrowExceptionForHR(v.SetMasterVolumeLevelScalar(Math.Clamp(l, 0, 100) / 100f, ref none));
    if (mute is bool m) Marshal.ThrowExceptionForHR(v.SetMute(m, ref none));
    v.GetMasterVolumeLevelScalar(out var now); v.GetMute(out var muted);
    return new JsonObject { ["level"] = (int)Math.Round(now * 100), ["mute"] = muted };
  }
}
