// A stand-in for the screen driver, so that tests need no screen, no permission and no app. It has three parts in one file:
//   node --import test/fake-driver.mjs start.mjs     puts itself where Claudius would open the real one
//   node test/fake-driver.mjs serve --socket … --pid-file …     the helper: one made-up app, called Board
//   node test/fake-driver.mjs mcp --socket …         the go-between, which says the same as the real one when its helper is gone
// FAKE_WORLD is a folder. presses.log there has one line for each thing that was really done. The app lives in it, not in the
// helper, as a real app does: it is still there when the helper dies. The file “mode” makes something go wrong once:
// die-look, die-before, die-after (before or after a press was done), hang, or mute (the app does not answer). With FAKE_REFUSE
// the window is covered: a press at a point is refused, and only the numbers of the controls and the real pointer work.
import { spawn } from 'node:child_process'
import { appendFileSync, existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

const me = fileURLToPath(import.meta.url), role = process.argv[1] === me ? process.argv[2] : 'load', arg = n => process.argv[process.argv.indexOf(n) + 1], wait = ms => new Promise(r => setTimeout(r, ms))
const world = process.env.FAKE_WORLD, at = n => path.join(world, n), lines = () => existsSync(at('presses.log')) ? readFileSync(at('presses.log'), 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : []
// Taken by renaming, so that two readers never both get it.
const mode = want => { let m; try { m = readFileSync(at('mode'), 'utf8').trim() } catch { return null } if (!want.includes(m)) return null; try { renameSync(at('mode'), at(`mode-${process.pid}`)); rmSync(at(`mode-${process.pid}`), { force: true }) } catch { return null } return m }

if (role === 'load') {
  const { ScreenDriver } = await import('../core/driver.mjs')
  ScreenDriver.prototype.verify = async () => {}
  ScreenDriver.prototype.open = async function (name) { if (existsSync(at('broken'))) throw new Error('made up: it does not open'); spawn(process.execPath, [me, 'serve', '--socket', path.join(this.dir, `${name}.sock`), '--pid-file', path.join(this.dir, `${name}.pid`)], { detached: true, stdio: 'ignore' }).unref() }
  ScreenDriver.prototype.between = socket => spawn(process.execPath, [me, 'mcp', '--socket', socket], { stdio: ['pipe', 'pipe', 'ignore'] })
}

if (role === 'mcp') readline.createInterface({ input: process.stdin }).on('line', l => {
  const m = JSON.parse(l), say = result => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\n'); if (m.id === undefined) return
  if (m.method === 'initialize') return say({ protocolVersion: '2025-06-18', capabilities: {} })
  const s = net.connect(arg('--socket')); let up = false, done = false; const lost = () => { if (done) return; done = true; say({ isError: true, content: [{ type: 'text', text: up ? 'daemon closed the connection mid-request' : `reconnecting to daemon: launching \`/Applications/CuaDriver.app\` exited Some(1) (socket ${arg('--socket')}). Check that CuaDriver is installed at that path, then run \`cua-driver permissions grant\`.` }] }) }
  s.on('connect', () => { up = true; s.write(JSON.stringify(m.params) + '\n') }).on('error', lost).on('close', lost); readline.createInterface({ input: s }).on('error', () => {}).on('line', x => { done = true; say(JSON.parse(x)); s.end() })
}).on('close', () => process.exit(0))

if (role === 'serve') {
  const B = { x: 100, y: 100, width: 600, height: 400 }, PIC = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q=='
  const windows = [{ pid: 4242, window_id: 77, app_name: 'Board', title: 'Board', is_on_screen: true, layer: 0, z_index: 5, bounds: B }]; let snap = 0, now = ''
  const elements = () => {
    const log = lines(), n = k => log.filter(x => x.name === k).length, text = log.filter(x => x.tool !== 'click' && typeof x.text === 'string').at(-1)?.text ?? ''
    now = `${process.pid.toString(36)}s${++snap}`; const rows = [['AXWindow', 'Board'], ['AXHeading', `Added ${n('Add')}, turned ${n('Turn')}, sent ${n('Send')}`], ['AXButton', 'Add'], ['AXButton', 'Turn'], ['AXButton', 'Send'], ['AXTextField', 'Note', text], ['AXStaticText', 'A board that is only made up']]
    return rows.map(([r, label, value], i) => ({ role: r, label, ...(value !== undefined && { value }), element_index: i, element_token: `${now}:${i}`, parent_index: i ? 0 : null, enabled: true, actions: r === 'AXButton' ? ['AXPress'] : [], frame: i ? { x: 120, y: 100 + i * 40, w: 200, h: 30 } : { x: 100, y: 100, w: 600, h: 400 } }))
  }
  const did = x => appendFileSync(at('presses.log'), JSON.stringify({ ...x, at: Date.now(), by: process.pid }) + '\n'), fall = () => { process.kill(process.pid, 'SIGKILL') }
  const answer = async ({ name, arguments: a = {} }) => {
    const ok = (data = {}, text = '', image) => ({ isError: false, structuredContent: data, content: [{ type: 'text', text }, ...(image ? [{ type: 'image', data: image, mimeType: 'image/jpeg' }] : [])] }), no = text => ({ isError: true, structuredContent: {}, content: [{ type: 'text', text }] })
    if (mode(['hang'])) await wait(1e9)
    if (name === 'check_permissions') return ok({ accessibility: true, screen_recording: true, secure_event_input_enabled: false })
    if (name === 'list_apps') return ok({ apps: [{ name: 'Board', bundle_id: 'com.example.board', running: true, pid: 4242 }] })
    if (name === 'list_windows') return ok({ windows: !a.pid || a.pid === 4242 ? windows : [] })
    if (name === 'get_window_state') {
      if (mode(['die-look'])) fall()
      if (mode(['mute'])) { await wait(3200); return ok({ elements: [], truncated: true, window_bounds: B }) }
      await wait(15); return ok({ elements: a.max_elements === 1 || a.include_accessibility_tree === false ? [] : elements(), window_bounds: B, screenshot_width: 600, screenshot_height: 400 }, '', a.include_screenshot ? PIC : null)
    }
    if (name === 'run_steps') {
      const { tool, args } = a.steps[0], [from, i] = String(args.element_token ?? ':').split(':'); if (args.element_token && from !== now) return no('stale_element_token: read the window again')
      if (process.env.FAKE_REFUSE && args.x !== undefined) return no('background_unavailable: the window is covered')
      if (mode(['die-before'])) fall()
      await wait(tool === 'click' ? 35 : 20); did({ tool, name: args.element_token ? elements()[i]?.label : args.x !== undefined ? 'a point' : undefined, ...(args.text !== undefined && { text: args.text }), ...(args.value !== undefined && { text: args.value }), ...(args.key && { key: args.key }) })
      if (mode(['die-after'])) fall()
      return ok({ steps: [{ ok: true }] })
    }
    if (name === 'get_desktop_state') return ok({ screenshot_width: 1280, screen_width: 1280 }, '', PIC)
    if (name === 'click') { did({ tool: 'the real pointer', name: 'a point of the screen' }); return ok() }
    return ok()
  }
  let tail = Promise.resolve(); net.createServer(s => { s.on('error', () => {}); readline.createInterface({ input: s }).on('error', () => {}).on('line', l => { tail = tail.then(() => answer(JSON.parse(l))).then(r => s.write(JSON.stringify(r) + '\n')).catch(() => s.destroy()) }) }).listen(arg('--socket'))
  writeFileSync(arg('--pid-file'), String(process.pid)); process.on('SIGTERM', () => process.exit(0))
}
