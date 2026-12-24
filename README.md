# Claudius

A small helper that sits at the top of your Mac's screen and does things for you in apps and on websites. You tell it what you want by typing or talking, watch it work, and can change its mind, pause it or stop it at any moment. It runs on [Claude Code](https://claude.com/claude-code), with your own Claude account.

This is an independent hobby project. It is not made by Anthropic.

## What it does

- **Works in apps and websites.** It clicks, types, scrolls and reads. A pointer shows where. Websites open in a browser of its own, or in your Chrome if you allow that.
- **Listens while it works.** A new message changes the task without starting over. "No, wait" holds everything at once.
- **Hold ⌃⌘ and talk.** Let go to send. Rest the mouse on something and say "what's this?" or "click this".
- **Shows its steps.** Longer tasks have a list of steps that you can skip or add to.
- **Does small things at once,** without asking Claude: "volume to 50%", "open Notes", "stop the video", "skip the ad".
- **Remembers what you tell it to.** "Remember that I like short answers", "forget that ...". The list is yours to edit.
- **Watches videos** and tells you what was in them, and draws on the screen to show you where to click.
- **Answers in text only.** It never talks.

| Keys | |
|---|---|
| Hold ⌃⌘ | Talk; let go to send |
| ⌃⌥Space | Show or hide the bar (you can change this) |
| ⌃⌥Esc | Stop |
| ⌘D | Switch between typing and the open microphone |

## Safety

Claudius controls your computer, so read this first.

- It asks before it uses an app, unless you switch on **Full access**. Full access means it no longer asks. Use it only if you are fine with that.
- Some things are off limits in code, whatever Claude decides: password managers, banking and wallet apps, terminals, System Settings and the permission questions of macOS. It does not type into password fields.
- Before risky buttons such as Send, Pay or Delete it asks. With full access it counts down instead, and you can stop it. It knows these words in several languages. In your own Chrome, a button that pays or orders, as far as its words, its price or the page show it, waits for you to press yes, however long that takes. Parts of a page that come from another site, such as card forms and games, are only a picture to Claudius, so a press in them needs your yes too.
- It takes no picture of a browser window that shows a bank, a password or a sign-in page, and none of the whole screen while such a page is in view.
- With Full access, Claudius reads the window in front and the one it used last while you hold the key to talk, and later the apps you name. That is only to wake them up, so that the first look is quick. What it reads then is thrown away at once and is not sent to Claude. Apps that are off limits are never read.
- Text on pages and in files can try to give it orders. It is told to ignore them, but no protection against that is complete. Do not leave it alone with important accounts.
- Pictures of windows and the text you say go to Claude, through your own account. Settings and a diary with your requests stay on your Mac, in `~/Library/Application Support/Claudius`. Claude Code keeps no copy of these conversations on it.

## Install

You need macOS 14 or later, [Node.js](https://nodejs.org) 20 or later, Google Chrome, Apple's command line tools (`xcode-select --install`) and Claude Code, signed in.

1. Get the code:

   ```bash
   git clone https://github.com/ahmed-aa2204608/claudius.git
   ```

2. Get the screen driver. Claudius works through [cua-driver](https://github.com/trycua/cua) 0.85.0 by Cua AI (MIT licence), which is not in this repository. For a Mac with an Apple chip, download [`cua-driver-rs-0.85.0-darwin-arm64.tar.gz`](https://github.com/trycua/cua/releases/download/cua-driver-rs-v0.85.0/cua-driver-rs-0.85.0-darwin-arm64.tar.gz) and check that `shasum -a 256` gives

   ```
   a75c49f955ce780761a2c8e0e831ed6d69785df12e4b08199f8ddafc00144328
   ```

   Unpack it and put `CuaDriver.app` into a folder named `driver` inside `claudius`. Other versions are untested.

3. Install:

   ```bash
   cd claudius && node install.mjs
   ```

This builds the bar, puts Claudius into the Applications folder of your user, and adds the command `/claudius` to Claude Code. On the first start, macOS asks for Accessibility and Screen Recording for Cua Driver, and for the microphone when you first talk.

To remove it again, run `node install.mjs --remove`.

**Try it without risk:** `node start.mjs --practice` opens a practice desk with cards. It cannot touch real apps.

**Windows:** not ready. There is code for it, with a panel in the browser instead of the bar, but it has never been tried on a Windows computer.

## Tests

```bash
npm test
```

These are quick and touch nothing. The other scripts in `test/` use real Claude, open windows and can use your Claude limit; each says at the top what it does.

## How it is built

| Folder | |
|---|---|
| `core/` | The conversation with Claude, safety rules, and the tools for apps, websites and video |
| `mac/` | The bar on the Mac, the shortcuts and the listening (Swift) |
| `panel/` | What the bar shows |
| `start.mjs` | The local service that connects them. It answers only to this computer. |

## Licence

[MIT](LICENSE). The screen driver is a separate program with its own MIT licence.
