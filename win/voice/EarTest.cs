// Claudius.exe eartest <file.wav> [language] [hold]: a file instead of the microphone, at the speed of speaking. It prints what the
// page would be told, with the seconds. No microphone, no window, nothing is changed on the PC.
// Claudius.exe eartest get: downloads the voice, as the button in the bar does.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Threading;

namespace Claudius;

public static class EarTest
{
    [DllImport("kernel32.dll")] private static extern bool AttachConsole(int pid);

    // args: what stands after “eartest”. 0: words were heard (or the voice is here), 1: not, 2: it could not begin.
    public static int Run(string[] args)
    {
        AttachConsole(-1);        // a window program has no console of its own, so it takes that of the terminal
        var o = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)) { AutoFlush = true }; var clock = Stopwatch.StartNew(); var door = new object();
        var how = new JsonSerializerOptions { Encoder = JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
        void Say(string s) { lock (door) o.WriteLine($"{clock.Elapsed.TotalSeconds,8:0.000}  {s}"); }
        using var over = new ManualResetEventSlim(); var good = false; Ear? ear = null;
        void Js(string f, object?[] a)
        {
            var m = a.Length > 0 ? a[0] as Dictionary<string, object?> : null; if (m != null && m.Count <= 2 && m.ContainsKey("level")) return;
            Say($"{f} {JsonSerializer.Serialize(a, how)}");
            if (f == "voice" && m?["state"] is string s && s is not ("getting" or "unpacking")) { good = s == "here"; over.Set(); }
            if (f == "heard" && m != null && m.ContainsKey("done")) { if (m["text"] is string { Length: > 0 }) good = true; if (!m.ContainsKey("more")) over.Set(); }
        }
        if (args.Length == 0) { Say("eartest <file.wav> [language] [hold]   or   eartest get"); return 2; }
        if (args[0] == "get") { if (new Model(Ear.Home).Here) { Say("the voice is here already"); return 0; } ear = new Ear(Js); ear.Fetch(); over.Wait(); ear.Dispose(); return good ? 0 : 1; }
        float[] sound; try { sound = Wav(args[0]); } catch (Exception e) { Say($"cannot read this file: {e.Message}"); return 2; }
        var hold = args.Skip(1).Contains("hold"); var language = args.Skip(1).FirstOrDefault(x => x != "hold") ?? ""; var length = sound.Length / (double)Mic.Rate;
        Say($"{length:0.0} s of sound, language {(Model.Known(language) is { Length: > 0 } l ? l : "found by itself")}, {(hold ? "with the key held" : "open microphone")}");
        using var ended = new ManualResetEventSlim();
        ear = new Ear(Js, null, (give, ready, _) => new Player(sound, give, ready, () => { Say("(the file is over)"); ended.Set(); })); if (language != "") ear.Speech(language);
        if (hold) { ear.Press(); Thread.Sleep(400); ear.Hold(); if (WaitHandle.WaitAny(new[] { ended.WaitHandle, over.WaitHandle }) == 0) ear.LetGo(true); }
        else { ear.Start(); if (WaitHandle.WaitAny(new[] { ended.WaitHandle, over.WaitHandle }) == 0 && !over.Wait(9000)) ear.Finish(true); }        // long enough for the longest patience
        var came = over.Wait(40_000); if (!came) Say("no end came"); ear.Dispose();
        using var me = Process.GetCurrentProcess(); Say($"most memory {me.PeakWorkingSet64 >> 20} MB, processor {me.TotalProcessorTime.TotalSeconds:0.0} s"); return came && good ? 0 : 1;
    }

    // The file in pieces of 50 ms, each when it would have been spoken. After it comes silence, as in a quiet room.
    private sealed class Player : IDisposable
    {
        private volatile bool stop;
        public Player(float[] sound, Action<float[]> give, Action ready, Action over) => new Thread(() =>
        {
            ready(); var clock = Stopwatch.StartNew(); var told = false;
            for (var at = 0; !stop; at += Mic.Piece)
            {
                var wait = (at + Mic.Piece) * 1000L / Mic.Rate - clock.ElapsedMilliseconds; if (wait > 0) Thread.Sleep((int)wait);
                var b = new float[Mic.Piece]; if (at < sound.Length) Array.Copy(sound, at, b, 0, Math.Min(b.Length, sound.Length - at)); else if (!told) { told = true; over(); }
                give(b);
            }
        }) { IsBackground = true, Name = "file" }.Start();
        public void Dispose() => stop = true;
    }

    // Whole numbers of 16 bits or floating point numbers of 32, any rate, any number of channels (the first one counts).
    private static float[] Wav(string file)
    {
        using var r = new BinaryReader(File.OpenRead(file)); string Four() => Encoding.ASCII.GetString(r.ReadBytes(4));
        if (Four() != "RIFF") throw new InvalidDataException("not a WAV file"); r.ReadInt32(); if (Four() != "WAVE") throw new InvalidDataException("not a WAV file");
        int kind = 0, channels = 0, rate = 0, bits = 0;
        while (r.BaseStream.Position + 8 <= r.BaseStream.Length)
        {
            var name = Four(); long size = r.ReadUInt32(), next = r.BaseStream.Position + size + (size & 1);
            if (name == "fmt ") { kind = r.ReadUInt16(); channels = r.ReadUInt16(); rate = r.ReadInt32(); r.ReadInt32(); r.ReadUInt16(); bits = r.ReadUInt16(); if (kind == 0xFFFE && size >= 26) { r.ReadBytes(8); kind = r.ReadUInt16(); } }
            else if (name == "data")
            {
                if (channels < 1 || rate < 1 || !(kind == 1 && bits == 16 || kind == 3 && bits == 32)) throw new InvalidDataException("only 16-bit whole or 32-bit floating point numbers");
                var data = r.ReadBytes((int)Math.Min(size, r.BaseStream.Length - r.BaseStream.Position)); int step = bits / 8 * channels, n = data.Length / step; var x = new float[n];
                for (var i = 0; i < n; i++) x[i] = kind == 1 ? BitConverter.ToInt16(data, i * step) / 32768f : BitConverter.ToSingle(data, i * step);
                if (rate == Mic.Rate || n == 0) return x;
                var y = new float[(int)((long)n * Mic.Rate / rate)]; for (var i = 0; i < y.Length; i++) { var p = (double)i * rate / Mic.Rate; var k = (int)p; var z = Math.Min(k + 1, n - 1); y[i] = (float)(x[k] + (x[z] - x[k]) * (p - k)); } return y;        // plain, good enough for a test
            }
            r.BaseStream.Position = next;
        }
        throw new InvalidDataException("no sound in it");
    }
}
