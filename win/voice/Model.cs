// The speech model: getting it, loading it, and turning sound into words. Everything stays on this PC.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Formats.Tar;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using ICSharpCode.SharpZipLib.BZip2;
using SherpaOnnx;

namespace Claudius;

// NVIDIA Nemotron 3.5 streaming, pieces of 560 ms, as measured in the trials. One recogniser, on one thread of its own.
internal sealed class Model
{
    private const string Name = "sherpa-onnx-nemotron-3.5-asr-streaming-0.6b-560ms-int8-2026-06-11", From = "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/" + Name + ".tar.bz2";
    private const string Sha = "c6bf5e0df765f9d5b43bc9e0536d4b4b3e7d40bdf5ecf13e45f134c51c05ae3a"; private const long Size = 475_271_763, Room = 1_600_000_000;
    private static readonly string[] Parts = { "tokens.txt", "encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx" };
    private const int Idle = 10 * 60 * 1000;

    // What the model writes down well (its first two groups). Others are left to it to find out.
    public static readonly string[] Languages = { "en-US", "en-GB", "ar", "de-DE", "es-ES", "es-US", "fr-FR", "fr-CA", "it-IT", "pt-BR", "pt-PT", "nl-NL", "tr-TR", "ru-RU", "hi-IN", "ja-JP", "ko-KR", "vi-VN", "uk-UA", "pl-PL", "sv-SE", "cs-CZ", "nb-NO", "da-DK", "bg-BG", "fi-FI", "hr-HR", "sk-SK", "zh-CN", "hu-HU", "ro-RO", "et-EE" };
    // “en-AU” becomes “en”, which the model knows. Empty: it finds the language by itself.
    public static string Known(string? id)
    {
        if (string.IsNullOrWhiteSpace(id)) return "";
        if (Languages.FirstOrDefault(l => l.Equals(id, StringComparison.OrdinalIgnoreCase)) is { } same) return same;
        var two = id.Split('-', '_')[0].ToLowerInvariant(); return Languages.Any(l => l.Split('-')[0] == two) ? two : "";
    }

    private readonly string home, folder; private readonly bool given;
    private readonly BlockingCollection<Action> jobs = new(); private OnlineRecognizer? recogniser; private long used; internal int Streams;        // the last three: only on the thread of the model
    public Model(string home)
    {
        this.home = Path.Combine(home, "voice"); var own = Environment.GetEnvironmentVariable("CLAUDIUS_VOICE"); given = !string.IsNullOrEmpty(own); folder = given ? Path.GetFullPath(own!) : Path.Combine(this.home, Name);
        new Thread(Work) { IsBackground = true, Name = "speech" }.Start();
    }
    // The folder gets its name only when all of it is there, so nothing half unpacked is ever used.
    public bool Here => Parts.All(p => File.Exists(Path.Combine(folder, p)));

    // ---- the thread of the model
    private void Work()
    {
        while (true)
        {
            if (jobs.TryTake(out var job, 30_000)) job();
            if (recogniser != null && Streams == 0 && Environment.TickCount64 - used > Idle) { recogniser.Dispose(); recogniser = null; }
        }
    }
    public Task<T> Do<T>(Func<T> f)
    {
        var t = new TaskCompletionSource<T>(TaskCreationOptions.RunContinuationsAsynchronously);
        jobs.Add(() => { try { t.SetResult(f()); } catch (Exception e) { t.SetException(e); } }); return t.Task;
    }
    // The model takes two to three seconds to load, so it is loaded as soon as somebody may be about to talk. What goes wrong here is said when they do.
    public void Warm() { if (Here) jobs.Add(() => { try { Reader(); } catch { } }); }
    internal OnlineRecognizer Reader()
    {
        used = Environment.TickCount64; if (recogniser != null) return recogniser;
        if (!Here) throw new FileNotFoundException("The voice is not here.");
        // A damaged file can end the whole program while it loads. So a note says that loading began, and if that note is still
        // there the next time, the files are looked through first.
        var note = Path.Combine(home, "loading"); if (!given) { if (File.Exists(note) && !Whole()) { Directory.Delete(folder, true); File.Delete(note); throw new FileNotFoundException("The voice was damaged."); } File.WriteAllText(note, ""); }
        var c = new OnlineRecognizerConfig(); c.FeatConfig.SampleRate = Mic.Rate; c.FeatConfig.FeatureDim = 80; c.DecodingMethod = "greedy_search"; c.EnableEndpoint = 0;
        c.ModelConfig.NumThreads = Environment.ProcessorCount < 8 ? 2 : 4; c.ModelConfig.Provider = "cpu"; c.ModelConfig.Debug = 0;
        // The package hands paths over in the PC's old character set, and sherpa-onnx reads them as UTF-8. With an accent or
        // an Arabic letter in the path, only bare file names are safe, seen from inside the folder.
        var inside = !folder.All(char.IsAscii) && GetACP() != 65001; var before = Environment.CurrentDirectory; string At(string p) => inside ? p : Path.Combine(folder, p);
        c.ModelConfig.Tokens = At(Parts[0]); c.ModelConfig.Transducer.Encoder = At(Parts[1]); c.ModelConfig.Transducer.Decoder = At(Parts[2]); c.ModelConfig.Transducer.Joiner = At(Parts[3]);
        try { if (inside) Environment.CurrentDirectory = folder; recogniser = new OnlineRecognizer(c); } finally { if (inside) Environment.CurrentDirectory = before; }
        if (!given) File.Delete(note); used = Environment.TickCount64; return recogniser;
    }
    [DllImport("kernel32.dll")] private static extern uint GetACP();

    // ---- getting it. say: getting (with the percent), unpacking, here, or what went wrong: net, broken, room.
    private static readonly HttpClient web = Web();
    private static HttpClient Web() { var w = new HttpClient { Timeout = Timeout.InfiniteTimeSpan }; w.DefaultRequestHeaders.UserAgent.ParseAdd("Claudius"); return w; }
    private static bool Full(Exception e) => e is IOException && (e.HResult & 0xffff) is 112 or 39;        // the disk is full

    public async Task Get(Action<string, int> say, CancellationToken stop)
    {
        var part = Path.Combine(home, Name + ".part");
        try
        {
            Directory.CreateDirectory(home); var have = File.Exists(part) ? new FileInfo(part).Length : 0;
            if (new DriveInfo(Path.GetPathRoot(Path.GetFullPath(home))!).AvailableFreeSpace < Room - have) { say("room", 0); return; }
            await Fetch(part, n => say("getting", n), stop).ConfigureAwait(false);
            say("unpacking", 100); await Task.Run(() => Unpack(part, stop), stop).ConfigureAwait(false);
            File.Delete(part); say("here", 100);
        }
        catch (OperationCanceledException) when (stop.IsCancellationRequested) { }        // what is there is kept for the next time
        catch (InvalidDataException) { try { File.Delete(part); } catch { } say("broken", 0); }
        catch (Exception e) { say(Full(e) ? "room" : "net", 0); }
    }

    // Goes on where it stopped. The checksum of the whole file decides at the end, so wrongly joined parts are noticed.
    private static async Task Fetch(string part, Action<int> percent, CancellationToken stop)
    {
        var buffer = new byte[1 << 17]; var told = -1;
        for (var failed = 0; ;)
        {
            stop.ThrowIfCancellationRequested(); var have = File.Exists(part) ? new FileInfo(part).Length : 0; if (have == Size) break; if (have > Size) { File.Delete(part); have = 0; }
            try
            {
                using var quiet = CancellationTokenSource.CreateLinkedTokenSource(stop); quiet.CancelAfter(60_000);        // a minute without anything counts as broken off
                using var ask = new HttpRequestMessage(HttpMethod.Get, From); if (have > 0) ask.Headers.Range = new RangeHeaderValue(have, null);
                using var r = await web.SendAsync(ask, HttpCompletionOption.ResponseHeadersRead, quiet.Token).ConfigureAwait(false); r.EnsureSuccessStatusCode();
                var on = r.StatusCode == HttpStatusCode.PartialContent && r.Content.Headers.ContentRange?.From == have; if (!on && r.StatusCode == HttpStatusCode.PartialContent) throw new HttpRequestException("another part"); if (!on) have = 0;
                await using var from = await r.Content.ReadAsStreamAsync(quiet.Token).ConfigureAwait(false); await using var to = new FileStream(part, on ? FileMode.Append : FileMode.Create, FileAccess.Write, FileShare.None);
                for (int n; (n = await from.ReadAsync(buffer, quiet.Token).ConfigureAwait(false)) > 0;)
                {
                    quiet.CancelAfter(60_000); if (have + n > Size) throw new InvalidDataException("too long");
                    await to.WriteAsync(buffer.AsMemory(0, n), stop).ConfigureAwait(false); have += n; failed = 0;
                    var p = (int)(have * 100 / Size); if (p != told) percent(told = p);
                }
                if (have < Size) throw new HttpRequestException("broken off");
            }
            catch (Exception e) when (e is HttpRequestException or IOException or OperationCanceledException && !stop.IsCancellationRequested && !Full(e) && ++failed < 6) { await Task.Delay(1000 << failed, stop).ConfigureAwait(false); }
        }
        await using var all = File.OpenRead(part); var sha = Convert.ToHexString(await SHA256.HashDataAsync(all, stop).ConfigureAwait(false));
        if (!sha.Equals(Sha, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("the checksum is different");
    }

    // Takes only plain files that lie directly in the one folder of the package. So nothing can land anywhere else.
    private void Unpack(string part, CancellationToken stop)
    {
        var made = folder + ".new"; if (Directory.Exists(made)) Directory.Delete(made, true); Directory.CreateDirectory(made);
        try
        {
            var sums = new List<string>(); long all = 0; var buffer = new byte[1 << 17];
            using (var file = new FileStream(part, FileMode.Open, FileAccess.Read, FileShare.Read, 1 << 20)) using (var bz = new BZip2InputStream(new OneWay(file))) using (var tar = new TarReader(bz))
                while (tar.GetNextEntry() is { } e)
                {
                    stop.ThrowIfCancellationRequested(); var at = Regex.Replace(e.Name, @"^\./", "").Split('/');
                    if (e.EntryType is not (TarEntryType.RegularFile or TarEntryType.V7RegularFile) || at.Length != 2 || at[0] != Name || !Regex.IsMatch(at[1], @"^[A-Za-z0-9_][A-Za-z0-9_.-]*[A-Za-z0-9_]$") || e.DataStream == null) continue;
                    using var sum = IncrementalHash.CreateHash(HashAlgorithmName.SHA256); using var to = new FileStream(Path.Combine(made, at[1]), FileMode.CreateNew, FileAccess.Write);
                    for (int n; (n = e.DataStream.Read(buffer, 0, buffer.Length)) > 0;) { stop.ThrowIfCancellationRequested(); if ((all += n) > 3_000_000_000) throw new InvalidDataException("too large"); to.Write(buffer, 0, n); sum.AppendData(buffer, 0, n); }
                    sums.Add($"{Convert.ToHexString(sum.GetHashAndReset())} {at[1]}");
                }
            if (!Parts.All(p => File.Exists(Path.Combine(made, p)))) throw new InvalidDataException("a part is missing");
            File.WriteAllLines(Path.Combine(made, "sums.txt"), sums);
            if (Directory.Exists(folder)) Directory.Delete(folder, true);
            for (var i = 0; ; i++) try { Directory.Move(made, folder); return; } catch (Exception e) when (e is IOException or UnauthorizedAccessException && i < 20) { Thread.Sleep(500); }        // a virus scanner may still be reading it
        }
        catch (Exception e)
        {
            try { Directory.Delete(made, true); } catch { }
            if (e is IOException or UnauthorizedAccessException or OperationCanceledException or InvalidDataException) throw;
            throw new InvalidDataException("cannot be unpacked", e);
        }
    }
    private bool Whole()
    {
        try
        {
            return File.ReadAllLines(Path.Combine(folder, "sums.txt")).All(l => { using var f = File.OpenRead(Path.Combine(folder, Path.GetFileName(l[65..]))); return Convert.ToHexString(SHA256.HashData(f)) == l[..64]; });
        }
        catch { return false; }
    }

    // SharpZipLib passes on “can be wound back” from the file, but its own stream cannot. TarReader would believe it.
    private sealed class OneWay(Stream s) : Stream
    {
        public override bool CanRead => true; public override bool CanSeek => false; public override bool CanWrite => false;
        public override long Length => throw new NotSupportedException(); public override long Position { get => throw new NotSupportedException(); set => throw new NotSupportedException(); }
        public override int Read(byte[] b, int at, int n) => s.Read(b, at, n);
        public override int ReadByte() => s.ReadByte();        // it is read byte by byte, and the general way would be slow
        public override void Flush() { }
        public override long Seek(long o, SeekOrigin w) => throw new NotSupportedException(); public override void SetLength(long v) => throw new NotSupportedException(); public override void Write(byte[] b, int at, int n) => throw new NotSupportedException();
    }
}

// Sound in, words out, one phrase after the other. words and broke are called on the thread of the model.
internal sealed class Hearing
{
    private readonly Model model; private readonly string language; private readonly Action<string> words; private readonly Action<Exception> broke;
    private OnlineStream? stream; private string text = ""; private bool over;        // only on the thread of the model
    public Hearing(Model model, string language, Action<string> words, Action<Exception> broke)
    {
        this.model = model; this.language = language; this.words = words; this.broke = broke;
        Later(() => model.Reader());        // it loads now, while the person begins to speak. Their sound waits in the line
    }
    private void Later(Action f) => model.Do(() => { if (over) return 0; try { f(); } catch (Exception e) { over = true; Let(); broke(e); } return 0; });

    public void Add(float[] b) => Later(() =>
    {
        var r = model.Reader();
        if (stream == null)
        {
            stream = r.CreateStream(); model.Streams++; text = ""; if (language != "") stream.SetOption("language", language);
            stream.AcceptWaveform(Mic.Rate, new float[Mic.Rate / 4]);        // a short word right at the start needs a moment of silence before it
        }
        stream.AcceptWaveform(Mic.Rate, b); Read(r);
    });
    private void Read(OnlineRecognizer r)
    {
        var some = false; while (r.IsReady(stream!)) { r.Decode(stream!); some = true; }
        if (!some) return; var t = Regex.Replace(r.GetResult(stream!).Text, @"<[A-Za-z]{2,3}-[A-Za-z]{2,4}>", "").Trim(); if (t != text) { text = t; if (t != "") words(t); }
    }
    // All sound that was given so far has been gone through.
    public Task Caught() => model.Do(() => 0);
    // Ends the phrase and gives all its words. The next sound begins a new one.
    public Task<string> Finish() => model.Do(() =>
    {
        if (over || stream == null) return ""; stream.AcceptWaveform(Mic.Rate, new float[Mic.Rate * 13 / 10]); stream.InputFinished(); Read(model.Reader()); var t = text; Let(); return t;
    });
    // Nobody speaks: an empty phrase is given up, so that nothing is reckoned until somebody does.
    public void Rest() => Later(() => { if (text == "") Let(); });
    public void Close() => model.Do(() => { over = true; Let(); return 0; });
    private void Let() { if (stream == null) return; stream.Dispose(); stream = null; model.Streams--; text = ""; }
}
