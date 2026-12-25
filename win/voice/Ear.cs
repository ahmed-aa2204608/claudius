// Listening on Windows: the counterpart of mac/Ear.swift, with the same messages to the page. The microphone stays open, and
// each thing you say is sent when you have really finished: it goes by the sound of your voice, not only by the words, and
// waits longer when a sentence sounds unfinished.
using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace Claudius;

// One thread for everything that listening decides. What is awaited there goes on there, so nothing in Ear needs a lock except the sound.
internal sealed class Loop : SynchronizationContext
{
    private readonly BlockingCollection<Action> all = new();
    public Loop(string name, Action<Exception> wrong) => new Thread(() =>
    {
        SetSynchronizationContext(this); foreach (var a in all.GetConsumingEnumerable()) try { a(); } catch (Exception e) { wrong(e); }
    }) { IsBackground = true, Name = name }.Start();
    public void Do(Action a) => all.Add(a);
    public override void Post(SendOrPostCallback d, object? state) => all.Add(() => d(state));
    public override void Send(SendOrPostCallback d, object? state) => throw new NotSupportedException();
    public override SynchronizationContext CreateCopy() => this;
}

// js: calls a function of window.native in the page. It is called on a thread of its own, so the shell passes it on to the
// thread of its window. All public functions can be called from any thread and return at once.
public sealed class Ear : IDisposable
{
    // What is said while a key is held down. Letting go says that it is finished, so nothing has to be guessed from silence.
    // The sound is kept from the moment the key goes down, so that no word is lost while recognition opens.
    private sealed class Held
    {
        public readonly double Since = Now; public bool Counts, Runs, Shut; public string Latest = ""; public Hearing? Hearing;        // Counts: it is really held, not only a tap. Runs: it needs the microphone
        public readonly Level Level = new(); public double Heard, VoiceAt; public readonly List<float[]> Kept = new();
        public void Add(float[] b) { if (Shut) return; Heard += (double)b.Length / Mic.Rate; if (Level.Add(b)) VoiceAt = Heard; if (Hearing != null) Hearing.Add(b); else Kept.Add(b); }
    }
    private const string NoSpeech = "Speech recognition could not be started.";

    private readonly Action<string, object?[]> js; private readonly string home; private readonly Loop loop; private readonly Model model; private readonly object door = new();        // door: before everything that the thread of the microphone touches too
    private readonly Func<Action<float[]>, Action, Action<string>, IDisposable> source; private readonly bool test;
    private IDisposable? mic; private int micRound, round; private Hearing? hearing;
    private bool on, loud, ending, open; private string text = "", language = "";
    private double textAt, hurried = -1, asked, caught, hushed, patience = 2.2; private float shown; private int looks;
    private Level level = new(); private double heard, voiceAt, maybeAt; private readonly Queue<float[]> before = new(); private readonly Queue<bool> played = new();
    private readonly List<Held> holds = new(); private Held? key; private string? refusal; private CancellationTokenSource? getting; private int percent;
    private static double Now => Environment.TickCount64 / 1000.0;

    // Where Claudius keeps its things: %LOCALAPPDATA%\Claudius, or CLAUDIUS_HOME.
    public static string Home => Environment.GetEnvironmentVariable("CLAUDIUS_HOME") is { Length: > 0 } h ? h : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Claudius");

    public Ear(Action<string, object?[]> js, string? home = null) : this(js, home, null) { }
    // A test gives another source of sound. Then nothing of the PC is looked at or switched.
    internal Ear(Action<string, object?[]> js, string? home, Func<Action<float[]>, Action, Action<string>, IDisposable>? instead)
    {
        this.js = js; this.home = Path.Combine(home ?? Home, "voice"); test = instead != null; source = instead ?? ((sound, ready, broke) => new Mic(sound, ready, broke).Start());
        model = new Model(home ?? Home); loop = new Loop("ear", _ => End(NoSpeech));
        if (test) return;
        try { if (File.Exists(Chosen)) language = File.ReadAllText(Chosen).Trim(); } catch { }
        try { if (File.Exists(Hushed)) { Others.Unmute(File.ReadAllText(Hushed)); File.Delete(Hushed); } } catch { }        // it was cut off while the sound was switched off
    }
    private string Chosen => Path.Combine(home, "speech.txt");
    private string Hushed => Path.Combine(home, "hushed.txt");

    // ---- for the shell
    // A message from the page. True: it was for listening, and is done.
    public bool Do(JsonElement b)
    {
        if (b.ValueKind != JsonValueKind.Object || !b.TryGetProperty("do", out var what)) return false;
        bool Yes(string k) => b.TryGetProperty(k, out var v) && v.ValueKind == JsonValueKind.True;
        switch (what.ValueKind == JsonValueKind.String ? what.GetString() : null)
        {
            case "listen": if (Yes("cut")) Drop(); else if (Yes("on")) Start(); else Finish(Yes("send")); return true;
            case "patience": if (b.TryGetProperty("seconds", out var s) && s.ValueKind == JsonValueKind.Number) Patience = s.GetDouble(); return true;
            case "keepQuiet": KeepQuiet(); return true;
            case "speech": if (b.TryGetProperty("id", out var l) && l.ValueKind == JsonValueKind.String) Speech(l.GetString()!); return true;
            case "voice": if (Yes("on")) Fetch(); else StopFetching(); return true;
            case "hello": TellLanguages(); return false;        // the shell has more to do for it
            default: return false;
        }
    }
    public double Patience { set => loop.Do(() => patience = Math.Clamp(value, 0.5, 30)); }        // seconds of silence after a finished sentence
    public void Start() => loop.Do(Begin);
    // Switched off. What was already said is still sent, unless it is dropped.
    public void Finish(bool send) => loop.Do(() => { if (!on) return; if (send && !ending && hearing != null) Send(hearing, true); else End(null); });
    // What was said so far has been dealt with.
    public void Drop() => loop.Do(Cut);
    // The sound was switched off on request: it stays off.
    public void KeepQuiet() => loop.Do(() => { hushed = 0; try { File.Delete(Hushed); } catch { } });
    // Another language was chosen: open listening goes on with it. Empty: it finds the language by itself.
    public void Speech(string id) => loop.Do(() => { language = id; if (!test) try { Directory.CreateDirectory(home); File.WriteAllText(Chosen, id); } catch { } Renew(); });
    public void TellLanguages() => loop.Do(() => { js("languages", new object?[] { Languages(), language }); if (getting != null) Voice("getting", true); });
    // The bar has been opened by the person: they may be about to talk.
    public void Warm() => model.Warm();
    // The key to talk goes down. It may be only a tap, so nothing is recognised or shown yet.
    public void Press() => loop.Do(PressNow);
    // It is held (after 0.4 seconds): now it counts.
    public void Hold() => loop.Do(HoldNow);
    // Held for very long, perhaps by mistake: it stops listening. What was said is sent when the key is let go.
    public void Full() => loop.Do(() => { if (key is { } k) lock (door) k.Shut = true; });
    public void LetGo(bool send) => loop.Do(() => Release(send));
    // At the end of the program: the sound comes back on, and the microphone goes off.
    public void Dispose()
    {
        using var done = new ManualResetEventSlim(); loop.Do(() => { try { getting?.Cancel(); key = null; lock (door) holds.Clear(); on = false; Lower(false); Shut(); Tune(); } finally { done.Set(); } }); done.Wait(1500);
    }

    private static Dictionary<string, object?>[] Languages() => Model.Languages.Select(id => { var n = CultureInfo.GetCultureInfo(id).NativeName; return new Dictionary<string, object?> { ["id"] = id, ["name"] = n.Length > 0 ? char.ToUpper(n[0]) + n[1..] : id, ["here"] = true }; }).OrderBy(l => (string)l["name"]!, StringComparer.CurrentCultureIgnoreCase).ToArray();
    private void Report(Dictionary<string, object?> m) => js("heard", new object?[] { m });
    private void Tell(Dictionary<string, object?> m) { m["held"] = true; Report(m); }

    // ---- the voice file. asked: the person did something for which it is needed, so the page says it even if that line was put away.
    private void Voice(string state, bool asked = false) => js("voice", new object?[] { new Dictionary<string, object?> { ["state"] = state, ["percent"] = percent, ["asked"] = asked } });
    private bool Ready() { if (model.Here) return true; Voice(getting != null ? "getting" : "missing", true); return false; }
    internal void Fetch() => loop.Do(async () =>
    {
        if (getting != null || model.Here) return; percent = 0; var mine = getting = new CancellationTokenSource(); Voice("getting", true);
        await model.Get((state, n) => loop.Do(() => { if (mine.IsCancellationRequested) return; percent = n; if (state is not ("getting" or "unpacking")) getting = null; Voice(state); }), mine.Token);
        if (getting == mine) getting = null;
    });
    internal void StopFetching() => loop.Do(() => { getting?.Cancel(); getting = null; });

    // ---- the microphone: on only while somebody needs it
    private void Tune()
    {
        bool need; lock (door) need = on || holds.Any(k => k.Runs);
        if (!need) { mic?.Dispose(); mic = null; micRound++; return; }
        if (mic != null) return; var mine = ++micRound;
        mic = source(Sound, () => loop.Do(() => { if (mine == micRound && on) Report(new() { ["ready"] = true }); }), why => loop.Do(() => { if (mine == micRound) Broke(why); }));
    }
    private void Broke(string why)
    {
        mic?.Dispose(); mic = null; micRound++; lock (door) foreach (var h in holds) h.Runs = false;
        End(why); if (key is { } k) { refusal = why; if (k.Counts) Release(false); }
    }
    // Runs on the thread of the microphone. Time is counted in sound that has arrived, not by the clock: on a busy PC sound
    // comes late, and a short pause would seem a long one.
    private void Sound(float[] b)
    {
        lock (door)
        {
            heard += (double)b.Length / Mic.Rate; if (level.Add(b)) voiceAt = heard; if (level.Maybe) maybeAt = heard;
            var held = false; foreach (var k in holds) { k.Add(b); held |= k.Counts; }
            if (held || !on || hearing == null) return;
            // The model reckons only while somebody may be speaking, and for four seconds after. The second before that is kept
            // for it, so that the first word is whole.
            if (heard - maybeAt < 4) { if (!open) { open = true; while (before.Count > 0) hearing.Add(before.Dequeue()); } hearing.Add(b); return; }
            if (open) { open = false; hearing.Rest(); }
            before.Enqueue(b); if (before.Count > 20) before.Dequeue();
        }
    }
    private void Fresh() { lock (door) { open = false; before.Clear(); maybeAt = heard - 9; } }

    // ---- open listening
    private void Begin()
    {
        if (on) return; if (!Ready()) { Report(new() { ["text"] = "", ["done"] = true, ["loud"] = false }); return; }
        on = true; round++; text = ""; loud = false; ending = false; hurried = -1; asked = 0; caught = 0; textAt = Now; shown = 0; looks = 0; played.Clear();
        lock (door) { level = new(); heard = 0; voiceAt = 0; }
        Fresh(); var h = Listener(); lock (door) hearing = h; Tune(); Minding(round);
    }
    private Hearing Listener()
    {
        Hearing? h = null; h = new Hearing(model, Model.Known(language), t => loop.Do(() =>
        {
            if (hearing != h || ending || t == text) return; text = t; textAt = Now; if (loud && hushed == 0 && Calls(t)) Lower(true);
            Report(new() { ["text"] = t, ["loud"] = loud, ["clean"] = false });
        }), e => loop.Do(() => { if (hearing == h) Lost(e); })); return h;
    }
    private void Lost(Exception e) { End(e is FileNotFoundException ? null : NoSpeech); if (e is FileNotFoundException) Ready(); }        // the files are gone or were damaged: it offers to get them again
    private void Renew() { if (!on) return; var old = hearing; var h = Listener(); lock (door) hearing = h; old?.Close(); text = ""; textAt = Now; ending = false; Fresh(); }
    private async void Cut()
    {
        if (!on || ending || hearing is not { } h) return; ending = true; await Words(h, ""); if (hearing != h) return; text = ""; textAt = Now; ending = false; Lower(false);
    }
    // Recognition can fail to come back. Then it goes on with the words that are there. Loading alone can take some seconds.
    private static async Task<string> Words(Hearing h, string otherwise) { try { var t = await h.Finish().WaitAsync(TimeSpan.FromSeconds(30)); return t == "" ? otherwise : t; } catch { return otherwise; } }

    // Was Claudius called just now?
    private static bool Calls(string t) => Regex.IsMatch(t, @"(^|[\s,.!?])cl(au|aw|o)d(ius|ious|eus|ias)|كلاوديوس|(^|[.!?]\s*)((hey|hi|ok|okay|yo)[\s,]+)?(claudi[ao](?=[,.!?])|claude,\s+yes\b)", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
    // Called by name while something plays: that goes silent until you have finished, so that every word is heard.
    private void Lower(bool down)
    {
        if (test) return;
        if (down) { if (hushed == 0 && !Others.Calling() && Others.Mute() is { } id) { hushed = Now; try { Directory.CreateDirectory(home); File.WriteAllText(Hushed, id); } catch { Others.Unmute(id); hushed = 0; } } }
        else if (hushed > 0 && key == null) { hushed = 0; try { Others.Unmute(File.ReadAllText(Hushed)); File.Delete(Hushed); } catch { } }
    }
    // Does this sound like the middle of a sentence?
    internal static bool Unfinished(string t)
    {
        var s = t.Trim().ToLowerInvariant(); if (s == "") return false;
        // “No, wait.” already holds the work, and what to do instead is still to come.
        if (Regex.IsMatch(s, @"^(no|nope|wait|hold on|hang on|actually|well|okay|ok|so)([\s,.!]+(no|wait|hold on|actually|actually no|stop))*[\s,.!]*$")) return true;
        // Some words never end a sentence. Others do so only when recognition heard an ending there.
        var word = Regex.Split(s, @"[^\p{L}']+").LastOrDefault(w => w != "") ?? "";
        return Never.Contains(word) || s.EndsWith("...", StringComparison.Ordinal) || s.EndsWith('…') || !".!?؟。？！।".Contains(s[^1]);
    }
    private static readonly HashSet<string> Never = new() { "and", "or", "but", "because", "then", "um", "uh", "uhm", "erm", "hmm", "the", "a", "an", "to", "of", "from", "with", "my", "your", "their", "our", "i'm", "let's", "if", "than", "into", "maybe", "basically" };

    // Ten times a second: has the person finished?
    private async void Minding(int mine) { while (on && round == mine) { Mind(); await Task.Delay(100); } }
    private void Mind()
    {
        if (!on || hearing is not { } h) return;
        if (++looks % 5 == 0 && hushed == 0 && !test)
        {
            // Sound for at least a second and a half of the last four counts as playing. A short chime does not, and a pause does not end it.
            played.Enqueue(Others.Peak() > 0.003f); if (played.Count > 8) played.Dequeue(); var n = played.Count(x => x); var l = n >= 3 || loud && n > 0;
            if (l != loud) { loud = l; Report(new() { ["loud"] = l, ["clean"] = false, ["text"] = text }); }
        }
        if (hushed > 0 && (Now - hushed > 12 || text == "" && Now - hushed > 4)) Lower(false);
        double quiet, spoke; float v; bool held; lock (door) { quiet = heard - voiceAt; spoke = voiceAt; v = level.Loudness; held = holds.Any(k => k.Counts); }
        if (!held && MathF.Abs(v - shown) > 0.06f) { shown = v; Report(new() { ["level"] = (double)v }); }
        if (ending || text == "") return;
        double still = Now - textAt, need = Unfinished(text) ? patience * 1.8 : patience;
        if (quiet > 0.9 && still > 0.5 && hurried != spoke) { hurried = spoke; Hurry(h); }
        // Words arrive one to two seconds after they are said. In a noisy room it never gets quiet, so then it goes by the
        // words alone, right after recognition has gone through everything that was said.
        if (quiet >= need && still >= 0.35) { Send(h); return; }
        if (still >= Math.Max(need + 1.5, 3.5)) { if (asked < Now - 2) Hurry(h); else if (caught >= asked && Now - caught > 0.4) Send(h); }
    }
    private async void Hurry(Hearing h) { asked = Now; try { await h.Caught(); } catch { } if (hearing == h) caught = Now; }
    private async void Send(Hearing h, bool last = false)
    {
        ending = true; if (last) await Task.Delay(150);        // sound arrives a little late
        var said = await Words(h, text); if (hearing != h) return; text = ""; textAt = Now; ending = false;
        if (last) { End(null, said); return; }
        if (said != "") Report(new() { ["text"] = said, ["done"] = true, ["more"] = true, ["loud"] = loud, ["clean"] = false }); Lower(false);
    }
    private void Shut() { round++; var h = hearing; lock (door) hearing = null; h?.Close(); ending = false; }
    private void End(string? problem, string said = "")
    {
        if (!on) return; on = false; Lower(false); Shut(); Tune(); var m = new Dictionary<string, object?> { ["text"] = said, ["done"] = true, ["loud"] = loud }; if (problem != null) m["error"] = problem; Report(m);
    }

    // ---- talking with a key held down. The open microphone stays as it is, but hears nothing meanwhile, and what it had heard
    // before does not count: only what is said while the key is down is meant for Claudius.
    private async void PressNow()
    {
        if (key != null) return; var k = key = new Held(); refusal = null; lock (door) holds.Add(k);
        if (mic == null) await Task.Delay(120);        // a tap does not switch the microphone on
        if (key == k) { lock (door) k.Runs = true; Tune(); model.Warm(); }
    }
    private void HoldNow()
    {
        if (key is not { Counts: false } k) return; var can = model.Here; lock (door) k.Counts = true; if (on) Cut(); Fresh();
        Tell(new() { ["text"] = "" }); if (!can || refusal != null) { Release(false); if (!can) Ready(); return; }
        if (!test && !on) loud = Others.Peak() > 0.003f; if (loud && hushed == 0 && Others.Aloud()) Lower(true);
        var h = new Hearing(model, Model.Known(language), t => loop.Do(() => { k.Latest = t; if (key == k) Tell(new() { ["text"] = t }); }), e => loop.Do(() => { if (key != k) return; refusal = e is FileNotFoundException ? null : NoSpeech; Release(false); if (e is FileNotFoundException) Ready(); }));
        lock (door) { k.Runs = true; foreach (var b in k.Kept) h.Add(b); k.Kept.Clear(); k.Hearing = h; }
        Tune(); Meter(k);
    }
    private async void Meter(Held k) { while (key == k) { float v; lock (door) v = k.Level.Loudness; Report(new() { ["level"] = (double)v }); await Task.Delay(100); } }
    private async void Release(bool send)
    {
        if (key is not { } k) return; key = null; var t = Now; var wrong = refusal; refusal = null;
        if (!send || !k.Counts || k.Hearing == null)
        {
            Over(k); k.Hearing?.Close(); if (!k.Counts) return;
            var no = new Dictionary<string, object?> { ["text"] = "", ["done"] = true, ["dropped"] = true }; if (wrong != null) no["error"] = wrong; Tell(no); return;
        }
        // Sound arrives a little late, and people let go while the last word is still sounding.
        double from; lock (door) from = k.Heard;
        while (Now - t < 0.36) { bool more; lock (door) more = !k.Shut && (k.Heard - from < 0.12 || k.Heard - k.VoiceAt < 0.15); if (!more) break; await Task.Delay(10); }
        Over(k); var said = await Words(k.Hearing, k.Latest); k.Hearing.Close();
        var id = Model.Known(language); var m = new Dictionary<string, object?> { ["text"] = said, ["done"] = true, ["after"] = (int)((Now - t) * 1000), ["loud"] = loud, ["words"] = id == "" ? new Dictionary<string, object?>() : new Dictionary<string, object?> { ["lang"] = id } };
        if (said == "" && t - k.Since < 1) m["dropped"] = true; Tell(m);
    }
    private void Over(Held k) { lock (door) { k.Shut = true; holds.Remove(k); } Fresh(); Lower(false); Tune(); }
}
