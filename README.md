<img src="mac/icon-256.png" width="112" alt="The Claudius logo: a laurel wreath in glass on orange">

# Claudius

A small helper that sits at the top of your Mac's screen and does things for you in apps and on websites. You tell it what you want by typing or talking, watch it work, and can change its mind, pause it or stop it at any moment. It runs on [Claude Code](https://claude.com/claude-code), with your own Claude account.

This is an independent hobby project. It is not made by Anthropic.

## What it does

- **Works in apps and websites.** It clicks, types, scrolls and reads. A pointer shows where. Websites open in the browser you use every day, with your own tabs and sign-ins, and there is nothing to set up. Games and drawing by hand need quicker hands, so those open in a separate browser window.
- **Listens while it works.** A new message changes the task without starting over. "No, wait" holds everything at once.
- **Hold ⌃⌘ and talk.** Let go to send. Rest the mouse on something and say "what's this?" or "click this".
- **Shows its steps.** Longer tasks have a list of steps that you can skip or add to.
- **Keeps trying.** When one way does not work it takes another, and it stops when you say so, when nothing new helps, or when a rule forbids it. If Claude breaks off, the job goes on where it stood. Before a longer job counts as done, a second look goes through what you asked for, part by part, and sends it back for what is missing.
- **Shows you what only you can do,** such as signing in or a switch in the settings of the Mac. It opens the place, draws on the exact spot, waits until you have done it, and goes on.
- **Does small things at once,** without asking Claude: "volume to 50%", "open Notes", "stop the video", "skip the ad".
- **Remembers what you tell it to.** "Remember that I like short answers", "forget that ...". The list is yours to edit.
- **Finds what you did before.** "What was that article from yesterday?" What you asked and what it answered is kept for 90 days, on your Mac only. You can search it and delete it.
- **Reads files you give it or name:** PDF, Word, Excel, PowerPoint, text, tables and pictures, also the pictures inside a document. It finds the page. Give it a folder, and it compares or searches all the files in it at once.
- **Changes Word, Excel and PowerPoint files, and makes new ones:** “change all the pronouns in this file from male to female”, “add a column with the tax and a chart”, “add a slide before the last one”. It works in the file itself, so a hundred pages take less than a minute, and fonts, links, notes and comments stay. It can add real headings, a table of contents and captions, put slides in another order, and mark the rows that meet a rule. After each change it reads the finished file and tells you what is left, such as an old name or price that still stands somewhere. Say “put it back” to undo.
- **Watches videos** and tells you what was in them, and draws on the screen to show you where to click.
- **Works on the side.** "Meanwhile, find three quiet hotels and put them in a file." A helper does that in the background while you go on with something else. Two work at a time. You can ask how they are doing, tell them something, pause or stop each one.
- **Does things at a certain time:** "every weekday at 9, check this page for news", "in 20 minutes ...". It asks you before it makes a schedule. Schedules run only while Claudius is open, and it tells you what was missed.
- **Answers in text only.** It never talks.

| Keys | |
|---|---|
| Hold ⌃⌘ | Talk; let go to send |
| Hold ⌥⌘ on the left | Dictate into the field with the cursor, in any app; switch it on under Settings, Voice |
| ⌃⌥Space | Show or hide the bar (you can change this) |
| ⌃⌥Esc | Stop |
| ⌘D | Switch between typing and the open microphone |

## Safety

Claudius controls your computer, so read this first.

- It asks before it uses an app, unless you choose **Just do it** in Settings, under Access. Then it no longer asks. Use it only if you are fine with that.
- After you say no to a step, it does not ask for it again in that job or try it in another way. Other steps of that job that would need your yes are left out as well, and it tells you which. If it is not certain whether something was sent, it is not sent again without a yes that you press yourself. Checks that ask whether you are a robot are never answered by it, as far as it can recognise them.
- Some things are off limits in code, whatever Claude decides: password managers, banking and wallet apps, terminals, System Settings and the permission questions of macOS. It does not type into password fields.
- Before risky buttons such as Send, Pay or Delete it asks. With “Just do it” it counts down instead, and you can stop it. It knows these words in several languages. In your own browser, a button that pays or orders, as far as its words, its price or the page show it, waits for you to press yes, however long that takes. In parts of a page that come from another site it asks once before it uses them (with “Just do it” it does not ask), and wherever such a part may take a payment, every press waits for your yes and it types nothing. It does not fill in card numbers.
- In your own browser it reads the address of the page again before every press. If the address is not known, if it is a site that is off limits, or if the page or what stands in its fields changed while you were asked, it presses nothing. It works only in the tab that it looked at last: when you go to another tab, it stops and does not read, type or press there until it is asked to. It uses no private windows and no buttons of the browser itself, except the address line, Back and your tabs.
- When you ask about the page in front of you ("what does this page say?"), the text of that page goes to Claude together with your words. Unless you chose “Just do it”, you are asked for each website first.
- It takes no picture of a browser window that shows a bank, a password or a sign-in page, and none of the whole screen while such a page is in view.
- With “Just do it”, Claudius reads the window in front and the one it used last while you hold the key to talk, and later the apps you name. That is only to wake them up, so that the first look is quick. What it reads then is thrown away at once and is not sent to Claude. Apps that are off limits are never read.
- A helper works only with files that you gave or named for its job, and in browser tabs of its own. It cannot use your apps or your own browser. Its questions never run out into a yes, also with “Just do it”: they wait until you press a button. When it has files of yours, it cannot search the web, so that nothing in them can get out that way. When Claude wrote its job after looking at your files or apps, it asks before its first search, unless the search holds only your own words. A scheduled job has the same limits.
- The jobs of helpers that are at work, and your schedules, stand in files in Claudius's own folder. A schedule that holds a password is refused. Claude cannot change, run or delete a schedule without your own word for it or a pressed yes.
- It reads only files that you handed over or named yourself. A folder that you drop, or name by its whole path, gives the files in it, but not a large one such as Documents. A file name inside a text that you paste on further lines does not count. Hidden folders, the Library folder, key files and lists of passwords stay closed even then.
- Before it changes a file, it keeps the old version in its own folder, for 30 days and 1 GB at most. A file that is open in a program is not touched until it is saved and closed there. Signed files are only changed as a copy, and files with a password not at all.
- Text on pages and in files can try to give it orders. It is told to ignore them, but no protection against that is complete. Do not leave it alone with important accounts.
- Pictures of windows and the text you say go to Claude, through your own account. So does the text of a file that you give it to read. Settings, a diary without your words, the last 90 days of requests and answers, and a log of each step from the last 30 days stay on your Mac, in `~/Library/Application Support/Claudius`. Of work in a file, the log has only the kind of change and its place, never what stands in the file. While a job runs, a small file keeps what was asked, what was done and which files belong to it, so that you can go on with it after Claudius was closed; deleting the history deletes that too. Lines that look like a password, a code or a card number are left out of them, as far as it can tell. It leaves out too much rather than too little, but it cannot know every secret. When you ask about something from before, the lines that fit go to Claude again. So that faults can be found and a broken-off job can go on, Claude Code also keeps its own copy of these conversations, in `~/.claude/projects`. That copy cannot be filtered, so a password that you say or type to Claudius is in it, and so are the pictures of windows that Claude was shown. Deleting the history in Claudius does not delete these copies: Claude Code clears them away by itself after some weeks, and you can delete them there by hand. The setting `log` switches off both the log and this copy, from the next conversation on. `node start.mjs faults` lists from the log what went wrong.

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

## Windows (preview)

The Windows version is new and much less tried than the one for the Mac. Expect mistakes, and watch it while it works.

You need Windows 11, [Node.js](https://nodejs.org) 22 or later, Claude Code, signed in (type `claude` once in PowerShell), and Google Chrome or Microsoft Edge. If `win\app` holds no finished bar, you also need the [.NET SDK](https://dotnet.microsoft.com/download) to build it. In PowerShell, in the folder with the code:

```powershell
node install.mjs
```

This needs no administrator rights. It fetches the screen driver, checks its checksum and signature, puts Claudius into `%LOCALAPPDATA%\Programs\Claudius`, and adds it to the Start menu and `/claudius` to Claude Code. It does not start by itself when you sign in, unless you switch that on. Run it again to update: it closes Claudius, and opens it again if it was open. If that fails, the old version stays. `node install.mjs remove` takes everything away except your settings, which are in `%LOCALAPPDATA%\Claudius`.

| Keys | |
|---|---|
| Ctrl+Alt+Space | Show or hide the bar. If another program has these keys, the bar takes others and shows them in Settings |
| Hold Right Ctrl | Talk; let go to send |
| Esc twice | Stop |

Websites open in a separate browser that belongs to Claudius and starts empty, so sign in there once where you need to. If the installer says that Claude Code is too old, type `claude update` and run it again.

Not there yet: working inside your own browser, dictating into other apps, small programs that Claude writes for a job, and changing a document while it is open in Word, Excel or PowerPoint. Programs that run as administrator cannot be used, and Windows asks its own questions about administrator rights only to you.

## Tests

```bash
npm test              # the unit tests, two minutes
npm run test:all      # everything that needs neither the screen nor Claude, eight minutes
```

`test:all` runs the scripts in `test/` side by side, each with its own folder and port, and ends with one table. It lists what it left out, and why. Two options add more:

| Option | Adds |
|---|---|
| `-- --screen` | Tests that open windows. They run one by one, and only while nobody is using the Mac. |
| `-- --claude` | Tests with the real Claude. They use your Claude limit. |

`npm run test:all -- --list` shows the names, and `-- --only page,side` runs only some of them. Each script says at the top what it does.

## How it is built

| Folder | |
|---|---|
| `core/` | The conversation with Claude, safety rules, and the tools for apps, websites and video |
| `mac/` | The bar on the Mac, the shortcuts and the listening (Swift) |
| `panel/` | What the bar shows |
| `start.mjs` | The local service that connects them. It answers only to this computer. |

## Licence

[MIT](LICENSE). The screen driver is a separate program with its own MIT licence.
