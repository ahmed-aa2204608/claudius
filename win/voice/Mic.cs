// The microphone, and what else sounds on this PC. Windows' own audio interface (WASAPI, shared mode), without a package.
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading;
using Microsoft.Win32;

namespace Claudius;

// Gives pieces of 50 ms, 16 kHz, one channel. It runs from Start to Dispose, and the light of the microphone is on only then.
// It goes along when the person chooses another microphone: the pieces simply go on.
internal sealed class Mic : IDisposable
{
    public const int Rate = 16000, Piece = 800;
    // What the page knows these by: panel/words.js, KNOWN. The page has its own words for Windows.
    public const string Allow = "Allow Claudius under Microphone in Settings, Privacy & security.", None = "No microphone was found.", Failed = "The microphone could not be started.";

    private readonly Action<float[]> sound; private readonly Action ready; private readonly Action<string> broke;
    private volatile bool stop;

    // All three are called on the thread of the microphone.
    public Mic(Action<float[]> sound, Action ready, Action<string> broke) { this.sound = sound; this.ready = ready; this.broke = broke; }
    public Mic Start() { new Thread(Run) { IsBackground = true, Name = "microphone", Priority = ThreadPriority.AboveNormal }.Start(); return this; }
    public void Dispose() => stop = true;        // the thread sees it within some milliseconds and closes the microphone

    private void Run()
    {
        var told = false; var failed = 0;
        while (!stop)
        {
            int hr;
            try { hr = Listen(() => { failed = 0; if (!told) { told = true; ready(); } }); }
            catch (Exception e) { hr = e.HResult < 0 ? e.HResult : Com.Fail; }
            if (stop) return;
            if (hr == 0) continue;        // another microphone is the chosen one now
            // A headset that is being plugged in or out is gone for a moment.
            if (hr == Com.Denied || ++failed >= 4) { broke(hr == Com.Denied || Forbidden() ? Allow : hr == Com.NotFound ? None : Failed); return; }
            Thread.Sleep(400);
        }
    }

    // Listens until it is stopped, or the chosen microphone is another one (0), or something is wrong (its number, below 0).
    private int Listen(Action works)
    {
        var all = Com.Devices(); IMMDevice? device = null; object? client = null, reader = null; var running = false;
        try
        {
            var hr = all.GetDefaultAudioEndpoint(Com.Capture, Com.Console, out device); if (hr < 0) return hr;
            hr = device!.GetId(out var id); if (hr < 0) return hr;
            var iid = typeof(IAudioClient).GUID; hr = device.Activate(ref iid, Com.ClsctxAll, IntPtr.Zero, out client); if (hr < 0) return hr;
            var c = (IAudioClient)client!;
            var format = new WaveFormat { Tag = 3, Channels = 1, Rate = Rate, Bytes = Rate * 4, Align = 4, Bits = 32 };        // 3: floating point numbers
            // Windows changes the rate and the channels itself (AUTOCONVERTPCM, SRC_DEFAULT_QUALITY). Room for one second of sound.
            hr = c.Initialize(0, 0x80000000 | 0x08000000, 10_000_000, 0, ref format, IntPtr.Zero); if (hr < 0) return hr;
            iid = typeof(IAudioCaptureClient).GUID; hr = c.GetService(ref iid, out reader); if (hr < 0) return hr;
            var r = (IAudioCaptureClient)reader!; hr = c.Start(); if (hr < 0) return hr; running = true;

            var piece = new float[Piece]; var n = 0; var looked = Environment.TickCount64; long heard = 0; var silent = true;
            while (!stop)
            {
                hr = r.GetNextPacketSize(out var frames); if (hr < 0) return hr;
                if (frames == 0) Thread.Sleep(10);
                while (frames > 0 && !stop)
                {
                    hr = r.GetBuffer(out var data, out var got, out var flags, IntPtr.Zero, IntPtr.Zero); if (hr < 0) return hr;
                    var now = new float[got]; if ((flags & 2) == 0 && got > 0) Marshal.Copy(data, now, 0, (int)got);        // 2: silence, and what is in the memory means nothing
                    hr = r.ReleaseBuffer(got); if (hr < 0) return hr;
                    if (heard == 0 && got > 0) works();
                    heard += got;
                    foreach (var x in now) { if (x != 0) silent = false; piece[n++] = x; if (n == Piece) { sound(piece); piece = new float[Piece]; n = 0; } }
                    hr = r.GetNextPacketSize(out frames); if (hr < 0) return hr;
                }
                if (silent && heard is > Rate * 2 and < Rate * 3 && Forbidden()) return Com.Denied;        // some PCs give pure silence instead of a refusal
                if (Environment.TickCount64 - looked < 1000) continue;
                looked = Environment.TickCount64;
                hr = all.GetDefaultAudioEndpoint(Com.Capture, Com.Console, out var other); if (hr < 0) return hr;
                try { if (other!.GetId(out var now) >= 0 && now != id) return 0; } finally { Com.Free(other); }
            }
            return 0;
        }
        finally { if (running) ((IAudioClient)client!).Stop(); Com.Free(reader); Com.Free(client); Com.Free(device); Com.Free(all); }
    }

    // Settings, Privacy & security, Microphone: off for all, or off for desktop programs. Only read, to give the right reason.
    public static bool Forbidden()
    {
        const string at = @"SOFTWARE\Microsoft\Windows\CurrentVersion\CapabilityAccessManager\ConsentStore\microphone";
        try
        {
            foreach (var root in new[] { Registry.LocalMachine, Registry.CurrentUser })
                foreach (var key in new[] { at, at + @"\NonPackaged" })
                { using var k = root.OpenSubKey(key); if (k?.GetValue("Value") is string s && s.Equals("Deny", StringComparison.OrdinalIgnoreCase)) return true; }
        }
        catch { }
        return false;
    }
}

// Other sound, while the person talks to Claudius. Every question answers with the harmless value when Windows does not answer.
internal static class Others
{
    // How loud the PC's own sound is right now, 0 to 1. 0 also when it is switched off.
    public static float Peak() => Speaker<IAudioMeterInformation, float>(m => Muted() || m.GetPeakValue(out var p) < 0 ? 0 : p, 0);
    private static bool Muted() => Speaker<IAudioEndpointVolume, bool>(v => v.GetMute(out var on) >= 0 && on != 0, false);

    // Speakers in the room, which the microphone hears too, and not headphones or a headset.
    public static bool Aloud()
    {
        return Default(Com.Render, d =>
        {
            if (d.OpenPropertyStore(0, out var store) < 0) return true;
            try { var key = new PropertyKey { Set = new Guid("1da5d803-d492-4edd-8c23-e0c0ffee7f0e"), Id = 0 }; return store!.GetValue(ref key, out var v) < 0 || v.Type != 19 || v.Number is not (3 or 5); }        // 19: a whole number. 3: headphones, 5: headset
            finally { Com.Free(store); }
        }, false);
    }

    // Does another program use the microphone, as in a call? When that is not known: yes, so that nothing is switched off.
    public static bool Calling()
    {
        return Default(Com.Capture, d =>
        {
            var iid = typeof(IAudioSessionManager2).GUID; if (d.Activate(ref iid, Com.ClsctxAll, IntPtr.Zero, out var o) < 0) return true;
            IAudioSessionEnumerator? all = null;
            try
            {
                if (((IAudioSessionManager2)o!).GetSessionEnumerator(out all) < 0 || all!.GetCount(out var n) < 0) return true;
                for (var i = 0; i < n; i++)
                {
                    if (all.GetSession(i, out var one) < 0) continue;
                    try { var s = (IAudioSessionControl2)one!; if (s.GetState(out var state) >= 0 && state == 1 && s.GetProcessId(out var pid) >= 0 && pid != Environment.ProcessId) return true; }        // 1: active
                    finally { Com.Free(one); }
                }
                return false;
            }
            finally { Com.Free(all); Com.Free(o); }
        }, true);
    }

    // Switches the sound off. Gives the name of the speaker it did that to, or null when it was off already or could not be done.
    public static string? Mute()
    {
        return Default<string?>(Com.Render, d => d.GetId(out var id) >= 0 && Volume(d, v => v.GetMute(out var on) >= 0 && on == 0 && v.SetMute(1, IntPtr.Zero) >= 0) ? id : null, null);
    }
    // And back on: that same speaker, even if another one is chosen by now.
    public static void Unmute(string id)
    {
        IMMDeviceEnumerator? all = null; IMMDevice? d = null;
        try { all = Com.Devices(); if (all.GetDevice(id, out d) >= 0) Volume(d!, v => v.SetMute(0, IntPtr.Zero) >= 0); } catch { } finally { Com.Free(d); Com.Free(all); }
    }

    private static bool Volume(IMMDevice d, Func<IAudioEndpointVolume, bool> f)
    {
        var iid = typeof(IAudioEndpointVolume).GUID; if (d.Activate(ref iid, Com.ClsctxAll, IntPtr.Zero, out var o) < 0) return false;
        try { return f((IAudioEndpointVolume)o!); } finally { Com.Free(o); }
    }
    private static T Speaker<TI, T>(Func<TI, T> f, T otherwise) where TI : class => Default(Com.Render, d =>
    {
        var iid = typeof(TI).GUID; if (d.Activate(ref iid, Com.ClsctxAll, IntPtr.Zero, out var o) < 0) return otherwise;
        try { return f((TI)o!); } finally { Com.Free(o); }
    }, otherwise);
    private static T Default<T>(int flow, Func<IMMDevice, T> f, T otherwise)
    {
        IMMDeviceEnumerator? all = null; IMMDevice? d = null;
        try { all = Com.Devices(); return all.GetDefaultAudioEndpoint(flow, Com.Console, out d) < 0 ? otherwise : f(d!); } catch { return otherwise; } finally { Com.Free(d); Com.Free(all); }
    }
}

// How loud it is, and whether that is a voice or only the room.
internal sealed class Level
{
    public float Floor { get; private set; } = -50;
    public float Db { get; private set; } = -90;
    private int run; private readonly List<float> lows = new(); private float low, time;        // the quietest moment in each tenth of the last four seconds
    public float Loudness => Math.Clamp((Db - Floor - 4) / 30, 0, 1);
    public bool Maybe => Db > Floor + 5 && Db > -62;        // could be a soft voice: enough to begin to listen closely

    public bool Add(float[] b)
    {
        if (b.Length == 0) return false;
        float sum = 0; foreach (var x in b) sum += x * x;
        Db = 10 * MathF.Log10(MathF.Max(sum / b.Length, 1e-9f)); var seconds = (float)b.Length / Mic.Rate;
        // Between words you hear the room. So its loudness is the quietest that was heard lately, also next to a fan.
        low = time == 0 ? Db : MathF.Min(low, Db); time += seconds;
        if (time >= 0.099f) { lows.Add(low); if (lows.Count > 40) lows.RemoveAt(0); time = 0; }
        var sorted = lows.ToArray(); Array.Sort(sorted); Floor = Math.Clamp(sorted.Length == 0 ? -50 : sorted[sorted.Length / 20], -80, -30);
        run = Db > Floor + 9 && Db > -56 ? run + 1 : 0; return run >= 2;
    }
}

// ---- Windows' interfaces. The order of the functions is that of the header files, and must stay so.
internal static class Com
{
    public const int Render = 0, Capture = 1, Console = 0, ClsctxAll = 23, Denied = unchecked((int)0x80070005), NotFound = unchecked((int)0x80070490), Fail = unchecked((int)0x80004005);
    public static IMMDeviceEnumerator Devices() => (IMMDeviceEnumerator)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("BCDE0395-E52F-467C-8E3D-C4579291692E"))!)!;
    public static void Free(object? o) { try { if (o != null && Marshal.IsComObject(o)) Marshal.ReleaseComObject(o); } catch { } }
}

[StructLayout(LayoutKind.Sequential, Pack = 1)]
internal struct WaveFormat { public ushort Tag, Channels; public uint Rate, Bytes; public ushort Align, Bits, Extra; }
[StructLayout(LayoutKind.Sequential)]
internal struct PropertyKey { public Guid Set; public int Id; }
[StructLayout(LayoutKind.Explicit, Size = 24)]
internal struct PropertyValue { [FieldOffset(0)] public ushort Type; [FieldOffset(8)] public uint Number; }

[ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMMDeviceEnumerator
{
    [PreserveSig] int EnumAudioEndpoints(int flow, int states, out IntPtr all);
    [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice? device);
    [PreserveSig] int GetDevice([MarshalAs(UnmanagedType.LPWStr)] string id, out IMMDevice? device);
}
[ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IMMDevice
{
    [PreserveSig] int Activate(ref Guid iid, int context, IntPtr more, [MarshalAs(UnmanagedType.IUnknown)] out object? made);
    [PreserveSig] int OpenPropertyStore(int access, out IPropertyStore? store);
    [PreserveSig] int GetId([MarshalAs(UnmanagedType.LPWStr)] out string? id);
}
[ComImport, Guid("886D8EEB-8CF2-4446-8D02-CDBA1DBDCF99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IPropertyStore
{
    [PreserveSig] int GetCount(out int n);
    [PreserveSig] int GetAt(int i, out PropertyKey key);
    [PreserveSig] int GetValue(ref PropertyKey key, out PropertyValue value);
}
[ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioClient
{
    [PreserveSig] int Initialize(int mode, uint flags, long duration, long period, ref WaveFormat format, IntPtr session);
    [PreserveSig] int GetBufferSize(out uint frames);
    [PreserveSig] int GetStreamLatency(out long latency);
    [PreserveSig] int GetCurrentPadding(out uint frames);
    [PreserveSig] int IsFormatSupported(int mode, ref WaveFormat format, IntPtr closest);
    [PreserveSig] int GetMixFormat(out IntPtr format);
    [PreserveSig] int GetDevicePeriod(out long usual, out long least);
    [PreserveSig] int Start();
    [PreserveSig] int Stop();
    [PreserveSig] int Reset();
    [PreserveSig] int SetEventHandle(IntPtr handle);
    [PreserveSig] int GetService(ref Guid iid, [MarshalAs(UnmanagedType.IUnknown)] out object? made);
}
[ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioCaptureClient
{
    [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, IntPtr position, IntPtr time);
    [PreserveSig] int ReleaseBuffer(uint frames);
    [PreserveSig] int GetNextPacketSize(out uint frames);
}
[ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioMeterInformation
{
    [PreserveSig] int GetPeakValue(out float peak);
}
[ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioEndpointVolume
{
    [PreserveSig] int RegisterControlChangeNotify(IntPtr notify);
    [PreserveSig] int UnregisterControlChangeNotify(IntPtr notify);
    [PreserveSig] int GetChannelCount(out uint n);
    [PreserveSig] int SetMasterVolumeLevel(float db, IntPtr context);
    [PreserveSig] int SetMasterVolumeLevelScalar(float level, IntPtr context);
    [PreserveSig] int GetMasterVolumeLevel(out float db);
    [PreserveSig] int GetMasterVolumeLevelScalar(out float level);
    [PreserveSig] int SetChannelVolumeLevel(uint channel, float db, IntPtr context);
    [PreserveSig] int SetChannelVolumeLevelScalar(uint channel, float level, IntPtr context);
    [PreserveSig] int GetChannelVolumeLevel(uint channel, out float db);
    [PreserveSig] int GetChannelVolumeLevelScalar(uint channel, out float level);
    [PreserveSig] int SetMute(int on, IntPtr context);
    [PreserveSig] int GetMute(out int on);
}
[ComImport, Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioSessionManager2
{
    [PreserveSig] int GetAudioSessionControl(IntPtr session, int flags, out IntPtr control);
    [PreserveSig] int GetSimpleAudioVolume(IntPtr session, int flags, out IntPtr volume);
    [PreserveSig] int GetSessionEnumerator(out IAudioSessionEnumerator? all);
}
[ComImport, Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioSessionEnumerator
{
    [PreserveSig] int GetCount(out int n);
    [PreserveSig] int GetSession(int i, [MarshalAs(UnmanagedType.IUnknown)] out object? session);
}
[ComImport, Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
internal interface IAudioSessionControl2
{
    [PreserveSig] int GetState(out int state);
    [PreserveSig] int GetDisplayName(out IntPtr name);
    [PreserveSig] int SetDisplayName(IntPtr name, IntPtr context);
    [PreserveSig] int GetIconPath(out IntPtr path);
    [PreserveSig] int SetIconPath(IntPtr path, IntPtr context);
    [PreserveSig] int GetGroupingParam(out Guid group);
    [PreserveSig] int SetGroupingParam(IntPtr group, IntPtr context);
    [PreserveSig] int RegisterAudioSessionNotification(IntPtr events);
    [PreserveSig] int UnregisterAudioSessionNotification(IntPtr events);
    [PreserveSig] int GetSessionIdentifier(out IntPtr id);
    [PreserveSig] int GetSessionInstanceIdentifier(out IntPtr id);
    [PreserveSig] int GetProcessId(out int pid);
}
