// Claudius.exe          the bar (one copy only: a second start shows the first one)
// Claudius.exe helper   questions about the system over stdin and stdout (Helper.cs)
// Claudius.exe quit     closes a running bar politely
using System;
using System.Threading;
using System.Windows.Forms;

namespace Claudius;

static class Program {
  public const string MUTEX = @"Local\Claudius.Bar", SHOW = "Claudius.Show", QUIT = "Claudius.Quit";
  [STAThread] static int Main(string[] args) {
    var what = args.Length > 0 ? args[0] : "";
    if (what == "helper") return Helper.Run();
    if (what == "quit") return Signal(QUIT) ? 0 : 1;
    using var one = new Mutex(true, MUTEX, out var first);
    if (!first) { Signal(SHOW); return 0; }
    ApplicationConfiguration.Initialize();
    return Shell.Run(args);
  }
  // Tells the running bar something through a named event. False when no bar runs.
  static bool Signal(string name) { try { using var e = EventWaitHandle.OpenExisting($@"Local\{name}"); e.Set(); return true; } catch (WaitHandleCannotBeOpenedException) { return false; } }
}
