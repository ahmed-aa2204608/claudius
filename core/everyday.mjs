// The browser the person uses every day, for opening an address there the way a
// link in a mail would. Nothing else is done with it.
import { execFile, spawn } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'

const run = promisify(execFile), ASK = `ObjC.import('AppKit'); const u = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString('https://example.com')); const b = $.NSBundle.bundleWithURL(u); JSON.stringify({ app: u.path.js, program: b.executablePath.js, bundle_id: b.bundleIdentifier.js })`
export async function everydayBrowser() {
  if (process.env.CLAUDIUS_NO_EVERYDAY) return null        // tests must never reach the person's own browser
  if (process.platform !== 'darwin') return null
  // Tests use a throwaway browser instead of the person's own.
  if (process.env.CLAUDIUS_EVERYDAY) { const { dir, pid } = JSON.parse(process.env.CLAUDIUS_EVERYDAY); return { bundle_id: 'com.google.Chrome', pid, name: 'Google Chrome', open: async url => { spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [`--user-data-dir=${dir}`, url], { detached: true, stdio: 'ignore' }).unref() } } }
  try {
    const { app, program, bundle_id } = JSON.parse((await run('osascript', ['-l', 'JavaScript', '-e', ASK])).stdout)
    // Claudius's own browser can be the same program. Starting it by its file hands the address to the person's own copy, whichever others are open.
    const direct = /^(com\.google\.Chrome|com\.microsoft\.edgemac|com\.brave\.Browser|com\.vivaldi\.Vivaldi)$/.test(bundle_id)
    return { bundle_id, name: path.basename(app, '.app'), open: async url => { if (direct) spawn(program, [url], { detached: true, stdio: 'ignore' }).unref(); else await run('open', ['-b', bundle_id, url]) } }
  } catch { return null }
}
