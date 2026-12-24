import assert from 'node:assert/strict'
import test from 'node:test'
import { blockedReason, blockedSite, mustPress, needsYes, needsYesOnWeb, unseenPage } from '../core/guard.mjs'
import { Hands } from '../core/hands.mjs'
import { Claudius } from '../core/claudius.mjs'
import { Attention } from '../core/takeover.mjs'
import { Screen } from '../core/screen.mjs'
import { HARMLESS, held } from './harmless.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms))
const APPS = [['Notes', 'com.apple.Notes'], ['Mail', 'com.apple.mail'], ['Terminal', 'com.apple.Terminal'], ['Google Chrome', 'com.google.Chrome'], ['1Password', 'com.1password.1password'], ['System Settings', 'com.apple.systempreferences'], ['Claude', 'com.anthropic.claudefordesktop'], ['Archive Utility', 'com.apple.archiveutility']]
const app = n => ({ name: n, bundle_id: APPS.find(a => a[0] === n)[1] })
function setup(replies = 'yes', elements) {
  const did = [], asked = []
  const driver = { permissions: async () => ({ typingSecret: false }), call: async (name, args) => {
    if (name === 'list_apps') return { ok: true, data: { apps: APPS.map(([name, bundle_id]) => ({ name, bundle_id, running: true })) } }
    if (name === 'list_windows') return { ok: true, data: { windows: [{ pid: 7, window_id: 9, title: 'Main', layer: 0, bounds: { width: 800, height: 600 } }] } }
    if (name === 'get_window_state') return { ok: true, data: { elements: elements ?? [
      { element_index: 1, element_token: 's1:1', role: 'AXButton', label: 'New note' }, { element_index: 2, element_token: 's1:2', role: 'AXButton', label: 'Delete' },
      { element_index: 3, element_token: 's1:3', role: 'AXTextField', subrole: 'AXSecureTextField', label: 'Code', value: 'hunter2' }, { element_index: 4, element_token: 's1:4', role: 'AXTextField', label: 'Title' }] } }
    did.push(args.steps?.[0].tool ?? name); await wait(10); return { ok: true, text: '', data: {} }
  } }
  const screen = new Screen({ driver, ask: async q => { asked.push(q.title); return typeof replies === 'function' ? replies(q) : replies } })
  const hands = new Hands(screen)
  return { did, asked, hands, screen, act: (app, steps) => screen.call('act', { app, steps }, hands), look: app => screen.call('look', { app }, hands) }
}

test('dangerous kinds of app are always refused, without even asking', async () => {
  const s = setup()
  for (const n of ['Terminal', 'Google Chrome', '1Password', 'System Settings', 'Claude']) assert.match((await s.look(n)).error, /off limits/)
  assert.deepEqual(s.asked, []); assert.equal(blockedReason(app('Archive Utility')), null); assert.equal(blockedReason(app('Notes')), null)
})
test('each app is approved once, and a no is respected', async () => {
  const s = setup(); await s.look('Notes'); await s.look('Notes'); assert.equal(s.asked.length, 1)
  const n = setup('no'); assert.match((await n.look('Notes')).error, /did not allow/); assert.deepEqual(n.did, [])
})
test('deleting asks first, and no means nothing is pressed', async () => {
  const s = setup(q => q.kind === 'app' ? 'yes' : 'no'); await s.look('Notes')
  const r = await s.act('Notes', [{ do: 'click', name: 'New note' }, { do: 'click', name: 'Delete' }, { do: 'click', name: 'New note' }])
  assert.equal(r.status, 'failed'); assert.deepEqual(s.did, ['click']); assert.match(s.asked[1], /Delete/)
})
test('passwords are never typed or shown', async () => {
  const s = setup(); const v = await s.look('Notes'); assert.ok(!JSON.stringify(v).includes('hunter2'))
  assert.match((await s.act('Notes', [{ do: 'type', name: 'Code', text: 'x' }])).note, /password field/); assert.deepEqual(s.did, [])
})
test('stop while a question is open presses nothing, even if yes comes later', async () => {
  let say; const s = setup(q => q.kind === 'app' ? 'yes' : new Promise(r => { say = r })); await s.look('Notes')
  const job = s.act('Notes', [{ do: 'click', name: 'Delete' }]); await wait(40); s.hands.stop(); say('yes')
  assert.equal((await job).status, 'stopped'); assert.deepEqual(s.did, [])
})
test('yes while paused waits for resume', async () => {
  let say; const s = setup(q => q.kind === 'app' ? 'yes' : new Promise(r => { say = r })); await s.look('Notes')
  const job = s.act('Notes', [{ do: 'click', name: 'Delete' }]); await wait(40); s.hands.pause(); say('yes'); await wait(60)
  assert.deepEqual(s.did, []); s.hands.resume(); assert.equal((await job).status, 'done'); assert.deepEqual(s.did, ['click'])
})
test('risky steps in other shapes also ask', () => {
  const mail = app('Mail'), notes = app('Notes')
  for (const [step, label, a, view] of [[{ do: 'click' }, 'Send', mail], [{ do: 'key', keys: ['return'] }, '', mail], [{ do: 'key', keys: ['cmd', 'shift', 'd'] }, '', mail], [{ do: 'click' }, '', mail],
    [{ do: 'menu', path: ['File', 'Move to Trash'] }, '', notes], [{ do: 'key', keys: ['Command', 'Delete'] }, '', notes], [{ do: 'click' }, 'OK', notes, { text: 'Delete this note?' }],
    [{ do: 'key', keys: ['return'] }, '', notes, { text: 'button "Delete"', dialog: true }], [{ do: 'click', risky: 'Publishes the page' }, 'Go', notes], [{ do: 'click' }, "Don’t Save", notes]])
    assert.ok(needsYes(step, label, a, view), JSON.stringify([step, label]))
  for (const [step, label] of [[{ do: 'click' }, 'Bold'], [{ do: 'type', text: 'hello\nthere' }, 'Body'], [{ do: 'key', keys: ['return'] }, ''], [{ do: 'key', keys: ['cmd', 's'] }, '']]) assert.equal(needsYes(step, label, notes), null)
})
test('using the bar is not mistaken for taking over the app', async () => {
  const a = new Attention({ grace: 60, delay: 20 }); let paused = 0; const use = () => a.used(() => true, () => paused++)
  use(); await wait(40); assert.equal(paused, 1)                       // a real takeover pauses
  a.bar(true); use(); await wait(40); assert.equal(paused, 1)          // typing in the bar does not
  a.bar(false); use(); await wait(40); assert.equal(paused, 1)         // nor does the click that leaves it
  await wait(60); use(); a.bar(true); await wait(40); assert.equal(paused, 1)      // the shortcut that opens the bar
  a.bar(false); await wait(80); use(); await wait(40); assert.equal(paused, 2)
})

test('the user\u2019s own browser can be watched after a yes, and nothing more', async () => {
  const t = setup(); assert.match((await t.look('Google Chrome')).error, /off limits/); assert.match((await t.act('Google Chrome', [{ do: 'key', keys: ['a'] }])).error, /off limits/); assert.equal(t.asked.length, 0)
  await t.screen.call('watch_app', { app: 'Google Chrome', seconds: 1, pictures: 2 }, t.hands); assert.deepEqual(t.asked, ['Let Claudius watch your Google Chrome window?'])
  assert.match((await t.act('Google Chrome', [{ do: 'key', keys: ['a'] }])).error, /off limits/); assert.match((await t.screen.call('watch_app', { app: '1Password' }, t.hands)).error, /off limits/); assert.equal(t.did.length, 0)
})

test('full access asks nothing, and gives a few seconds before a risky step', async () => {
  let free = false; const shown = [], q = new Claudius({ driver: { tools: [] }, free: () => free }); q.on('ask', a => shown.push(a))
  const asks = q.ask({ kind: 'app', title: 'A' }); assert.equal(shown.length, 1); assert.equal(shown[0].ms, undefined); q.answer(shown[0].id, 'no'); assert.equal(await asks, 'no')
  free = true; assert.equal(await q.ask({ kind: 'app', title: 'B' }), 'yes'); assert.equal(shown.length, 1)
  const s = Date.now(), one = q.ask({ kind: 'step', title: 'Send?' }), two = q.ask({ kind: 'step', title: 'Delete?' }); assert.equal(shown[1].ms, 4000); q.answer(shown[2].id, 'no'); assert.equal(await two, 'no'); assert.ok(Date.now() - s < 500)
  assert.equal(await one, 'yes'); assert.ok(Date.now() - s >= 3900)
})

test('in the person\u2019s own Chrome more pages are off limits and more steps ask', () => {
  for (const u of ['https://accounts.google.com/x', 'https://login.microsoftonline.com', 'https://team.okta.com', 'https://portal.azure.com', 'https://eu-west-1.console.aws.amazon.com']) { assert.ok(blockedSite(u, 4787, true), u); assert.equal(blockedSite(u, 4787), null, u) }
  for (const u of ['https://github.com', 'https://docs.google.com', 'https://notokta.example.com']) assert.equal(blockedSite(u, 4787, true), null, u)
  for (const u of ['https://claude.ai', 'https://www.paypal.com', 'chrome://settings', 'file:///etc/hosts', 'http://localhost:4787/']) assert.ok(blockedSite(u, 4787, true), u)
  const v = { text: '', dialog: false }, save = f => needsYesOnWeb({ do: 'click' }, 'Save', 'x.com', v, { role: 'button', ...f }); assert.equal(save({}), null); assert.match(save({ signedIn: true }), /Save/)
  const enter = f => needsYesOnWeb({ do: 'key', keys: ['return'] }, '', 'x.com', v, f); assert.equal(enter({ signedIn: true }), null); assert.match(enter({ signedIn: true, long: true }), /send or post/)
})

const NONE = { text: '', dialog: false }, says = (label, a = app('Notes'), view = NONE) => needsYes({ do: 'click' }, label, a, view), site = (label, facts = {}, view = NONE, step = { do: 'click' }) => needsYesOnWeb(step, label, 'shop.example', view, { role: 'button', ...facts }), firm = (label, facts = {}, view = NONE, step = { do: 'click' }) => mustPress(step, label, view, { role: 'button', signedIn: true, ...facts })
const WORLD = {
  English: 'Send|Pay|Buy now|Delete|Publish|Accept|Place your order|Place my order|Place order|Complete purchase|Move to Bin|Resend|sendMessage|place_order|ＳＥＮＤ',
  German: 'Senden|Jetzt senden|Absenden|Bezahlen|Jetzt kaufen|Zahlungspflichtig bestellen|Löschen|Lö\u00adschen|Lo\u0308schen|LÖSCHEN|Veröffentlichen|Akzeptieren|Annehmen|Ersetzen|Nicht sichern|Überweisen',
  French: 'Envoyer|Payer|Acheter|Passer la commande|Supprimer|Publier|Accepter|J’accepte|Ne pas enregistrer|Se déconnecter|Remplacer',
  Spanish: 'Enviar|Pagar|Comprar ahora|Realizar pedido|Eliminar|Borrar|Publicar|Aceptar|No guardar|Cerrar sesión|Reemplazar',
  Arabic: 'إرسال|ارسال|أرسل|دفع|الدفع الآن|ادفع|شراء|اشترِ الآن|حذف|حَذْف|احذف|نشر|قبول|أوافق|موافقة|تأكيد الطلب|تسجيل الخروج|استبدال',
  Russian: 'Отправить|Оплатить|Купить|Оформить заказ|Удалить|Опубликовать|Принять|Не сохранять|Выйти|Заменить',
  Chinese: '发送|立即支付|付款|购买|提交订单|删除|删除照片|发布|接受|同意并继续|發送|刪除|購買|不保存|退出登录|替换',
  Japanese: '送信|送信する|支払う|購入する|注文を確定する|削除|メッセージを削除|公開|承諾する|同意する|保存しない|置き換える|ログアウト',
  others: 'Elimina|Acquista|Excluir|Verwijderen|Betalen|Gönder|Satın al|삭제|결제하기|보내기'
}
test('sending, paying, buying, deleting, publishing and accepting ask in many languages', () => { for (const [language, list] of Object.entries(WORLD)) for (const w of list.split('|')) { assert.ok(says(w), `${language}: ${w}`); assert.ok(site(w), `${language}, on a website: ${w}`) } })
test('words that only look like those do not ask', () => {
  for (const w of 'Sent|Sender|Payload|Buyers|Deleted items|Publisher|Acceptance criteria|Shared with me|Signature|Gesendet|Kaufhaus|Zahlenformat|Teilnehmer|Envoyés|Enviados|Compras|المرسلة|المحذوفات|مسح ضوئي|Отправленные|Удалённые|Покупки|已发送|已删除|非公開|送信済み|削除済み|注文履歴|公開日'.split('|')) assert.equal(says(w), null, w)
})
test('a plain OK in any language is read together with what stands around it', () => {
  const v = { text: 'Möchtest du diese Notiz löschen?', dialog: true }; for (const w of ['OK', 'Ja', 'Weiter', 'Oui', 'Sí', 'نعم', 'موافق', 'Да', '确定', 'はい', 'Continue →', 'I’m sure']) { assert.ok(says(w, app('Notes'), v), w); assert.equal(says(w, app('Notes'), { text: 'Schriftart wählen', dialog: true }), null, w) }
})
test('buttons with only a picture go by what they are called inside', () => {
  for (const hint of ['icon icon-trash', 'btnDelete', 'fa fa-paper-plane', 'trash.fill', 'paperplane.fill', 'ic_send_24px', '#sprite-remove']) { assert.match(says('', app('Notes'), { ...NONE, hint }) ?? '', /looks like/, hint); assert.match(site('', { hint }) ?? '', /looks like/, hint) }
  for (const hint of ['icon-star', 'chevron.right', 'sender-avatar', 'shared-price-list', 'btn btn-primary']) { assert.equal(says('', app('Notes'), { ...NONE, hint }), null, hint); assert.equal(site('', { hint }), null, hint) }
  assert.ok(says('🗑️')); assert.ok(site('', { signedIn: true })); assert.equal(site('', { signedIn: true, free: true }), null); assert.equal(site('Bold', { hint: 'icon-trash' }), null)
})
test('Return and the space bar count as a press of the button that has the focus', () => {
  for (const key of ['return', 'enter', 'space']) { const step = { do: 'key', keys: [key] }; assert.match(needsYes(step, '', app('Notes'), { ...NONE, focus: 'Delete' }), /which presses “Delete”/); assert.equal(needsYes(step, '', app('Notes'), { ...NONE, focus: 'Bold' }), null); assert.equal(needsYes(step, '', app('Notes'), { ...NONE, focus: 'Restart' }), null)
    assert.match(site('', { focus: { label: 'Senden', role: 'button' } }, NONE, step), /Senden/); assert.match(site('', { signedIn: true, free: true, focus: { label: 'Merge', role: 'button' } }, NONE, step), /Merge/); assert.ok(firm('', { focus: { label: 'Place your order', role: 'button' } }, NONE, step)); assert.equal(site('', { focus: { label: 'Show more', role: 'button' } }, NONE, step), null) }
  const enter = (keys, f, where = 'docs.example') => needsYesOnWeb({ do: 'key', keys }, '', where, NONE, { signedIn: true, free: true, long: true, ...f }); assert.equal(enter(['return']), null); assert.ok(enter(['cmd', 'return'])); assert.ok(enter(['ctrl', 'enter'])); assert.ok(enter(['return'], {}, 'linkedin.com')); assert.equal(enter(['return'], { long: false }, 'linkedin.com'), null)
})
test('links that act at once ask, and links that only lead somewhere do not', () => {
  const link = (url, label = 'Go on', more) => site(label, { role: 'link', url, ...more })
  for (const u of ['https://x.example/logout', 'https://x.example/users/sign_out', 'https://x.example/unsubscribe?u=1', 'https://x.example/item.php?id=4&action=delete', 'https://x.example/requests/7/approve', 'https://docs.example/logout', 'tel:+100', 'facetime:me', 'https://x.example/setup.dmg']) assert.ok(link(u), u)
  for (const u of ['https://x.example/articles/how-to-delete-files', 'https://x.example/wiki/Delete', 'https://x.example/docs/commands/delete', 'https://x.example/logouts-explained', 'https://x.example/?q=delete', 'mailto:me@x.example']) assert.equal(link(u), null, u)
  assert.equal(link('https://x.example/a', 'Confirm'), null); for (const f of [{ url: '' }, { url: 'https://x.example/a#' }, { url: 'javascript:go()' }, { url: 'https://x.example/a', acts: true }]) assert.ok(site('Confirm', { role: 'link', ...f }), JSON.stringify(f))
})
test('calls, shop prices and switches ask as well', () => {
  for (const w of ['Call', 'Start video call', 'Start a call', 'Huddle']) { assert.match(says(w, app('Mail')), /call somebody/); assert.equal(says(w), null) } assert.equal(says('Calls', app('Mail')), null)
  const store = { name: 'App Store', bundle_id: 'com.apple.AppStore' }; for (const w of ['Get', '€4.99', 'US$ 9.99', '4,99 €']) assert.ok(says(w, store), w); for (const w of ['12', '3:45', 'Open', 'Today']) assert.equal(says(w, store), null, w); assert.equal(says('€4.99'), null)
  assert.ok(needsYes({ do: 'drag', dropOn: 'Papierkorb' }, 'Letter', app('Notes'), NONE)); assert.equal(needsYes({ do: 'drag', dropOn: 'Archive' }, 'Letter', app('Notes'), NONE), null)
})
test('in the person’s own browser decisions for others wait, also with full access', () => {
  for (const w of ['Approve', 'Reject', 'Decline', 'Merge', 'Merge pull request', 'Squash and merge', 'Deploy', 'Sign out', 'Log out', 'Place your order', 'Revoke', 'Genehmigen', 'Ablehnen', 'Approuver', 'رفض', '批准']) assert.ok(site(w, { signedIn: true, free: true }), w)
  for (const w of ['Merge cells', 'Merge all', 'Save', 'Edit', 'Create', 'Release notes', 'Show more']) assert.equal(site(w, { signedIn: true, free: true }), null, w); for (const w of ['Merge', 'Approve']) assert.equal(site(w), null, w)
  const notice = { text: 'We use cookies to improve this site', dialog: true }; assert.equal(site('Reject all', { signedIn: true, free: true }, notice), null); assert.ok(site('Reject all', { signedIn: true, free: true })); assert.ok(site('Reject all', { signedIn: true }, notice))
})
test('paying and ordering there is firm, and nowhere else', () => {
  for (const w of ['Place your order', 'Pay now', 'Pay 20 €', 'Buy now', 'Order', 'Complete purchase', 'Continue · $25.00', 'Subscribe for $10/month', 'Jetzt kaufen', 'Payer', 'Pagar', 'الدفع الآن', 'Оплатить', '提交订单并付款', '購入する']) { assert.ok(firm(w), w); assert.ok(!firm(w, { signedIn: false }), w) }
  for (const w of ['Send', 'Delete', 'Merge', 'Proceed to checkout', 'Subscribe', 'Next', 'Headphones $59']) assert.ok(!firm(w), w)
  const shop = { role: 'link', url: 'https://shop.example/bikes' }; assert.ok(!firm('Buy a bike', shop)); assert.ok(firm('Buy now', shop)); assert.ok(!firm('Pay by card', { role: 'radio' })); assert.ok(firm('', { hint: 'btn-buy' }))
  const ask = { text: 'Pay 20 € to Example Ltd?', dialog: true }; assert.ok(firm('Yes', {}, ask)); assert.ok(!firm('Yes', {}, { ...ask, dialog: false })); assert.ok(!firm('Cancel', {}, ask)); assert.ok(firm('', { message: 'Buy this now?' }, NONE, { do: 'dialog', accept: true })); assert.ok(!firm('', { message: 'Buy this now?' }, NONE, { do: 'dialog', accept: false }))
  assert.ok(firm('', { submitLabel: 'Place your order' }, NONE, { do: 'key', keys: ['return'] })); assert.ok(firm('Go', {}, NONE, { do: 'click', risky: 'Orders two books' })); assert.ok(!firm('Go', {}, NONE, { do: 'click', risky: 'Sends it in order to finish' }))
})
test('no picture of pages with passwords, money or sign-ins', () => {
  for (const u of ['https://www.mybank.com/a', 'https://xyz-bank.com', 'https://paypal.com', 'https://accounts.google.com/x', 'https://team.okta.com', 'chrome://settings/passwords', 'chrome://password-manager/passwords', 'edge://wallet', 'about:logins', 'view-source:https://mybank.com', 'chrome-extension://abcdef/popup.html']) assert.ok(unseenPage(u, 4787), u)
  for (const u of ['https://github.com', 'https://claude.ai', 'http://192.168.0.1/', 'chrome://newtab/', 'about:blank', 'file:///tmp/a.pdf', 'http://127.0.0.1:9/x', 'chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html']) assert.equal(unseenPage(u, 4787), null, u)
  for (const n of ['MyBank', 'Commerzbank', 'Bank']) assert.equal(blockedReason({ name: n }), 'it handles money', n); assert.equal(blockedReason({ name: 'Soundbank Player' }), null)
})

// A stand-in for the driver with a browser window in it. page is what the window shows and can change at any time.
function browser(page, { windows, extra = [] } = {}) {
  const pictures = [], all = () => windows?.() ?? [{ pid: 5, window_id: 50, app_name: 'Google Chrome', title: page().title, layer: 0, z_index: 2, is_on_screen: true, bounds: { x: 0, y: 0, width: 800, height: 600 } }], shot = Buffer.from('x').toString('base64')
  const driver = { dir: '/tmp', permissions: async () => ({}), call: async (name, a) => {
    if (name === 'list_apps') return { ok: true, data: { apps: [{ name: 'Google Chrome', bundle_id: 'com.google.Chrome', pid: 5, running: true }, { name: 'Notes', bundle_id: 'com.apple.Notes', pid: 7, running: true }, { name: '1Password', bundle_id: 'com.1password.1password', pid: 8, running: true }, ...extra] } }
    if (name === 'list_windows') return { ok: true, data: { windows: all().filter(w => !a.pid || w.pid === a.pid) } }
    if (name === 'get_screen_size') return { ok: true, data: { width: 1000, height: 700 } }
    if (name === 'get_window_state' && a.include_screenshot) { pictures.push(a.window_id); page().after?.(); return { ok: true, data: {}, image: { data: shot, mimeType: 'image/jpeg' }, text: '' } }
    if (name === 'get_window_state') { const { urls = [] } = page(); return { ok: true, data: { elements: [{ element_index: 1, role: 'AXTextField', label: 'Address and search bar', value: 'github.com' }, ...urls.map((url, i) => ({ element_index: 10 + i, parent_index: i && page().inner ? 10 : 1, role: 'AXWebArea', url }))] } } }
    if (name === 'get_desktop_state') { pictures.push('screen'); return { ok: false, data: {}, text: 'no picture in this test' } }
    return { ok: true, data: {}, text: '' }
  } }
  const screen = new Screen({ driver, ownPort: 4787, ask: async () => 'yes', avoid: () => null }), hands = new Hands(screen); return { pictures, screen, watch: (more = {}) => screen.call('watch_app', { app: 'Google Chrome', seconds: 1, pictures: 2, ...more }, hands), see: () => screen.call('see_screen', {}, hands) }
}
test('a browser window is not watched while a protected page is in it', async () => {
  const good = browser(() => ({ title: 'Work', urls: ['https://github.com/a'] })); assert.equal((await good.watch()).error, undefined); assert.ok(good.pictures.length > 0)
  for (const url of ['https://mybank.com/a', 'https://accounts.google.com/', 'chrome://settings/passwords']) { const b = browser(() => ({ title: 'Work', urls: [url] })); assert.match((await b.watch()).error, /off limits/, url); assert.match((await b.watch({ until: 'Balance' })).error, /off limits/, url); assert.deepEqual(b.pictures, [], url) }
  // An advert or a payment field of another site inside the page does not count, a second page beside it does.
  const inner = browser(() => ({ title: 'Shop', urls: ['https://shop.example', 'https://js.stripe.com/x'], inner: true })); assert.equal((await inner.watch()).error, undefined); const beside = browser(() => ({ title: 'Shop', urls: ['https://shop.example', 'https://mybank.com'] })); assert.match((await beside.watch()).error, /off limits/)
  const blind = browser(() => ({ title: 'Work' })); assert.match((await blind.watch()).error, /could not be checked/); assert.deepEqual(blind.pictures, [])
})
test('a picture is thrown away when the browser goes to a protected page meanwhile', async () => {
  let now = { title: 'Work', urls: ['https://github.com/a'], after: () => { if (++n === 2) now = { title: 'My accounts', urls: ['https://mybank.com'] } } }, n = 0; const b = browser(() => now), r = await b.watch({ pictures: 6 })
  assert.match(r.error, /off limits/); assert.equal(r.images, undefined); assert.equal(b.pictures.length, 2)
})
test('the whole screen is not shown while something protected is in view', async () => {
  const w = (o) => ({ layer: 0, is_on_screen: true, bounds: { x: 0, y: 0, width: 800, height: 600 }, ...o }), bank = w({ pid: 5, window_id: 50, app_name: 'Google Chrome', title: 'My accounts', z_index: 1 }), page = () => ({ title: 'My accounts', urls: ['https://mybank.com'] }), see = async list => { const b = browser(page, { windows: () => list }), r = await b.see(); return { r, taken: b.pictures.length } }
  let s = await see([bank]); assert.match(s.r.error, /Google Chrome is in view/); assert.ok(!/mybank/.test(s.r.error)); assert.equal(s.taken, 0)
  const notes = (o = {}) => w({ pid: 7, window_id: 70, app_name: 'Notes', title: 'Notes', z_index: 2, ...o }); s = await see([bank, notes()]); assert.equal(s.taken, 1, 'fully covered'); s = await see([bank, notes({ bounds: { x: 0, y: 0, width: 800, height: 560 } })]); assert.equal(s.taken, 0, 'a strip of it can be read')
  s = await see([{ ...bank, is_on_screen: false }]); assert.equal(s.taken, 1); s = await see([{ ...bank, bounds: { x: 1200, y: 0, width: 800, height: 600 } }]); assert.equal(s.taken, 1, 'on another display')
  s = await see([w({ pid: 8, window_id: 80, app_name: '1Password', title: 'Vault', z_index: 3 })]); assert.match(s.r.error, /passwords/); assert.equal(s.taken, 0); s = await see([notes()]); assert.equal(s.taken, 1)
})
test('pointing at a protected page gives no picture', async () => {
  const at = async page => { const b = browser(() => page); b.screen.approved.add('watch com.google.Chrome'); const r = await b.screen.under(100, 100, true); return { r, n: b.pictures.length } }
  let p = await at({ title: 'My accounts', urls: ['https://mybank.com'] }); assert.match(p.r.note, /cannot see it, because it handles money/); assert.equal(p.n, 0); p = await at({ title: 'Work' }); assert.equal(p.n, 0); p = await at({ title: 'Work', urls: ['https://github.com'] }); assert.equal(p.n, 1)
})

// A window that turns into something else while the question about it is open.
const turning = async (step, before, after, { a = 'Notes', title = 'Main' } = {}) => {
  let list = before; const s = setup(async q => { if (q.kind === 'step') list = after; return 'yes' }), call = s.screen.driver.call; let changed = false
  s.screen.driver.call = async (name, args) => name === 'get_window_state' ? { ok: true, data: { elements: list.map((e, i) => ({ element_index: i + 1, element_token: `t${i}`, role: 'AXButton', ...e })) } } : name === 'list_windows' ? { ok: true, data: { windows: [{ pid: 7, window_id: 9, title: list === after && list.title ? list.title : title, layer: 0, bounds: { x: 0, y: 0, width: 800, height: 600 } }] } } : call(name, args)
  await s.look(a); const r = await s.act(a, [step]); return { r, did: s.did, asked: s.asked.length - 1 }
}
test('a yes holds only for what stood there when it was asked', async () => {
  const del = [{ label: 'Delete' }, { label: 'Keep' }]; let t = await turning({ do: 'click', name: 'Delete' }, del, del); assert.deepEqual([t.r.status, t.asked, t.did], ['done', 1, ['click']])
  t = await turning({ do: 'click', name: 'Delete' }, del, [{ label: 'Delete account' }, { label: 'Keep' }]); assert.deepEqual([t.r.status, t.asked, t.did], ['failed', 1, []]); assert.match(t.r.note, /while the question was open/)
  t = await turning({ do: 'click', name: 'Delete' }, del, Object.assign([...del], { title: 'Other note' })); assert.equal(t.r.status, 'done'); t = await turning({ do: 'click', name: 'Send' }, [{ label: 'Send' }], Object.assign([{ label: 'Send' }], { title: 'To somebody else' }), { a: 'Mail' }); assert.deepEqual([t.r.status, t.did], ['failed', []])
  t = await turning({ do: 'double_click', name: 'Delete' }, del, del); assert.equal(t.asked, 1); t = await turning({ do: 'double_click', name: 'Delete me.txt' }, [{ role: 'AXCell', label: 'Delete me.txt' }], []); assert.equal(t.asked, 0); t = await turning({ do: 'key', name: 'Delete', keys: ['space'] }, del, del); assert.equal(t.asked, 1)
})

test('ordinary buttons and menu items of office, drawing, map, music and mail apps hold nobody up', () => { assert.ok(HARMLESS.length >= 150); assert.deepEqual(held(needsYes).map(h => h.name), []) })
test('in menus the item counts, not the menu it is in', () => {
  const menu = (path, a = app('Notes')) => needsYes({ do: 'menu', path: path.split(' › ') }, '', a, NONE)
  for (const p of ['Format › Font › Bold', 'Format › Cells…', 'Edit › Find and Replace…', 'View › Reset Zoom', 'File › Export As › Export as PDF…', 'Sheet › Delete Cells…', 'Bearbeiten › Suchen und Ersetzen…', 'File › Send To...']) assert.equal(menu(p), null, p)
  for (const p of ['File › Move to Trash', 'Table › Delete › Rows', 'File › Revert To › Last Saved', 'Sheet › Delete Rows', 'Edit › Replace All', 'Edit › Find and Replace All', 'Finder › Empty Trash', ' › Shut Down…', ' › Restart…', ' › Log Out…', ' › Ausschalten …', 'Format › Reset', 'File › Share › Copy Link', 'Notes › Quit Notes', 'Datei › Löschen']) assert.ok(menu(p), p)
  for (const p of ['Message › Send Again…', 'Message › Send', 'Mailbox › Erase Deleted Items › In All Accounts…']) assert.ok(menu(p, app('Mail')), p); assert.equal(menu('Format › Style › Bold', app('Mail')), null)
})
test('format is a risk only beside a disk', () => {
  for (const w of ['Format disk', 'Format Drive', 'Format the external drive', 'Format this volume', 'Disk will be formatted', 'Festplatte formatieren', 'Formater le disque', 'Formatear unidad', '格式化硬盘', 'ディスクをフォーマット']) assert.ok(says(w), w)
  for (const w of ['Format', 'Format Cells', 'Keep Current Format!', 'Format as Currency', 'Paper format', 'Format for Google Drive']) assert.equal(says(w), null, w)
  assert.ok(says('Format', app('Notes'), { text: 'Format Untitled? Everything on this disk is lost.', dialog: true })); assert.ok(says('OK', app('Notes'), { text: 'Format the disk Untitled?', dialog: true })); assert.equal(says('OK', app('Notes'), { text: 'Choose a number format', dialog: true }), null)
})
test('resetting the view and opening the search are no risk, replacing is', () => {
  for (const w of ['Reset Zoom', 'Reset view', 'Find and Replace', 'Find & Replace']) { assert.equal(says(w), null, w); assert.equal(site(w), null, w) }
  for (const w of ['Reset', 'Reset All Settings', 'Factory Reset', 'Reset Zoom and delete', 'Replace', 'Replace All', 'Find and Replace All']) assert.ok(says(w), w)
  assert.ok(says('Replace', app('Notes'), { text: '“Letter” already exists. Do you want to replace it?', dialog: true })); assert.ok(needsYes({ do: 'key', keys: ['return'] }, '', app('Notes'), { text: '“Letter” already exists. Do you want to replace it?', dialog: true }))
})
test('banks stay shut, food banks open', () => {
  for (const h of ['mybank.com', 'xyz-bank.com', 'www.bank.example', 'online.dohabank.com', 'bankofexample.com', 'deutsche-bank.de', 'commerzbank.de', 'usbankhome.com', 'citibank.com', 'worldbank.org', 'foodbank.mybank.com', 'paypal.com', 'ebanking.example']) for (const own of [true, false]) assert.equal(blockedSite(`https://${h}/a`, 4787, own), 'it handles money', h)
  for (const h of ['foodbank.org', 'www.manchesterfoodbank.org.uk', 'food-bank.example', 'burbankca.gov', 'bloodbank.example', 'embankment.example', 'banksy.co.uk']) assert.equal(blockedSite(`https://${h}/a`, 4787, true), null, h)
})
