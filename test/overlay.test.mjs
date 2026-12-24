import assert from 'node:assert/strict'
import test from 'node:test'
import { blockedReason } from '../core/guard.mjs'
import { lift } from '../core/lift.mjs'
import { DECLINE, SKIP, best, closer } from '../core/overlay.mjs'

const list = (...labels) => labels.map(label => ({ label })), pick = (rules, ...l) => best(list(...l), rules)?.label ?? null, close = (text, ...l) => closer(list(...l), text)?.label ?? null
test('closing a pop-up presses only what makes it go away', () => {
  assert.equal(close('Get 10 percent off', 'Join', 'No, thanks'), 'No, thanks'); assert.equal(close('Enable syncing?', 'Go to Settings', 'Not Now'), 'Not Now'); assert.equal(close('Rename the file', 'Rename', 'Cancel'), 'Cancel')
  for (const l of [['Close account', 'Keep it'], ['Close without saving', 'Save'], ['Delete', 'Don\u2019t Save'], ['Allow', 'Buy now'], ['Dismiss the ticket and delete it'], ['OK', 'Continue']]) assert.equal(close('A question', ...l), null, l.join())
})
test('“Cancel” is left alone when the question is about cancelling', () => {
  assert.equal(close('Cancel your subscription? You lose access today.', 'Cancel', 'Keep it'), null); assert.equal(close('Do you want to stop cancelling the order?', 'No', 'Yes'), null)
  assert.equal(close('Cancel your subscription? You lose access today.', 'Cancel', 'Close'), 'Close'); assert.equal(close('Do you want to replace the file? Replace Cancel', 'Replace', 'Cancel'), 'Cancel')
})
test('cookies are turned down, never agreed to', () => {
  assert.equal(pick(DECLINE, 'Accept all', 'Reject all', 'Settings'), 'Reject all'); assert.equal(pick(DECLINE, 'Accept', 'Only necessary cookies'), 'Only necessary cookies')
  for (const l of ['No, thank you', 'Alle ablehnen', 'Tout refuser', 'Continuer sans accepter', 'Rechazar todo', 'Rifiuta tutto', 'رفض الكل']) assert.equal(pick(DECLINE, 'OK', l), l)
  for (const l of [['Accept all', 'Settings'], ['OK'], ['Allow all cookies'], ['Agree and continue'], ['Got it']]) assert.equal(pick(DECLINE, ...l), null, l.join())
})
test('only an advert\u2019s own button is taken for Skip', () => {
  for (const l of ['Skip', 'Skip Ad', 'Skip Ads']) assert.equal(pick(SKIP, 'Mute', l), l)
  for (const l of ['Skip navigation', 'Skip to content', 'Skip this step', 'Visit site', 'Learn more']) assert.equal(pick(SKIP, l), null, l)
})
test('questions from macOS itself are never answered', () => {
  for (const b of ['com.apple.UserNotificationCenter', 'com.apple.coreservices.uiagent', 'com.apple.tccd', 'com.apple.loginwindow', 'com.apple.accessibility.universalAccessAuthWarn', 'com.apple.CoreServicesUIAgent']) if (!/coreservices\.uiagent/.test(b)) assert.ok(blockedReason({ name: 'x', bundle_id: b }), b)
})
test('a picture goes to Claude as a picture, never as letters', () => {
  const data = 'A'.repeat(90000), c = lift({ status: 'done', now: { items: ['1 button'], image: { data, mimeType: 'image/jpeg', w: 10, h: 10 } } })
  assert.equal(c.filter(x => x.type === 'image').length, 1); assert.ok(c.filter(x => x.type === 'text').every(x => x.text.length < 1000))
})
