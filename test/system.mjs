// What the unit tests need to know about the system they run on. Importing it also keeps the real Windows helper out of them: it would
// answer with what this computer does right now, such as which window is in front, and the stand-ins would no longer be the whole world.
import assert from 'node:assert/strict'
import { statSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

export const windows = process.platform === 'win32'
process.env.CLAUDIUS_SHELL ??= path.join(os.tmpdir(), 'no-helper-in-tests', 'none.exe')

// A stand-in for a program such as Claude, written in JavaScript (CommonJS). Gives the path to start it by. A Mac goes by the first line.
// Windows cannot start a script at all, so Claudius puts Node in front of whatever ends in .cjs (startOf in core/os/claude.mjs).
export function program(file, code) { const at = `${file}.cjs`; writeFileSync(at, `#!${process.execPath}\n${code}`, { mode: 0o755 }); return at }

// Only this user may read it. On a Mac the mode of the file says so. Windows has no such modes, and Node reports 666 or 444 for everything:
// there the folder of the person protects what is in it, because Windows lets no other ordinary user into it.
export const mode = at => statSync(at).mode & 0o777
export function onlyMine(at, want = statSync(at).isDirectory() ? 0o700 : 0o600) { if (!windows) assert.equal(mode(at), want, at); else assert.ok(statSync(at), at) }
