// Changing words, with a stand-in for Claude.
import assert from 'node:assert/strict'
import test from 'node:test'
import { pronouns, swap } from '../core/reword.mjs'

test('“her” after a small word is looked at twice when a word follows, and the rule says that the noun decides', async () => {
  const rows = [...Array.from({ length: 20 }, () => 'They saw her garden there.'), ...Array.from({ length: 4 }, () => 'She went to her garden there.')], twice = []; let rule = ''
  const many = { run: async jobs => { for (const j of jobs) { rule = j.system; const whole = /Below are paragraphs/.test(j.system); if (whole) twice.push(j.text); const l = [...j.text.matchAll(whole ? /\[(\d+):/g : /^(\d+) /gm)].map(m => m[1]); const him = /^(\w) = him/m.exec(j.system)[1], his = /^(\w) = his/m.exec(j.system)[1]; j.take(l.map(n => n + (whole || !/went to/.test(j.text.split('\n')[n - 1]) ? his : him)).join(' ')) } } }
  const r = await swap(rows.map(text => ({ text })), { words: pronouns('she', 'he').filter(w => w.from === 'her') }, { many, still: () => true })
  assert.match(rule, /no noun of its own follows/); assert.match(rule, /went to \[her\] garden/); assert.ok(twice.some(t => /went to \[\d+:her\] garden/.test(t))); assert.ok(r.changes.length === 24 && r.changes.every(c => c.put === 'his'))
})

test('a new name leaves addresses for mail and the web alone and names them, unless the whole address is given', async () => {
  const rows = [{ text: 'Glowbox is new. Write to hello@glowbox.test or see https://glowbox.test/shop and www.glowbox.test. Ask for Glowbox.' }], how = { many: { run: async () => {} }, still: () => true }
  const r = await swap(rows, { words: [{ from: 'Glowbox', to: 'Lumen' }] }, how); assert.deepEqual([r.changes.map(c => c.put), r.left.length, r.found], [['Lumen', 'Lumen'], 3, 5])
  const w = await swap(rows, { words: [{ from: 'hello@glowbox.test', to: 'hello@lumen.test' }] }, how); assert.deepEqual([w.changes.map(c => c.put), w.left.length], [['hello@lumen.test'], 0])
})
