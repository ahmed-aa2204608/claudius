# Voice on Windows

Written on a Mac, not compiled yet. Counterpart of `mac/Ear.swift`: same messages to the page.

| File | What it does |
|---|---|
| `Ear.cs` | decides when somebody has finished, talks to the page |
| `Mic.cs` | microphone (WASAPI, 16 kHz, one channel), and what else sounds on the PC |
| `Model.cs` | gets, unpacks, loads and drops the speech model |
| `EarTest.cs` | `Claudius.exe eartest`: a WAV file instead of the microphone |

## Project

```xml
<TargetFramework>net9.0-windows10.0.22621.0</TargetFramework>
<Nullable>enable</Nullable>
<PackageReference Include="org.k2fsa.sherpa.onnx" Version="2.0.4" />
<PackageReference Include="SharpZipLib" Version="1.4.2" />
```

- SharpZipLib (MIT) is there because .NET cannot read bzip2.
- Publish for `win-x64` or `win-arm64`, without trimming and without AOT: the microphone uses COM interfaces, the messages use reflection.
- No `InvariantGlobalization`: the names of the languages come from Windows.

## What the shell does

```csharp
ear = new Ear((name, args) => RunOnWindowThread(() => CallPage(name, args)));   // window.native[name](...args), args as JSON
if (ear.Do(message)) return;                                                    // first thing for each message from the page
ear.Dispose();                                                                  // on quit
```

- `ear.Do` answers `listen`, `patience`, `speech`, `keepQuiet` and `voice`. On `hello` it sends the languages and returns false, so the shell does its own part too.
- The callback comes on a thread of its own, never on that of the window. Use `BeginInvoke` or `TryEnqueue`, and do not wait.
- **Right Ctrl:** down `ear.Press()`; still down after 0.4 s `ear.Hold()`, and show the bar; up `ear.LetGo(true)`. Up before 0.4 s, or another key or a click in between: `ear.LetGo(false)`. After 120 s `ear.Full()`.
- `ear.Warm()` when the person opens the bar (shortcut, tray, a click into it), not at the start of the program: the model loads then, which takes two to three seconds and 800 MB, and goes again after 10 minutes without use.
- The Mac adds `at: [x, y]`, the place pointed at while talking, to the `heard` message with `held` and `done`. `args[0]` is a `Dictionary<string, object?>`, so the shell can do the same.
- `privacy` from the page with `pane: "microphone"`: open `ms-settings:privacy-microphone`.
- `Claudius.exe eartest ...`: `return EarTest.Run(args[1..]);` before any window is made, and before the check for a second copy.

## What the page got

`window.native.voice({ state, percent, asked })` in `panel/bar.js`, with words in English and Arabic in `panel/words.js`. States: `missing`, `getting`, `unpacking`, `here`, `net`, `broken`, `room`. The page answers `{ do: "voice", on: true }` (download) or `false` (cancel). Nothing calls it on the Mac. In Settings the first language now reads “I find out by myself” on Windows, because the model does.

## Where things are

`%LOCALAPPDATA%\Claudius\voice`, or `voice` under `CLAUDIUS_HOME`: the model, a `.part` while it downloads, `speech.txt` (chosen language), `loading` (only while the model loads), `hushed.txt` (only while the sound is off). `CLAUDIUS_VOICE` names a folder with the four model files. That one is never changed.

## Different from the Mac

- `clean` is always false: the sound of the speakers is not taken out of the microphone. So while something plays, the person says “Claudius” first.
- “Playing” means that the speaker is really sounding, whichever program it is.
- Called by name while something plays, it switches the PC's sound off until you have finished, as on the Mac. Never while another program uses the microphone.
- One recogniser, without word-by-word details, and it is not given the names of apps.
- In silence nothing is reckoned: a voice wakes the model, with the second before it.
- No dictation into other programs.

## To try on the laptop

Everything here is believed, not seen. In this order:

1. It compiles. Then `eartest speech.wav en-US` with `CLAUDIUS_VOICE` set to the copy from the trials: partial words, then one `done` with `more`, then the last `done`.
2. The same with German and Arabic, without a language, and with `hold`. Compare words and times with the trials: first words after 1 to 1.9 s.
3. A file with two sentences and 4 s between them: two `done`, no word lost. A file that ends with “and”: it waits longer.
4. `CLAUDIUS_HOME` in an empty folder, `eartest get`: percent, unpacking (note how long), here. Break it off at a third and start again: it goes on. Change some bytes in the `.part` before the end: `broken`, and the file is gone.
5. A folder with a letter such as `é` or an Arabic name in `CLAUDIUS_HOME`: the model still loads.
6. With the person's yes, the real microphone: words, wave, pause, sending. Windows' microphone sign goes off after stopping.
7. Privacy: with the switch for desktop programs off, the page must say why. Which error comes is only known from reports about Firefox. The person changes that switch, not a test.
8. No microphone, and plugging a headset in and out while listening.
9. Music on: `loud` comes within 2 s. “Claudius, stop the music” switches the sound off and on again. End the program in between: the next start switches it on.
10. Memory falls about 10 minutes after the last words, and the next words still arrive whole.
11. The bar stays open for an hour in a quiet room with the microphone on: processor near 0.
