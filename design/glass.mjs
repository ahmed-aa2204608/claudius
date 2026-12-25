// Makes the pictures of the logo from glass.html: mac/icon-*.png for the app icon, mac/asleep.png for the bar before its page is
// there, and panel/glass.js with the empty glass in its four colours and its shadow. Needed only when the logo changes.
// Usage: node design/glass.mjs   (draws in a hidden Chrome of its own)
import { execFile } from 'node:child_process'
import { copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'; import path from 'node:path'; import { fileURLToPath, pathToFileURL } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, '..'), chrome = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const draw = (w, more, as = 'image/png') => new Promise((yes, no) => { const own = mkdtempSync(path.join(os.tmpdir(), 'claudius-logo-'))
  execFile(chrome, ['--headless=new', `--user-data-dir=${own}`, '--no-first-run', '--enable-unsafe-swiftshader', '--force-device-scale-factor=1', '--virtual-time-budget=8000', '--dump-dom', `${pathToFileURL(path.join(here, 'glass.html'))}#w=${w}&as=${as}&${more}`], { maxBuffer: 1e8 }, (e, out) => { rmSync(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); const m = /<pre id="out">data:([^;]+);base64,([^<]+)</.exec(out ?? ''); m && m[1] === as ? yes(Buffer.from(m[2], 'base64')) : no(e ?? new Error(`no picture for ${more}`)) }) })
// Small pictures get a thicker rim and fewer, larger leaves, so that they stay clear.
const SMALL = { 1024: '', 512: '', 256: 'rim=1.1', 128: 'rim=1.25&big=1.06', 64: 'rim=1.5&big=1.12', 32: 'rim=1.9&big=1.2&leaves=4', 16: 'rim=2.2&big=1.3&leaves=3' }
for (const [w, more] of Object.entries(SMALL)) writeFileSync(path.join(root, 'mac', `icon-${w}.png`), await draw(w, `mode=icon&${more}`))
copyFileSync(path.join(root, 'mac', 'icon-64.png'), path.join(root, 'panel', 'icon.png'))        // for the tab of the browser panel
writeFileSync(path.join(root, 'mac', 'asleep.png'), await draw(168, 'mode=glass&tint=3&rim=1.3'))
const panes = {}; for (const [i, name] of ['clay', 'gold', 'fine', 'off'].entries()) panes[name] = (await draw(224, `mode=glass&tint=${i}&rim=1.3`, 'image/webp')).toString('base64')
panes.shade = (await draw(168, 'mode=shade', 'image/webp')).toString('base64')
writeFileSync(path.join(root, 'panel', 'glass.js'), `// The empty glass of the logo in its four colours, and its shadow. Made by design/glass.mjs, not by hand.
const read = s => createImageBitmap(new Blob([Uint8Array.from(atob(s), c => c.charCodeAt(0))], { type: 'image/webp' }))
export const GLASS = Object.fromEntries(await Promise.all(Object.entries({
${Object.entries(panes).map(([k, v]) => `  ${k}: '${v}'`).join(',\n')}
}).map(async ([k, v]) => [k, await read(v)])))
`)
console.log('made')
