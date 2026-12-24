// Safety rules. They run in code on every action, whatever the model decides.
import { DECLINE } from './overlay.mjs'

// “bank” in a name means money: mybank, xyz-bank, Commerzbank. Except in these words and places.
const NO_BANK = /(?:food|blood|seed|image|sound|phrase|word|question|gen|bio|brain|tissue|milk|eye|sperm|job|clothes|toy|diaper|baby)-?banks?|banksy|bankrupt|embankment|burbank|fairbanks|southbankcentre/gi
const bank = s => /bank/i.test(String(s).replace(NO_BANK, ''))
const BLOCKED = [
  [/1password|bitwarden|lastpass|dashlane|keepass|enpass|nordpass|protonpass|proton\.pass|keychain|com\.apple\.passwords/i, 'it holds passwords'],
  [/com\.apple\.(systempreferences|systemsettings|securityagent|localauthentication)|system settings/i, 'it can change security settings'],
  [/usernotificationcenter|coreservicesuiagent|universalaccessauthwarn|\btccd\b|loginwindow/i, 'macOS itself is asking the user something there'],
  [/com\.apple\.terminal|iterm|warp|ghostty|alacritty|kitty|wezterm|hyper\.is|com\.microsoft\.vscode|\bcursor\b|jetbrains|xcode|script ?editor|automator|shortcuts/i, 'it can run commands'],
  [/anthropic|claude|claudius|quickhand|trycua/i, 'it could approve its own requests there'],
  [/safari|chrome|chromium|firefox|microsoft\.edge|brave|\bopera\b|vivaldi|company\.thebrowser|duckduckgo|tor browser/i, 'the web tools have their own browser for websites'],
  [{ test: s => bank(s) }, 'it handles money'],
  [/\b(bank|banking|wallet|coinbase|binance|kraken|metamask|ledger live|trezor|revolut|paypal|robinhood|etoro|trading ?212|tradingview|metatrader|interactive ?brokers)\b/i, 'it handles money']
]
// The user's own browser may be watched after they say yes, never used.
export const watchOnly = app => blockedReason(app) === 'the web tools have their own browser for websites'
// Where not even a picture is taken when the user points at something.
export const unseen = app => /passwords|money|asking the user/.test(blockedReason(app) ?? '')
export function blockedReason(app) {
  const id = `${app.bundle_id ?? ''} ${app.name ?? ''}`
  return BLOCKED.find(([re]) => re.test(id))?.[1] ?? null
}

// Words are compared in one plain form. Names come with hidden characters (“Lö&shy;schen”), vowel signs, letters in other
// shapes (إرسال and ارسال), or as sendMessage and place_order.
const flat = s => { s = String(s ?? '').normalize('NFKC').replace(/[\p{Cf}\u034f\u0640\u064b-\u065f\u0670]/gu, '').replace(/[أإآٱ]/g, 'ا').replace(/[‘’ʼ´`]/g, "'").replace(/[\s_]+/g, ' ').trim(); return /^\S+$/.test(s) ? s.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2') : s }
// \b knows only English letters. This is the edge of a word in every script that has such edges.
const words = (...lists) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${lists.join('|')})(?![\\p{L}\\p{N}])`, 'iu')
// Chinese and Japanese write without gaps. What says that something is done already, or only lists it, is left out: 送信済み is “sent”.
const signs = (...lists) => new RegExp(`(?<![已非未])(?:${lists.join('|')})(?![済济者元日]|履歴|记录|記錄|番号)`, 'u')
const either = (...res) => ({ test: s => { s = flat(s); return res.some(r => r.test(s)) }, find: s => { s = flat(s); for (const r of res) { const m = r.exec(s); if (m) return m[0] } return null } })

// Paying and ordering. In the person's own browser these need a pressed yes, because a card may be saved there.
const PAY = ["pay|buy|purchase|check ?out|order now|book now|donate|(?:place|submit) (?:(?:your|my|our|the|this|an?) )?(?:order|bid)|(?:complete|confirm|finish) (?:(?:your|my|the|this) )?(?:order|purchase|payment|booking|checkout)|(?:send|transfer|wire|withdraw) (?:money|funds)|top ?up",
  'bezahlen|jetzt zahlen|^zahlen$|kaufen|bestellen|überweisen|jetzt buchen',
  "payer|acheter|^commander$|commander maintenant|(?:passer|valider|confirmer) (?:la |ma |votre )?commande|faire un don",
  'pagar|comprar|(?:realizar|hacer|tramitar|confirmar) (?:el |mi |tu |su )?pedido|donar',
  'оплатить|заплатить|купить|заказать|(?:оформить|подтвердить) заказ|перевести деньги|пожертвовать',
  '(?:^ال)?دفع|ادفع|(?:^ال)?شراء|اشتري?|اطلب الان|(?:تاكيد|اتمام|ارسال) الطلب|تبرع',
  "paga(?:re|ar|mento)?|acquista|compra(?:re|r)?|betalen|afrekenen|kopen|bestelling plaatsen|finalizar (?:compra|pedido)|satın al|öde(?:me yap)?|sipariş ver"]
const PAY_SIGNS = ['支付|付款|购买|購買|下单|下單|结账|結帳|结算|支払|購入|注文|レジに進む|결제|구매|주문하기']
// Everything else that sends, publishes, deletes, agrees or cannot be undone.
const ACT = ["send|resend|unsend|paperplane|reply all|submit|post|publish|share|tweet|place order|subscribe|transfer|delete|erase|remove|wipe|trash|empty|move to (?:the )?(?:bin|junk|spam)|discard|don'?t save|revert|overwrite|replace|reset|uninstall|install|sign|agree|accept|authori[sz]e|allow|grant|unsubscribe|leave|block|quit|shut ?down|restart|log ?out|sign ?out|deactivate|clear (?:all |browsing |your )?(?:history|data|cookies)",
  'senden|absenden|abschicken|versenden|verschicken|löschen|entfernen|in den papierkorb(?: legen)?|veröffentlichen|posten|teilen|akzeptieren|annehmen|zustimmen|einverstanden|erlauben|zulassen|unterschreiben|verwerfen|nicht (?:sichern|speichern)|ersetzen|überschreiben|zurücksetzen|installieren|deinstallieren|abonnieren|kündigen|abmelden|ausloggen|beenden|neu ?starten|ausschalten',
  "envoyer|expédier|soumettre|supprimer|effacer|(?:mettre|placer) (?:à|dans) la corbeille|publier|partager|accepter|j'accepte|autoriser|signer|ne pas enregistrer|abandonner|remplacer|réinitialiser|installer|désinstaller|s'abonner|se désabonner|(?:se )?déconnecter|se déconnecter|déconnexion|quitter|redémarrer|éteindre",
  'enviar|mandar|eliminar|borrar|suprimir|(?:mover|trasladar) a la papelera|vaciar(?: la)?(?: papelera)?|publicar|compartir|aceptar|acepto|permitir|autorizar|firmar|no guardar|descartar|reemplazar|sustituir|restablecer|instalar|desinstalar|suscribirse|cancelar (?:la )?suscripción|cerrar sesión|salir|reiniciar|apagar',
  'отправить|послать|удалить|стереть|(?:переместить )?в корзину|очистить корзину|опубликовать|поделиться|принять|принимаю|согласен|согласна|согласиться|разрешить|подписать|подписаться|отписаться|не сохранять|отменить изменения|заменить|сбросить|установить|выйти|завершить|перезагрузить|выключить',
  "(?:^ال)?ارسال|ارسل|(?:^ال)?حذف|احذف|مسح(?! (?:ضوئي|رمز|الرمز))|امسح(?! (?:رمز|الرمز))|ازالة|نقل (?:الى|ل) ?(?:سلة )?المهملات|افراغ|(?:^ال)?نشر|انشر|مشاركة|شارك|(?:^ال)?قبول|اقبل|اوافق|(?:^ال)?موافقة|(?:^ال)?سماح|توقيع|عدم الحفظ|تجاهل التغييرات|استبدال|اعادة (?:تعيين|تشغيل|ضبط)|(?:الغاء )?تثبيت|(?:الغاء )?(?:ال)?اشتراك|تسجيل (?:ال)?خروج|(?:^ال)?خروج|انهاء|ايقاف التشغيل",
  "invia(?:re)?|elimina(?:re|r)?|cancellare|sposta nel cestino|pubblica(?:re)?|condividi|accetta(?:re)?|accetto|sostituisci|non salvare|esci|excluir|apagar|aceitar|aceito|partilhar|compartilhar|não (?:salvar|guardar)|verzenden|versturen|verstuur|verwijder(?:en)?|publiceren|delen|accepteren|akkoord|niet bewaren|afmelden|gönder|sil|yayınla|paylaş|kabul (?:et|ediyorum)|kaydetme|çıkış yap"]
const ACT_SIGNS = ['发送|發送|传送|傳送|寄出|提交|删除|刪除|移除|清空|移到废纸篓|丢到垃圾桶|发布|發布|發佈|发表|發表|分享|共享|接受|同意|允许|允許|授权|授權|不保存|不存储|不儲存|替换|覆盖|取代|重置|安装|安裝|卸载|订阅|訂閱|退出|登出|注销|重新启动|关机|送信|削除|ゴミ箱に入れる|消去|公開|投稿|共有|承諾|承認|許可|保存しない|破棄|置き換え|上書き|リセット|インストール|登録解除|ログアウト|サインアウト|終了|再起動|보내기|전송|제출|삭제|게시|공유|동의|수락|허용|저장 안 함|로그아웃|종료']
const PAYS = either(words(...PAY), signs(...PAY_SIGNS)), ACTS = either(words(...PAY, ...ACT), signs(...PAY_SIGNS, ...ACT_SIGNS), /🗑|📤|💳/u)
// “Format” means letters and cells nearly everywhere. Only beside a disk does it erase something.
const FORMAT = '(?:re)?format(?:t?ed|t?ing|ieren|iert|er|ear|ar|tare)?|форматировать|تهيئة', DISK = '(?:(?<!google )drive|disk|volume|partition|sd card|memory card|usb stick)s?|festplatte|laufwerk|datenträger|disque|disco|unidad|диск|(?:ال)?قرص', GAP = '[^\\p{L}\\p{N}]+(?:[\\p{L}\\p{N}]+[^\\p{L}\\p{N}]+){0,4}?'
const WIPES = either(words(`(?:${FORMAT})${GAP}(?:${DISK})|(?:${DISK})${GAP}(?:${FORMAT})`), /格式化.*[盘盤]|[盘盤].*格式化|(?:ディスク|ドライブ).*(?:フォーマット|初期化)/), HAS_DISK = either(words(DISK))
// These change only how something is seen, or open a window to search in.
const ONLY_VIEW = new RegExp("(?<![\\p{L}\\p{N}])(?:reset (?:the )?(?:zoom|view|rotation|camera|compass|text size|magnification)|(?:find|search) (?:and|&) replace(?! all)|suchen (?:und|&) ersetzen|rechercher et remplacer|buscar y reemplazar)(?![\\p{L}\\p{N}])|查找和替换|查找与替换", 'giu')
const RISKY = { test: s => { s = flat(s).replace(ONLY_VIEW, ' '); return ACTS.test(s) || WIPES.test(s) }, find: s => { s = flat(s).replace(ONLY_VIEW, ' '); return ACTS.find(s) ?? WIPES.find(s) } }
// A menu item with dots at its end opens a window, and what is pressed there is judged there. But the window of these runs out
// by itself after a minute, and then the Mac does it.
const RUNS_OUT = either(words("shut ?down|restart|log ?out|sign ?out|ausschalten|neustart|neu ?starten|abmelden|éteindre|redémarrer|fermer la session|(?:se )?déconnecter|apagar|reiniciar|cerrar sesión|выключить|перезагрузить|выйти|завершить|ايقاف التشغيل|اعادة التشغيل|تسجيل (?:ال)?خروج"), /关机|关闭电脑|重新启动|退出登录|システム終了|再起動|ログアウト/)
const onlyOpens = item => /(?:…|\.\.\.)\s*$/.test(item) && !RUNS_OUT.test(item)
// Dropping something here throws it away.
const BIN = either(words('trash|bin|recycle bin|papierkorb|corbeille|papelera|корзин[ауы]|(?:سلة )?المهملات|cestino|lixeira|prullenbak|çöp kutusu'), /废纸篓|垃圾桶|回收站|ゴミ箱|휴지통/)
// A plain OK, whose meaning stands beside it.
const OK = /^(?:ok|okay|yes|continue|confirm|proceed|done|next|finish|go ahead|(?:yes,? )?i'?m sure|i understand|ja|weiter|fortfahren|fortsetzen|bestätigen|fertig|oui|continuer|confirmer|valider|terminer|sí|si|continuar|confirmar|hecho|да|ок|продолжить|подтвердить|готово|далее|نعم|موافق|حسنا|متابعة|استمرار|تاكيد|تم|التالي|是|好|确定|確定|确认|確認|继续|繼續|完成|下一步|はい|続ける|次へ|完了|확인|예|네|계속|sì|conferma|continua|sim|doorgaan|bevestigen|evet|tamam|devam)$/iu
const plainOk = label => OK.test(flat(label).replace(/[^\p{L}\p{N}]+$/u, ''))
// Rings somebody at once.
const CALLS = /^(?:start |new |make )?(?:an? )?(?:(?:video|audio|voice|phone|facetime)(?: video| audio)? )?(?:call|huddle)(?: now)?$|^(?:dial|anrufen|appeler|llamar|позвонить|اتصال|اتصل|通話|呼叫)$/iu
// In a shop the price itself is the button.
const STORE = /^com\.apple\.(?:appstore|itunes|music|tv|ibooksx|books)/i, GET = /^(?:get|laden|obtenir|obtener|получить|تنزيل|获取|入手)$/iu, PRICED = /[$€£¥₹]\s?\d|\d\s?(?:[€£₹]|(?:usd|eur|gbp|qar|sar|aed|chf)(?!\p{L}))/iu

const MESSAGING = /mail|outlook|messages|mobilesms|whatsapp|telegram|slack|mattermost|rocket\.?chat|teams|discord|signal|messenger|zoom|facetime|spark|thunderbird|webex/i
const MODS = { command: 'cmd', control: 'ctrl', option: 'alt' }
const chord = keys => keys.map(k => MODS[k.toLowerCase()] ?? k.toLowerCase())

// Apps in which Return sends something to someone.
export const messages = app => MESSAGING.test(`${app.bundle_id ?? ''} ${app.name ?? ''}`)

// Names that only nearly match are never enough for one of these.
export const risky = label => RISKY.test(label)

// What a button with only a picture is called inside the app or the page: “trash.fill”, “icon-send”, “btnDelete”.
const LOOKS = /(?<![\p{L}\p{N}])(?:send|paper ?planes?|trash(?: ?can)?|delete|erase|remove|garbage|recycle ?bin|submit|publish|share|checkout|buy|pay|purchase|log ?out|sign ?out|unsubscribe)(?![\p{L}])/iu
export const looksLike = (...hints) => { for (const h of hints) for (const part of String(h ?? '').split(/\s+/)) { const m = LOOKS.exec(flat(part.replace(/[-.:/]+/g, '_')).replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')); if (m) return m[0].toLowerCase() } return null }
const main = step => String(step.keys?.at(-1) ?? '').toLowerCase(), enters = step => step.do === 'key' && ['return', 'enter'].includes(main(step)), presses = step => enters(step) || (step.do === 'key' && ['space', ' '].includes(main(step)))
// The space bar in a game goes to the button pressed last, which is often “Restart”. That is no reason to stop at each press.
const GAME = /^(?:re)?start|^reset|^quit|^leave/i

// Returns a short description of what needs the user's yes, or null.
// view: the words around the control, and whether they are a question of their own. hint: what a button without a name is called
// inside. focus: the name of the button that Return or the space bar would press.
export function needsYes(step, label, app, view = { text: '', dialog: false }) {
  const messaging = messages(app), shop = STORE.test(app.bundle_id ?? '')
  if (step.risky) return step.risky
  if (step.do === 'click') {
    if (RISKY.test(label) || (/^(?:re)?format$/i.test(flat(label)) && HAS_DISK.test(view.text))) return `Press “${label}”`
    if (messaging && CALLS.test(flat(label))) return `Press “${label}”, which may call somebody`
    if (shop && label.length < 24 && (GET.test(flat(label)) || PRICED.test(label))) return `Press “${label}”, which may buy or install something`
    // A plain OK can mean anything, so read what is around it.
    if (plainOk(label) && RISKY.test(view.text)) return `Press “${label}” (“${RISKY.find(view.text)}” is mentioned in this window)`
    if (!label && messaging) return 'Press a button that has no name'
    const looks = !label && looksLike(view.hint); if (looks) return `Press a button without a name that looks like “${looks}”`
  }
  if (step.do === 'drag' && (RISKY.test(step.dropOn) || BIN.test(step.dropOn))) return `Drag “${label || 'this'}” to “${step.dropOn}”`
  if (step.do === 'click_at') return messaging ? 'Click a spot on the screen it cannot name' : null
  // What counts in a menu is the item itself: “Format” in the menu bar formats nothing. A submenu between them can be the deed
  // too, as in Delete › Rows. In an app that sends messages, dots at the end are not relied on.
  if (step.do === 'menu') { const path = (step.path ?? []).map(String), item = path.at(-1) ?? ''; if ((messaging || !onlyOpens(item)) && [item, ...path.slice(1, -1)].some(p => RISKY.test(p))) return `Choose “${path.join(' › ')}”` }
  if (step.do === 'key') {
    const k = chord(step.keys ?? []), main = k.at(-1), cmd = k.includes('cmd')
    if (messaging && ['return', 'enter'].includes(main)) return 'Press Return, which may send the message'
    if (messaging && cmd && k.includes('shift') && main === 'd') return 'Send the message'
    if (presses(step) && view.focus && !GAME.test(flat(view.focus)) && needsYes({ do: 'click' }, view.focus, app, view)) return `Press ${enters(step) ? 'Return' : 'Space'}, which presses “${view.focus}”`
    if (presses(step) && view.dialog && RISKY.test(view.text)) return 'Confirm this dialog with the keyboard'
    if (cmd && ['delete', 'backspace'].includes(main)) return 'Delete with the keyboard'
    if (cmd && ['q', 'w'].includes(main)) return main === 'q' ? `Quit ${app.name}` : null
  }
  if (step.do === 'type' && messaging && /[\r\n]/.test(step.text ?? '')) return 'Type a message with a line break, which may send it'
  return null
}

export const isSecret = el => /secure|password|passcode/i.test(`${el?.role ?? ''} ${el?.subrole ?? ''} ${el?.label ?? ''}`)

// Websites -----------------------------------------------------------------
const SITES = [
  [/(^|\.)(1password|bitwarden|lastpass|dashlane|keepersecurity|nordpass)\.|^passwords?\.|^pass\.proton\.me$/, 'it holds passwords'],
  [{ test: s => bank(s) }, 'it handles money'],
  [/(^|\.)(paypal|venmo|wise|revolut|stripe|coinbase|binance|kraken|robinhood|etoro|schwab|fidelity|vanguard|chase|wellsfargo|hsbc|barclays|citi|citibank|americanexpress|westernunion|cash|tradingview|metamask|plaid|payoneer|qnb|cbq|qib|sc)\.(com|co|net|org|app|io|me|uk|qa|eu|us)/, 'it handles money'],
  [/(^|\.)(claude\.ai|claude\.com|anthropic\.com)$/, 'it could approve its own requests there'],
  [/^(myaccount\.google\.com|account\.apple\.com|appleid\.apple\.com|account\.microsoft\.com|mysignins\.microsoft\.com|accountscenter\.\w+\.com)$/, 'it controls account security'],
  [/^(chromewebstore\.google\.com|chrome\.google\.com)$/, 'it installs browser add-ons'],
  [/^(10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[)/, 'it is a device on your network']
]
export function siteOf(address) {
  let u; try { u = new URL(address) } catch { return null }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null
  return u.host.toLowerCase().replace(/^www\./, '').replace(/\.(?=$|:)/, '')
}
// In the person's own Chrome these pages could sign Claudius in, or change who has access.
const IDENTITY = /^(accounts\.google\.com|admin\.google\.com|login\.microsoftonline\.com|login\.live\.com|(entra|portal|admin)\.(microsoft|azure)\.com|([\w-]+\.)*console\.aws\.amazon\.com|.+\.(okta|onelogin|auth0|jamfcloud)\.com)$/
export function blockedSite(address, ownPort, own = false) {
  const site = siteOf(address)
  if (!site) return 'only ordinary web addresses can be opened'
  if (/^(localhost|127\.\d+\.\d+\.\d+|[\w.-]+\.localhost)(:|$)/.test(site) && ownPort && site.endsWith(`:${ownPort}`)) return 'it could approve its own requests there'
  return SITES.find(([re]) => re.test(site.replace(/:\d+$/, '')))?.[1] ?? (own && IDENTITY.test(site) ? 'it controls sign-ins' : null)
}

// Why no picture may be taken of this page in a browser, or null. A picture shows everything on the page, so what matters
// here is what stands on it: passwords, money, and who may sign in.
export function unseenPage(address, ownPort) {
  const a = String(address ?? '').replace(/^(?:view-source:|blob:)+/i, '')
  if (/^(?:(?:chrome|edge|brave|vivaldi|opera|arc|about):\/*)(?:settings|preferences|password|logins|wallet|extensions|addons|flags|inspect)/i.test(a)) return 'it holds settings and passwords'
  if (/^[\w-]*extension:/i.test(a) && !/^chrome-extension:\/\/mhjfbmdgcfjbbpaeojofohoefgiehjai\//.test(a)) return 'it belongs to a browser add-on, which may hold passwords'        // that one shows PDF files
  const why = blockedSite(a, ownPort, true); return /passwords|money|account security|sign-ins/.test(why ?? '') ? why : null
}

const WEB_RISKY = words("^order$|sign ?up|register|create (?:an )?account|apply|book|reserve|confirm|comment|reply|follow|unfollow|like|vote|upload|invite|download|export|save changes|connect|add (?:friend|card|payment)|start (?:(?:your|my|a) )?(?:free )?trial|bestätigen|registrieren|reservieren|confirmer|valider|réserver|s'inscrire|confirmar|reservar|registrarse|подтвердить|забронировать|зарегистрироваться|تاكيد|حجز|احجز|تسجيل|انشاء حساب"), WEB_SIGNS = /确认|確認|预订|預訂|注册|註冊|予約|登録/
const FILE = /\.(dmg|pkg|exe|msi|zip|rar|7z|tar|gz|iso|app|apk|deb|rpm|jar|bat|cmd|ps1|sh|scr|vbs|docm|xlsm)([?#]|$)/i
// Extra care where the person is signed in: these change something in their name.
const AS_YOU = words('save|update|merge|approve|reject|decline|deploy|archive|sign ?out|log ?out|turn (?:on|off)|enable|disable|invite|rsvp|schedule|react|change|create|edit')
// These decide something for other people, or let something out. They wait for a moment even when nothing else does.
const DECIDES = words('approve|reject|decline|deny|merge(?! (?:(?:all|selected) )?(?:cells|horizontally|vertically|all|layers|shapes|fields|down))|(?:re)?deploy|roll ?back|promote|revoke|release(?! notes)|sign ?out|log ?out|make (?:public|admin|owner)|close account|cancel (?:(?:my|your|the|this) )?(?:subscription|order|booking|reservation|membership|plan)|genehmigen|freigeben|ablehnen|zusammenführen|approuver|rejeter|refuser|fusionner|aprobar|rechazar|fusionar|одобрить|отклонить|رفض|دمج|الغاء (?:الطلب|الحجز)'), DECIDES_SIGNS = /批准|拒绝|拒絕|合并|合併|部署|却下|拒否|マージ|デプロイ/
// Here Return posts what stands in the field. In most other long fields it only begins a new line.
const POSTS = /(^|\.)(linkedin|facebook|messenger|instagram|threads|twitter|x|reddit|tiktok|bsky|mastodon|intercom|zendesk)\.\w+/
const FIELDS = ['textbox', 'searchbox', 'combobox']
// Where a link leads can say that following it is the deed itself: /logout, /unsubscribe?u=1, ?action=delete.
const DEED = /^(?:log-?out|sign-?out|log-?off|delete|destroy|remove|unsubscribe|opt-?out|deactivate|approve|reject|decline|accept|confirm|purchase|buy-?now|place-?order|one-?click|vote|unfollow)$/i, READING = /(^|\.)(?:docs?|help|support|developers?|wiki\w*)\.|\/(?:wiki|docs?|documentation|reference|manual|man|help|support|blog|learn|articles?|questions|commands|guides?|tutorials?|dictionary|tags?)\//i
function deed(address) {
  let u; try { u = new URL(address) } catch { return null }
  if (!/^https?:$/.test(u.protocol)) return null
  const last = u.pathname.split('/').filter(Boolean), parts = [...last.map(p => p.replace(/\.\w{2,5}$/, '')), ...[...u.searchParams].filter(([k]) => /^(?:action|act|do|cmd|op|method|_method|task|mode)$/i.test(k)).map(([, v]) => v), ...[...u.searchParams].filter(([, v]) => !v || v === '1' || v === 'true').map(([k]) => k)]
  // A page about deleting is no deletion. Signing out and unsubscribing count wherever they stand.
  const reading = READING.test(u.host) || READING.test(u.pathname); return parts.map(p => p.replace(/_/g, '-')).find(p => DEED.test(p) && (!reading || /^(?:log|sign|unsub|opt)/i.test(p))) ?? null
}
// A link that only leads to another page. One without an address, or with a script or a method behind it, is a button in disguise.
const leads = ({ role, url, acts }) => role === 'link' && !acts && /^https?:/i.test(url ?? '') && !/#$/.test(url)
const cookies = (label, view) => !!view.dialog && /cookie/i.test(view.text) && DECLINE.some(r => r.test(String(label).trim()))

// facts: what the page itself says about the control. role, url: a link and where it goes. acts: a script or a method hangs on it.
// submits, submitLabel: the form it sends off. hint: what a button without a name is called in the page. focus: the same facts
// for the button that has the focus, which Return and the space bar press. long: a field with several lines. message, kind: of a
// browser message. signedIn: this is the person's own browser. free: they gave full access.
export function needsYesOnWeb(step, label, site, view, facts = {}) {
  const asked = needsYes(step, label, { name: site, bundle_id: site }, { ...view, hint: facts.hint })
  if (asked) return asked
  const { role, url, signedIn, free, focus } = facts
  if (step.do === 'click') {
    if (url && FILE.test(url)) return `Download from “${label || 'this link'}”`
    if (url && /^(?!https?:|javascript:|about:|blob:|data:|mailto:)[a-z][a-z0-9+.-]*:/i.test(url)) return `Open another app with “${label || 'this link'}”`
    if (url && role === 'link' && deed(url)) return `Follow “${label || 'this link'}”, which does something at once (“${deed(url)}”)`
    const name = flat(label), button = !leads(facts) && !FIELDS.includes(role)
    if (button && (WEB_RISKY.test(name) || WEB_SIGNS.test(name))) return `Press “${label}”`
    if (facts.submits) return `Submit this form with “${label || 'a button without a name'}”`
    if (signedIn && button && role !== 'tab' && ((!free && AS_YOU.test(name)) || ((DECIDES.test(name) || DECIDES_SIGNS.test(name)) && !(free && cookies(label, view))))) return `Press “${label}”`
    if (signedIn && !free && !label && ['button', 'menuitem', 'link'].includes(role)) return 'Press a button that has no name'
  }
  if (step.do === 'choose' && signedIn && RISKY.test(step.text)) return `Choose “${step.text}” in “${label || 'a list'}”`
  if (presses(step) && focus && !GAME.test(flat(focus.label)) && needsYesOnWeb({ do: 'click' }, focus.label, site, view, { ...focus, signedIn, free })) return `Press ${enters(step) ? 'Return' : 'Space'}, which presses ${focus.label ? `“${focus.label}”` : 'a button without a name'}`
  if (enters(step) && facts.submits) return `Submit this form${facts.submitLabel ? ` (“${facts.submitLabel}”)` : ''}`
  if (enters(step) && facts.submitLabel && needsYesOnWeb({ do: 'click' }, facts.submitLabel, site, view, {})) return `Press Return, which presses “${facts.submitLabel}”`
  if (enters(step) && signedIn && facts.long && (!free || POSTS.test(site) || chord(step.keys).some(k => k === 'cmd' || k === 'ctrl'))) return 'Press Return, which may send or post this'
  if (step.do === 'dialog') return step.accept && facts.kind !== 'alert' ? 'Say OK to the message on this page' : null
  return null
}

// Does this pay or order something in the person's own browser? Then only a pressed yes counts: a card may be saved there.
const SURE = words('now|place|submit|confirm|complete|finish|1-click|one-click'), TILL = /^(?:go|proceed|continue) to check ?out$/i
const DUE = words('continue|confirm|submit|subscribe|upgrade|renew|book|reserve|order|start|get|accept|agree|yes|next|weiter|continuer|continuar|متابعة')
export function mustPress(step, label, view, facts = {}) {
  if (!facts.signedIn) return false
  if (/\b(?:pays?|paying|buys?|buying|purchas\w+|orders?|ordering|checks? out)\b/i.test(String(step.risky ?? '').replace(/\bin order\b/gi, ''))) return true
  if (step.do === 'dialog') return !!step.accept && PAYS.test(facts.message)
  const key = presses(step), f = key ? facts.focus : facts, name = key ? f ? f.label : enters(step) ? facts.submitLabel : '' : label
  if (!key && step.do !== 'click') return false
  if (['tab', 'option', 'radio', 'checkbox', 'switch', ...FIELDS].includes(f?.role) || TILL.test(flat(name))) return false
  if (PAYS.test(name) || /^order$/i.test(flat(name)) || (PRICED.test(name) && DUE.test(flat(name)))) return !leads(f ?? {}) || SURE.test(flat(name))        // a link called “Buy a bike” only leads to the shop
  if (!name && /buy|pay|purchase|checkout/.test(looksLike(f?.hint) ?? '')) return true
  return !!view?.dialog && PAYS.test(view.text) && (plainOk(name) || key)
}

// Things only the person should fill in.
export function privateField({ type = '', autocomplete = '', name = '', label = '' }) {
  if (/password/i.test(type) || /password/i.test(autocomplete)) return 'a password field'
  if (/\bcc-|one-time-code/i.test(autocomplete)) return /cc-/i.test(autocomplete) ? 'a payment card field' : 'a one-time code field'
  const t = `${name} ${label}`
  if (/pass(word|code|phrase)|\bpin\b/i.test(t)) return 'a password field'
  if (/card.?(number|no\b)|\bcvv|\bcvc|security code|\biban\b|account number|routing number|sort code/i.test(t)) return 'a payment field'
  if (/one.?time|\botp\b|verification code|2fa|authenticat(or|ion) code/i.test(t)) return 'a one-time code field'
  if (/passport|national id|social security|\bssn\b|\bqid\b|id number/i.test(t)) return 'an identity number field'
  return null
}
