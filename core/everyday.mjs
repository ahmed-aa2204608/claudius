// The browser the person uses every day: which one it is, which running copy is theirs, and handing an address to it the
// way a link in a mail would. Reading and pressing in it is in theirs.mjs.
import { execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile), ASK = `ObjC.import('AppKit'); const u = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString('https://example.com')); const b = $.NSBundle.bundleWithURL(u); JSON.stringify({ app: u.path.js, program: b.executablePath.js, bundle_id: b.bundleIdentifier.js })`
const FRONT = pid => `ObjC.import('AppKit'); const a = $.NSRunningApplication.runningApplicationWithProcessIdentifier(${pid}); !!a.js && a.activateWithOptions(3)`
// Families whose program file hands an address to the copy that is running already.
const DIRECT = /^(com\.google\.Chrome|com\.microsoft\.edgemac|com\.brave\.Browser|com\.vivaldi\.Vivaldi)$/, HOLD = 60000
const start = (program, args) => { spawn(program, args, { detached: true, stdio: 'ignore' }).unref() }

// The person's own copy among all that run: Claudius's separate browser and those of other tools can be the same program,
// but they have a folder of their own on their command line. Parts of a browser have a type there.
export const mainProcess = (list, program) => { for (const l of String(list).split('\n')) { const m = /^\s*(\d+)\s+(.*)$/.exec(l); if (m && (m[2] === program || m[2].startsWith(`${program} `)) && !/ --(?:user-data-dir|type|headless|remote-debugging-pipe)\b/.test(m[2])) return Number(m[1]) } return null }

let kept = null
export async function everydayBrowser() {
  // Tests must never reach the person's own browser. One that starts afresh has none, unless it brings its own.
  if (process.env.CLAUDIUS_NO_EVERYDAY || (process.env.CLAUDIUS_FRESH && !process.env.CLAUDIUS_EVERYDAY)) return null
  if (process.platform !== 'darwin') return null
  // Tests use a throwaway browser instead of the person's own.
  if (process.env.CLAUDIUS_EVERYDAY) { const { dir, pid } = JSON.parse(process.env.CLAUDIUS_EVERYDAY); return browser({ app: 'Google Chrome.app', program: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', bundle_id: 'com.google.Chrome' }, [`--user-data-dir=${dir}`], pid) }
  // Asking the Mac takes a moment, and the answer hardly ever changes.
  if (!kept || Date.now() - kept.at > HOLD) { const of = run('osascript', ['-l', 'JavaScript', '-e', ASK]).then(r => browser(JSON.parse(r.stdout)), () => null), mine = kept = { at: Date.now(), of }; of.then(b => { if (!b && kept === mine) kept = null }) }
  return kept.of
}
function browser({ app, program, bundle_id }, extra = [], pid = null) {
  const direct = DIRECT.test(bundle_id), alive = p => { try { process.kill(p, 0); return true } catch { return false } }; let known = pid
  const b = { bundle_id, name: path.basename(app, '.app'), known: direct, pid: pid ?? undefined,
    open: async url => { if (direct) start(program, [...extra, url]); else await run('open', ['-b', bundle_id, url]) },
    // The number of the running program, or null when it is closed.
    process: async () => { if (known && alive(known)) return known; const { stdout } = await run('ps', ['-axww', '-o', 'pid=,args='], { maxBuffer: 1 << 24 }).catch(() => ({ stdout: '' })); return known = mainProcess(stdout, program) },
    // Brings it to the front by its process number, because the Mac could take another copy of the same program. Starts it if it is closed.
    front: async () => { const p = await b.process(); if (!p) { if (direct) start(program, extra); else await run('open', ['-b', bundle_id]); return true } return (await run('osascript', ['-l', 'JavaScript', '-e', FRONT(p)]).catch(() => ({ stdout: '' }))).stdout.trim() === 'true' } }
  return b
}
