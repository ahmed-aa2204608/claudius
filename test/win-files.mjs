// Files on a real Windows computer, with the real helper: change, undo, what is open, what stays closed. Only sample files that are
// made here, in a folder of their own under Documents, which is removed at the end. No Claude and no Office program is started.
//   node test/win-files.mjs            in the real Documents folder
//   node test/win-files.mjs <folder>   in “Documents” inside this folder, and nowhere else
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

if (process.platform !== 'win32') { console.log('This one is only for Windows.'); process.exit(3) }
const dir = mkdtempSync(path.join(os.tmpdir(), 'qh-files-')); process.env.CLAUDIUS_HOME = path.join(dir, 'home')
const { Files } = await import('../core/files.mjs'), { Change } = await import('../core/change.mjs'), { Paper } = await import('../core/paper.mjs'), { helper } = await import('../core/os/win.mjs'), fresh = await import('../core/fresh.mjs')
const wait = ms => new Promise(r => setTimeout(r, ms)), checks = [], short = x => String(typeof x === 'string' ? x : JSON.stringify(x) ?? '').replace(/\s+/g, ' ').slice(0, 260)
const ok = (n, good, extra = '') => { checks.push(!!good); console.log(good ? 'PASS' : 'FAIL', n, short(extra)) }, tell = (n, x) => console.log('    ', n, short(x)), part = async (n, f) => { console.log(`\n${n}`); try { await f() } catch (e) { ok(`${n}: ${e.message}`, false, e.stack?.split('\n')[1]) } }
const other = process.argv[2] && path.resolve(process.argv[2]); if (other) mkdirSync(path.join(other, 'Documents'), { recursive: true }); const files = new Files(other ? { user: other, ask: async (q, a, ms) => q === 'places' ? { ok: false } : helper.ask(q, a, ms) } : {}), change = new Change({ files, one: async () => { throw new Error('Claude was asked') } }); let own = null, holder = null

try {
  const where = await helper.ask('places', {}, 10000); ok('the helper names the real folders', where.ok && !!where.documents, where.ok ? 'yes' : where); const docs = await files.folder('Documents'); if (other) tell('Documents of this test:', docs.toLowerCase() === path.join(realpathSync.native(other), 'Documents').toLowerCase() ? 'the one in the given folder' : 'NOT the one that was given'); else ok('Documents is the one that Windows uses', docs.toLowerCase() === realpathSync.native(where.documents).toLowerCase())
  if (other && !docs.toLowerCase().startsWith(realpathSync.native(other).toLowerCase())) throw new Error('the test folder is not used, so nothing is written')
  const online = /onedrive/i.test(docs); tell('Documents lies in OneDrive:', online ? 'yes' : 'no'); for (let i = 0; !own; i++) { const p = path.join(docs, `Claudius sample files${i ? ` ${i}` : ''}`); if (!existsSync(p)) { mkdirSync(p); own = p } }
  const put = (name, b) => { const at = path.join(own, name); writeFileSync(at, b); const no = files.give([at]); if (no) throw new Error(no); return at }, go = (file, steps, more = {}) => change.call('change_file', { file, ...(steps && { steps }), ...more }), left = () => readdirSync(own).filter(n => /\.new$|^~|\.tmp$/i.test(n)), rights = at => execFileSync('icacls', [at], { encoding: 'utf8' }).replace(at, '').trim()

  await part('change a closed file, and take it back', async () => {
    const made = { 'Sample letter.docx': [fresh.word({ text: '# Letter\n\nThe blue door is open.' }), 'word', /green door/], 'Sample list.xlsx': [fresh.book({ sheets: [{ name: 'List', rows: [['Item', 'Colour'], ['Door', 'blue'], ['Roof', 'red']] }] }), null, null], 'Sample slides.pptx': [fresh.deck({ slides: [{ title: 'The blue door', body: ['one', 'two'] }] }), 'deck', /green door/] }
    for (const [name, [bytes, kind, want]] of Object.entries(made)) {
      const at = put(name, bytes), had = rights(at); let t = Date.now(), r = await go(name, [{ do: 'swap', words: [{ from: 'blue', to: 'green' }] }]); const ms = Date.now() - t, now = readFileSync(at); ok(`${name}: changed`, /Saved/.test(r.outcome ?? '') && !now.equals(bytes), r.error ?? `${ms} ms, ${r.did}`)
      if (kind) ok('  the new words are in it', want.test(new Paper(now, kind).list('all').map(p => p.text).join(' '))); else ok('  the new word is in it', /green/.test((await change.call('outline_file', { file: name, at: 'List!A1:B3' })).outline ?? ''))
      ok('  who may use it is as before', rights(at) === had); ok('  nothing else was left in the folder', !left().length, left()); t = Date.now(); r = await go(name, null, { undo: true }); ok('  taken back, byte for byte', readFileSync(at).equals(bytes), r.error ?? `${Date.now() - t} ms`)
    }
  })
  await part('a file that another program has open', async () => {
    const name = 'Sample open.docx', at = put(name, fresh.word({ text: 'One.' })), old = readFileSync(at), step = [{ do: 'set', at: 1, text: 'Two.' }]
    holder = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '$f = [IO.File]::Open($env:SAMPLE, "Open", "ReadWrite", "ReadWrite"); [Console]::Out.WriteLine("held"); [void][Console]::In.ReadLine(); $f.Close()'], { env: { ...process.env, SAMPLE: at }, stdio: ['pipe', 'pipe', 'ignore'], windowsHide: true })
    await new Promise((yes, no) => { holder.stdout.once('data', yes); holder.once('exit', () => no(new Error('the file could not be held open'))); setTimeout(() => no(new Error('nobody held the file')), 15000).unref() }); const t = Date.now(), who = await helper.ask('holders', { path: at }); tell('holders', [who.list?.map(x => [x.exe ?? x.name, x.pid]), `${Date.now() - t} ms`])
    let r = await go(name, step); ok('it is not written over', readFileSync(at).equals(old) && !!r.error, r.error ?? r.outcome); r = await go(name, step, { copy: true }); ok('a copy beside it is allowed', /\(changed\)/.test(r.outcome ?? ''), r.error ?? r.outcome); holder.stdin.end('\n'); await new Promise(y => holder.once('exit', y)); holder = null; await wait(200)
    r = await go(name, step); ok('closed again, it is changed', /Saved/.test(r.outcome ?? ''), r.error ?? r.outcome)
  })
  await part('reading, and what stays closed', async () => {
    const at = put('Sample notes.txt', 'Grüße, مرحبا\r\nsecond line\r\n'); let r = await files.call('read_file', { file: 'Sample notes.txt' }); ok('a text with other letters', /Grüße, مرحبا/.test(JSON.stringify(r)), r.error ?? 'read')
    ok('all of Documents is too much for one word', !files.hear('Look through my Documents folder').length && !files.hear(`Read everything in ${docs}`).some(f => f.folder)); const f = files.hear(`Look in ${own}`); ok('this one folder may be named', f.length === 1 && f[0].folder, f.map(x => x.name)); r = await files.call('scan_files', { files: [f[0]?.id] }); ok('  and looked through', /Sample letter/.test(JSON.stringify(r)), r.error ?? 'yes')
    const hidden = path.join(dir, 'private'); mkdirSync(hidden); writeFileSync(path.join(hidden, 'diary.txt'), 'closed'); const way = path.join(own, 'way in'); symlinkSync(hidden, way, 'junction'); ok('no way through a folder link into AppData', !files.hear(`read ${path.join(way, 'diary.txt')}`).length && !!files.give([path.join(way, 'diary.txt')])); rmSync(way)
    const no = ['C:\\Windows\\win.ini', '\\\\localhost\\c$\\Windows\\win.ini', `${at}:hidden`, `\\\\?\\${at}`, path.join(process.env.APPDATA ?? '', 'x.txt'), 'CON', `${at}.`].map(p => [p, files.check(p)]).filter(([, c]) => c.at); ok('Windows, other computers, streams and device names', !no.length, no.map(([p]) => p))
    let s = ''; try { s = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '(New-Object -ComObject Scripting.FileSystemObject).GetFile($env:SAMPLE).ShortPath'], { env: { ...process.env, SAMPLE: at }, encoding: 'utf8', windowsHide: true }).trim() } catch {} if (/~\d/.test(s)) { const c = files.check(s); ok('a short name leads to the same file', c.at?.toLowerCase() === realpathSync.native(at).toLowerCase(), c.no ?? 'yes') } else tell('left out:', 'this disk has no short names')
  })
  await part('pictures and new files', async () => {
    const r = await change.call('make_file', { name: 'Claudius sample new.docx', text: '# New\n\nMade by a test.' }); const at = r.name && [path.join(docs, r.name), path.join(docs, 'Claudius', r.name)].find(p => existsSync(p)); ok('a new file is made', !!r.name, r.error ?? r.name); if (at) rmSync(at); else if (r.name) tell('please remove by hand:', r.name)
    const bmp = Buffer.alloc(54 + 48 * 48 * 3, 90); bmp.write('BM', 0); bmp.writeUInt32LE(bmp.length, 2); bmp.writeUInt32LE(0, 6); bmp.writeUInt32LE(54, 10); bmp.writeUInt32LE(40, 14); bmp.writeInt32LE(48, 18); bmp.writeInt32LE(48, 22); bmp.writeUInt16LE(1, 26); bmp.writeUInt16LE(24, 28); bmp.fill(0, 30, 54); put('Sample dot.bmp', bmp); const p = await files.call('read_file', { file: 'Sample dot.bmp' }); ok('a small picture is shown', !p.error && /image/.test(Object.keys(p).join() + JSON.stringify(p).slice(0, 400)), p.error ?? Object.keys(p))
  })
} finally {
  holder?.kill(); if (own) rmSync(own, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); helper.close?.(); rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  console.log(`\nwin-files: ${checks.filter(Boolean).length}/${checks.length}`); process.exit(checks.length && checks.every(Boolean) ? 0 : 1)
}
