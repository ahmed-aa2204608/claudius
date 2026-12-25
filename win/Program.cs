// Claudius.exe          the bar (one copy only: a second start shows the first one)
// Claudius.exe helper   questions about the system over stdin and stdout (Helper.cs)
// Claudius.exe eartest a sound file instead of the microphone (voice/EarTest.cs)
// Claudius.exe quit     closes a running bar politely
using System;
using System.Linq;
using System.Threading;
using System.Windows.Forms;

namespace Claudius;

static class Program {
  public const string MUTEX = @"Local\Claudius.Bar", SHOW = "Claudius.Show", QUIT = "Claudius.Quit";
  [STAThread] static int Main(string[] args) {
    var what = args.Length > 0 ? args[0] : "";
    if (what == "helper") return Helper.Run();
    if (what == "eartest") return EarTest.Run(args[1..]);
    if (what == "quit") return Quit();
    using var one = new Mutex(true, MUTEX, out var first);
    if (!first) { Signal(SHOW); return 0; }
    ApplicationConfiguration.Initialize();
    return Shell.Run(args);
  }
  // Asks the bar to end and returns only when its program has ended. 1 when no bar runs, 2 when it did not end in 10 s.
  static int Quit() {
    var me = Environment.ProcessId; var bars = System.Diagnostics.Process.GetProcessesByName("Claudius").Where(p => p.Id != me && Helper.CommandLine((uint)p.Id) is string c && !c.TrimEnd().EndsWith(" helper", StringComparison.OrdinalIgnoreCase)).ToList();
    if (!Signal(QUIT)) return 1;
    var end = DateTime.UtcNow.AddSeconds(10); foreach (var b in bars) { var left = (int)(end - DateTime.UtcNow).TotalMilliseconds; if (left <= 0 || !b.WaitForExit(left)) return 2; }
    return 0;
  }
  // Tells the running bar something through a named event. False when no bar runs.
  static bool Signal(string name) { try { using var e = EventWaitHandle.OpenExisting($@"Local\{name}"); e.Set(); return true; } catch (WaitHandleCannotBeOpenedException) { return false; } }
}
