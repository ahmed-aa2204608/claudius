// The bar. Filled in by step 3; for now it only keeps the single copy and listens for quit and show.
using System;
using System.Threading;
using System.Windows.Forms;

namespace Claudius;

static partial class Shell {
  public static int Run(string[] args) {
    using var quit = new EventWaitHandle(false, EventResetMode.AutoReset, $@"Local\{Program.QUIT}");
    using var show = new EventWaitHandle(false, EventResetMode.AutoReset, $@"Local\{Program.SHOW}");
    var ctx = new ApplicationContext();
    ThreadPool.RegisterWaitForSingleObject(quit, (_, _) => ctx.ExitThread(), null, -1, true);
    Application.Run(ctx); return 0;
  }
}
