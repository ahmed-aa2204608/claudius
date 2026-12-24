// Claudius's own browser: sign-ins are kept, and the browser of an earlier version is taken over. Uses a made-up home folder. No Claude involved.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { spareChrome } from './spare.mjs'

const h = mkdtempSync(path.join(os.tmpdir(), 'qh-keep-')), dir = path.join(h, 'Library/Application Support/CuaDriver/BrowserProfiles/quickhand'); mkdirSync(dir, { recursive: true })
const { ClaudiusChrome } = await import('../core/chrome.mjs'), checks = [], ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, extra) }, wait = ms => new Promise(r => setTimeout(r, ms))
setTimeout(() => { console.log('ERROR took too long'); process.exit(1) }, 40000)
const srv = http.createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html', ...(q.url === '/in' && { 'set-cookie': 'who=me; Max-Age=9999; HttpOnly' }) }).end(`<title>${q.url}</title>cookie:${q.headers.cookie ?? 'none'}`)); await new Promise(r => srv.listen(0, '127.0.0.1', r)); const base = `http://127.0.0.1:${srv.address().port}`
const make = () => new ClaudiusChrome({ call: async () => ({ data: {} }) }), alive = p => { try { process.kill(p, 0); return true } catch { return false } }
const see = async (c, u) => { const t = await c.window(), cdp = (method, params) => c.call('browser_cdp', { tab_id: t, method, params }); await cdp('Page.navigate', { url: base + u }); await wait(400); return (await cdp('Runtime.evaluate', { expression: 'document.body.innerText', returnByValue: true })).data.result?.result?.value }
const real = process.env.HOME; let spare
try {
  spare = await spareChrome({ dir }, `${base}/half-finished`); process.env.HOME = h        // the way earlier versions left it: open, with a port
  let c = make(); ok('takes over the browser of an earlier version', await c.connect() === null && c.child === undefined && (await c.tabs()).some(t => t.title === '/half-finished')); ok('and works in it', await see(c, '/in') === 'cookie:none'); let pid = c.pid; await c.end(); ok('closes it properly at the end', !alive(pid))
  c = make(); ok('starts its own after that', await c.connect() === null && !!c.child && c.pid !== pid); ok('sign-ins are kept', await see(c, '/') === 'cookie:who=me')
  const two = make(); ok('a second copy is told why it cannot start', /Another copy/.test(await two.connect())); ok('the first copy still works', await see(c, '/') === 'cookie:who=me'); await c.end()
  // An old file whose port now belongs to another Chrome, such as the person's own.
  process.env.HOME = real; const other = await spareChrome(); writeFileSync(path.join(dir, 'DevToolsActivePort'), readFileSync(path.join(other.dir, 'DevToolsActivePort'))); process.env.HOME = h
  c = make(); await c.connect(); const theirs = Number(execFileSync('sh', ['-c', `pgrep -f "user-data-dir=${other.dir} " | head -1`], { encoding: 'utf8' })); ok('never takes over another Chrome', c.joined && !!c.child && c.pid !== theirs && alive(theirs)); await c.end(); process.env.HOME = real; other.close()
} catch (e) { console.log('ERROR', e.stack); checks.push(false) }
process.env.HOME = real; spare?.close(); srv.close(); rmSync(h, { recursive: true, force: true }); console.log(`keep: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.every(Boolean) && !existsSync(h) ? 0 : 1)
