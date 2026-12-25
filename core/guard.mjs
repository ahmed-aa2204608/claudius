// Safety rules. They run in code on every action, whatever the model decides.
import { DECLINE } from './overlay.mjs'
import { realKeys } from './os/winkeys.mjs'

// “bank” in a name means money: mybank, xyz-bank, Commerzbank. Except in these words and places. They count only as whole
// words, because Volkswagenbank ends in “genbank” too. Food and blood banks alone are often written onto the name of a town.
const NO_BANK = /(?:food|blood)-?banks?(?!\p{L})|(?<![\p{L}\p{N}])(?:(?:seed|image|sound|question|word|job|eye|tissue|milk|clothes|(?:uk)?bio)-?banks?|banksy|burbank(?:ca)?|fairbanks|southbankcentre)(?!\p{L})|bankrupt|embankment/giu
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
// The same on Windows. What an app is called there depends on the language, its program file does not, so both count. whole: the
// name is an ordinary word, so all of it has to be this.
const whole = (...names) => ({ test: s => new RegExp(`^(?:${names.join('|')})$`, 'i').test(s) })
const BLOCKED_WIN = [
  [/credential manager|credwiz|roboform|keeper ?password|passwordsafe|pwsafe/i, 'it holds passwords'], [whole('keeper', 'keeper desktop'), 'it holds passwords'],
  [whole('consent', 'credentialuibroker', 'logonui', 'lockapp', 'smartscreen', 'user account control', 'windows sicherheit', 'windows security prompt'), 'Windows itself is asking the user something there'],
  [/immersivecontrolpanel|sechealthui|securityhealth|windows ?security|windows ?defender|registry editor|task manager|group policy|local security policy|computer management|control panel/i, 'it can change security settings'],
  [whole('(?:windows |system ?)?settings', 'services', 'regedit', 'regedt32', 'taskmgr', 'mmc', 'gpedit', 'secpol', 'control', 'msconfig', 'system configuration', 'useraccountcontrolsettings', 'netplwiz', 'optionalfeatures', 'event viewer', 'device manager', 'task scheduler'), 'it can change security settings'],
  [/windowsterminal|windows terminal|powershell|pwsh|command prompt|visual studio|windows subsystem|autohotkey|power ?automate/i, 'it can run commands'],
  [whole('cmd', 'terminal', 'wt', 'conhost', 'openconsole', 'run', 'code(?: - insiders)?', 'devenv', '(?:idea|pycharm|webstorm|phpstorm|clion|goland|rider|rubymine|datagrip|studio)(?:64)?', 'bash', 'wsl', 'wslhost', 'ubuntu.*', 'debian', 'mintty', 'git bash', 'conemu(?:64)?', 'cmder', 'tabby', 'hyper', 'putty', 'mobaxterm', 'wscript', 'cscript', 'mshta', 'pad\\.console\\.host'), 'it can run commands'],
  [whole('git-bash', 'git-cmd', '(?:vs)?codium', 'windsurf', 'rustrover(?:64)?'), 'it can run commands'],
  // Boxes and pages of the Explorer that have only their title: the one that starts programs, the Control Panel and the place for passwords.
  [whole('ausführen', 'exécuter', 'ejecutar', 'выполнить', 'تشغيل', 'esegui', 'executar', 'uitvoeren', 'çalıştır', '运行', '執行', 'ファイル名を指定して実行', '실행', 'windows tools', 'administrative tools', 'windows-tools'), 'it can run commands'],
  [/systemsteuerung|panneau de configuration|panel de control|панель управления|لوحة التحكم|pannello di controllo|painel de control[eo]|configuratiescherm|denetim masası|控制面板|控制台|コントロール ?パネル|제어판/i, 'it can change security settings'],
  [whole('programs and features', 'user accounts', 'system and security', 'network connections', 'network and sharing center', 'programme und features', 'benutzerkonten', 'system und sicherheit', 'netzwerkverbindungen'), 'it can change security settings'],
  [/anmeldeinformationsverwaltung|gestionnaire d['’]identification|administrador de credenciales|диспетчер учетных данных|凭据管理器|認證管理員|資格情報マネージャー|자격 증명 관리자/i, 'it holds passwords'],
  [/msedge|microsoft edge|internet explorer|iexplore/i, 'the web tools have their own browser for websites'], [whole('arc'), 'the web tools have their own browser for websites']
]
// The user's own browser may be watched after they say yes, never used.
export const watchOnly = app => blockedReason(app) === 'the web tools have their own browser for websites'
// Where not even a picture is taken when the user points at something.
export const unseen = app => /passwords|money|asking the user/.test(blockedReason(app) ?? '')
export function blockedReason(app, system = process.platform) {
  if (system === 'win32') { const all = [app.bundle_id, app.name, app.exe].filter(Boolean).map(s => String(s).trim().replace(/\.(?:exe|msc|cpl)$/i, '')), hit = BLOCKED_WIN.find(([re]) => all.some(s => re.test(s))); if (hit) return hit[1] }
  const id = `${app.bundle_id ?? ''} ${app.name ?? ''}`
  return BLOCKED.find(([re]) => re.test(id))?.[1] ?? null
}

// Words are compared in one plain form. Names come with hidden characters (“Lö&shy;schen”), vowel signs, letters in other
// shapes (إرسال and ارسال), or as sendMessage and place_order.
const flat = s => { s = String(s ?? '').normalize('NFKC').replace(/[\p{Cf}\u034f\u0640\u064b-\u065f\u0670]/gu, '').replace(/[أإآٱ]/g, 'ا').replace(/[‘’ʼ´`]/g, "'").replace(/[\s_]+/g, ' ').trim(); return /^\S+$/.test(s) ? s.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2') : s }
// \b knows only English letters. This is the edge of a word in every script that has such edges.
const words = (...lists) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${lists.join('|')})(?![\\p{L}\\p{N}])`, 'iu')
// Chinese and Japanese write without gaps. What says that something is done already, or only lists it, is left out: 送信済み is
// “sent”. So is a thing that is named after the deed: 共享文件夹 is a shared folder, 同意書 a form. But 删除文件夹 deletes one.
const signs = (...lists) => new RegExp(`(?<![已非未])(?:${lists.join('|')})(?![済济者元日]|履歴|记录|記錄|番号|(?<=共享|分享|共有)(?:文件夹|文件夾|資料夾|フォルダ)(?!を)|(?<=同意|承諾|授权|授權)[書书](?!\\p{L})|(?<=发布|發布|安装|安裝)(?:说明|說明)|(?<=送信|公開|投稿|发送|發送|发布|發布)(?:时刻|時刻))`, 'u')
const either = (...res) => ({ test: s => { s = flat(s); return res.some(r => r.test(s)) }, find: s => { s = flat(s); for (const r of res) { const m = r.exec(s); if (m) return m[0] } return null } })

// Paying and ordering. In the person's own browser these need a pressed yes, because a card may be saved there.
const PAY = ["pay|buy|purchase|check ?out|order now|book now|donate|(?:place|submit) (?:(?:your|my|our|the|this|an?) )?(?:order|bid)|(?:complete|confirm|finish) (?:(?:your|my|the|this) )?(?:order|purchase|payment|booking|checkout)|(?:send|transfer|wire|withdraw) (?:money|funds)|top ?up|(?:rent|upgrade) now|order again|^re-?order$",
  'bezahlen|jetzt zahlen|^zahlen$|kaufen|bestellen|überweisen|jetzt buchen|(?:kauf|bestellung|buchung) (?:abschließen|aufgeben|abschicken|bestätigen)',
  "payer(?! (?:name|details?|id|info|information|e?-?mail|address|list|account|reference|type|country|phone|number)(?!\\p{L}))|acheter|^commander$|commander maintenant|(?:passer|valider|confirmer|finaliser) (?:la |ma |votre )?commande|faire un don",
  'pagar|comprar|(?:realizar|hacer|tramitar|confirmar) (?:el |mi |tu |su )?pedido|donar',
  'оплатить|заплатить|купить|заказать|(?:оформить|подтвердить) заказ|перевести деньги|пожертвовать',
  '(?:^ال)?دفع|ادفع|(?:^ال)?شراء|اشتري?|اطلب الان|(?:تاكيد|اتمام|ارسال) (?:الطلب|الشراء)|تبرع',
  "paga(?:re|ar|mento)?|acquista|compra(?:re|r)?|betalen|afrekenen|kopen|bestelling plaatsen|finalizar (?:compra|pedido)|satın al|öde(?:me yap)?|sipariş ver"]
const PAY_SIGNS = ['支付|付款|购买|購買|下单|下單|结账|結帳|结算|支払|購入|注文|レジに進む|转账|轉帳|振込|振り込|결제|구매|주문하기']
// Everything else that sends, publishes, deletes, agrees or cannot be undone.
const ACT = ["send|resend|unsend|paperplane|reply all|submit|post|publish|share|tweet|place order|subscribe|transfer|retweet|repost|delete|erase|remove|purge|destroy|terminate|force push|remote wipe|wipe (?:all|the|this|my|your|data|disk|drive|device|everything|phone|iphone|ipad|mac|now|clean|contents?|free space)|trash|empty|move to (?:the )?(?:bin|junk|spam)|discard|don'?t save|revert|overwrite|replace|reset|uninstall|install|sign|agree|accept|authori[sz]e|allow|grant|unsubscribe|leave|block|quit|shut ?down|restart|log ?out|sign ?out|deactivate|clear (?:all |browsing |your )?(?:history(?! brush)|data|cookies)",
  'senden|absenden|abschicken|versenden|verschicken|löschen|entfernen|in den papierkorb(?: legen)?|veröffentlichen|posten|(?<!(?:zellen?|spalten?|zeilen?|tabelle) )teilen|akzeptieren|annehmen|zustimmen|einverstanden|erlauben|zulassen|unterschreiben|verwerfen|nicht (?:sichern|speichern)|ersetzen|überschreiben|zurücksetzen|installieren|deinstallieren|abonnieren|kündigen|abmelden|ausloggen|beenden|neu ?starten|ausschalten',
  "envoyer|expédier|soumettre|supprimer|effacer|(?:mettre|placer) (?:à|dans) la corbeille|publier|partager|accepter|j'accepte|autoriser|signer(?! (?:name|details?|id|info|information|e?-?mail|address|list|role|order|title|certificate)(?!\\p{L}))|résilier|ne pas enregistrer|abandonner|remplacer|réinitialiser|installer|désinstaller|s'abonner|se désabonner|(?:se )?déconnecter|se déconnecter|déconnexion|quitter|redémarrer|éteindre",
  'enviar|mandar|transferir|dar(?:se)? de baja|eliminar|borrar|suprimir|(?:mover|trasladar) a la papelera|vaciar(?: la)?(?: papelera)?|publicar|compartir|aceptar|acepto|permitir|autorizar|firmar|no guardar|descartar|reemplazar|sustituir|restablecer|instalar|desinstalar|suscribirse|cancelar (?:la )?suscripción|cerrar sesión|salir|reiniciar|apagar',
  'отправить|послать|удалить|стереть|(?:переместить )?в корзину|очистить корзину|опубликовать|поделиться|принять|принимаю|согласен|согласна|согласиться|разрешить|подписать|подписаться|отписаться|не сохранять|отменить изменения|заменить|сбросить|установить|выйти|завершить|перезагрузить|выключить',
  "(?:^ال)?ارسال|ارسل|(?:^ال)?حذف|احذف|مسح(?! (?:ضوئي|رمز|الرمز))|امسح(?! (?:رمز|الرمز))|ازالة|نقل (?:الى|ل) ?(?:سلة )?المهملات|افراغ|(?:^ال)?نشر|انشر|مشاركة|شارك|(?:^ال)?قبول|اقبل|اوافق|(?:^ال)?موافقة|(?:^ال)?سماح|توقيع|عدم الحفظ|تجاهل التغييرات|استبدال|اعادة (?:تعيين|تشغيل|ضبط)|(?:الغاء )?تثبيت|(?:الغاء )?(?:ال)?اشتراك|تسجيل (?:ال)?خروج|(?:^ال)?خروج|انهاء|ايقاف التشغيل",
  "invia(?:re)?|elimina(?:re|r)?|cancellare|sposta nel cestino|pubblica(?:re)?|condividi|accetta(?:re)?|accetto|sostituisci|non salvare|esci|excluir|apagar|aceitar|aceito|partilhar|compartilhar|não (?:salvar|guardar)|verzenden|versturen|verstuur|verwijder(?:en)?|publiceren|delen|accepteren|akkoord|niet bewaren|afmelden|gönder|sil|yayınla|paylaş|kabul (?:et|ediyorum)|kaydetme|çıkış yap"]
const ACT_SIGNS = ['发送|發送|传送|傳送|寄出|提交|删除|刪除|移除|清空|移到废纸篓|丢到垃圾桶|发布|發布|發佈|发表|發表|分享|共享|接受|同意|允许|允許|授权|授權|不保存|不存储|不儲存|替换|覆盖|取代|重置|安装|安裝|卸载|订阅|訂閱|退出|登出|注销|重新启动|关机|送信|削除|ゴミ箱に入れる|消去|公開|投稿|共有|承諾|承認|許可|保存しない|破棄|置き換え|上書き|リセット|インストール|登録解除|ログアウト|サインアウト|終了|再起動|申し込む|申込む|보내기|전송|제출|삭제|게시|공유|동의|수락|허용|저장 안 함|로그아웃|종료']
const PAYS = either(words(...PAY), signs(...PAY_SIGNS)), ACTS = either(words(...PAY, ...ACT), signs(...PAY_SIGNS, ...ACT_SIGNS), /🗑|📤|💳/u)
// “Format” means letters and cells nearly everywhere. Only beside a disk does it erase something.
const FORMAT = '(?:re)?format(?:t?ed|t?ing|ieren|iert|er|ear|ar|tare)?|форматировать|تهيئة', DISK = '(?:(?<!google )drive|disk|volume|partition|sd card|memory card|usb stick)s?|festplatte|laufwerk|datenträger|disque|disco|unidad|диск|(?:ال)?قرص', GAP = '[^\\p{L}\\p{N}]+(?:[\\p{L}\\p{N}]+[^\\p{L}\\p{N}]+){0,4}?'
const WIPES = either(words(`(?:${FORMAT})${GAP}(?:${DISK})|(?:${DISK})${GAP}(?:${FORMAT})`), /格式化.*[盘盤]|[盘盤].*格式化|(?:ディスク|ドライブ).*(?:フォーマット|初期化)/), HAS_DISK = either(words(DISK))
// These change only how something is seen, or open a window to search in.
const ONLY_VIEW = new RegExp("(?<![\\p{L}\\p{N}])(?:reset (?:the )?(?:zoom|view|rotation|camera|compass|text size|magnification)|(?:find|search) (?:and|&) replace(?! all)|suchen (?:und|&) ersetzen|rechercher et remplacer|buscar y reemplazar)(?![\\p{L}\\p{N}])|查找和替换|查找与替换|^(?:send (?:to back|backwards?)|remove background|leave full ?screen)$", 'giu')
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
const STORE = /^com\.apple\.(?:appstore|itunes|music|tv|ibooksx|books)|^microsoft\.windowsstore|^winstore\.app/i, GET = /^(?:get|laden|obtenir|obtener|получить|تنزيل|获取|入手)$/iu, PRICED = /[$€£¥₹]\s?\d|\d\s?(?:[€£₹]|(?:usd|eur|gbp|qar|sar|aed|chf)(?!\p{L}))/iu

const MESSAGING = /mail|outlook|messages|mobilesms|whatsapp|telegram|slack|mattermost|rocket\.?chat|teams|discord|signal|messenger|zoom|facetime|spark|thunderbird|webex|wechat|weixin|naver\.line|line\.me|^line$|chat\.google|google[. ]chat|skype|viber|kakaotalk|zulip|feishu|larksuite|dingtalk|threema|beeper|im\.riot|chatwork|^olk\b|yourphone|phone ?link|phoneexperiencehost|smartphone-link|windowscommunicationsapps|(?:^|\s)(?:line|element)\.exe/i
const MODS = { command: 'cmd', meta: 'cmd', super: 'cmd', win: 'cmd', control: 'ctrl', option: 'alt' }
// One name for each key. A line break as a letter presses Return just as its name does, and so does the key beside the numbers.
export const plainKeys = keys => (keys ?? []).flatMap(k => { k = String(k); return /^[^+\s]+(?:\+[^+\s]+)+$/.test(k) ? k.split('+') : k }).map(k => { const t = k.trim(); return t ? /^(?:num(?:pad)?|k(?:ey)?p(?:ad)?)[\s_-]*(?:enter|return)$/i.test(t) || /^[⏎↩↵]$/.test(t) ? 'return' : t : /[\r\n]/.test(k) ? 'return' : k === '\t' ? 'tab' : 'space' })
const chord = (keys, system) => (system === 'win32' && realKeys(plainKeys(keys)).keys) || plainKeys(keys).map(k => MODS[k.toLowerCase()] ?? k.toLowerCase())

// Apps in which Return sends something to someone.
export const messages = app => MESSAGING.test(`${app.bundle_id ?? ''} ${app.name ?? ''}`)

// Names that only nearly match are never enough for one of these.
export const risky = label => RISKY.test(label)

// What a button with only a picture is called inside the app or the page: “trash.fill”, “icon-send”, “btnDelete”.
const LOOKS = /(?<![\p{L}\p{N}])(?:send|paper ?planes?|trash(?: ?can)?|delete|erase|remove|garbage|recycle ?bin|submit|publish|share|checkout|buy|pay|purchase|log ?out|sign ?out|unsubscribe)(?![\p{L}])/iu
export const looksLike = (...hints) => { for (const h of hints) for (const part of String(h ?? '').split(/\s+/)) { const m = LOOKS.exec(flat(part.replace(/[-.:/]+/g, '_')).replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')); if (m) return m[0].toLowerCase() } return null }
const main = step => chord(step.keys).at(-1) ?? '', enters = step => step.do === 'key' && ['return', 'enter'].includes(main(step))
export const presses = step => enters(step) || (step.do === 'key' && ['space', ' '].includes(main(step)))
// Beside other buttons, Return never means this one.
const DISCARD = either(words("don'?t save|nicht (?:sichern|speichern)|ne pas enregistrer|no guardar|не сохранять|عدم الحفظ|non salvare|não (?:salvar|guardar)|niet bewaren"), /不保存|不存储|不儲存|保存しない|저장 안 함/)
// The space bar in a game goes to the button pressed last, which is often “Restart”. That is no reason to stop at each press.
const GAME = /^(?:re)?start|^reset|^quit|^leave/i

// Returns a short description of what needs the user's yes, or null.
// view: the words around the control, and whether they are a question of their own. hint: what a button without a name is called
// inside. focus: the name of the button that Return or the space bar would press. buttons: the names in the pop-up in front.
// system: on Windows cmd means ctrl, and other keys delete and quit.
const FILES = /^(?:file |windows )?explorer(?:\.exe)?$/i
// The same deeds in the words of Windows. Its names can still hold the letter that is pressed with Alt: “E&xit”, “是(Y)”.
const WIN_ACT = either(words("exit(?! (?:full ?screen|slide ?show|edit(?:ing)?|preview|view|mode))|^recycle$|(?:move|send) to (?:the )?recycle bin|end (?:task|process)|^turn off$|run as (?:administrator|a? ?different user)|run with powershell|open (?:in )?(?:windows )?terminal|open (?:powershell|command) window here",
  "papierkorb (?:ent)?leeren|als administrator ausführen|mit powershell ausführen|in(?: windows-?)? ?terminal öffnen|vider la corbeille|exécuter en tant qu'administrateur|ejecutar como administrador|запуск от имени администратора|تشغيل كمسؤول|esegui come amministratore"), /以管理员身份运行|以系統管理員身分執行|管理者として実行|관리자 권한으로 실행/)
const WIN_RISKY = { test: s => RISKY.test(s) || WIN_ACT.test(s), find: s => RISKY.find(s) ?? WIN_ACT.find(s) }, unmarked = s => String(s ?? '').replace(/\s*\(&?[a-z0-9]\)(?=\s*(?:…|\.{3})?\s*$)/i, '').replace(/&(?=[\p{L}\p{N}])/u, '')
const TO_ALL = /^(?:yes|ja|oui|s[ií]) (?:to all|(?:für )?alle|pour tout|a todo)$|^(?:ja|oui), (?:alle|tous)$/iu
// Files that start something when they are opened.
const STARTS = /\.(?:exe|com|bat|cmd|ps1|vb[es]?|jse?|wsf|hta|msi|msix|appx|lnk|url|reg|scr|jar|msc|cpl|inf|pif|appref-ms)$/i
export function needsYes(step, label, app, view = { text: '', dialog: false }, system = process.platform) {
  const messaging = messages(app), shop = STORE.test(app.bundle_id ?? ''), win = system === 'win32', files = win && [app.bundle_id, app.name, app.exe].some(s => FILES.test(s ?? '')), RISK = win && !view.web ? WIN_RISKY : RISKY, ok = l => plainOk(l) || win && TO_ALL.test(flat(l)); if (win) label = unmarked(label)
  if (step.risky) return step.risky
  if (files && (step.do === 'double_click' || view.opens) && (STARTS.test(label.trim()) || blockedReason({ name: label }, system))) return `Open “${label}”, which may start a program`
  if (step.do === 'click') {
    if (RISK.test(label) || (/^(?:re)?format$/i.test(flat(label)) && HAS_DISK.test(view.text))) return `Press “${label}”`
    if (messaging && CALLS.test(flat(label))) return `Press “${label}”, which may call somebody`
    if (shop && label.length < 24 && (GET.test(flat(label)) || PRICED.test(label))) return `Press “${label}”, which may buy or install something`
    // A plain OK can mean anything, so read what is around it.
    if (ok(label) && RISK.test(view.text)) return `Press “${label}” (“${RISK.find(view.text)}” is mentioned in this window)`
    if (!label && messaging) return 'Press a button that has no name'
    const looks = !label && looksLike(view.hint); if (looks) return `Press a button without a name that looks like “${looks}”`
  }
  if (step.do === 'drag' && (RISKY.test(step.dropOn) || BIN.test(step.dropOn))) return `Drag “${label || 'this'}” to “${step.dropOn}”`
  if (step.do === 'click_at') return messaging ? 'Click a spot on the screen it cannot name' : null
  // What counts in a menu is the item itself: “Format” in the menu bar formats nothing. A submenu between them can be the deed
  // too, as in Delete › Rows. In an app that sends messages, dots at the end are not relied on.
  if (step.do === 'menu') { const path = (step.path ?? []).map(p => win ? unmarked(p) : String(p)), item = path.at(-1) ?? ''; if ((messaging || !onlyOpens(item)) && [item, ...path.slice(1, -1)].some(p => RISK.test(p))) return `Choose “${path.join(' › ')}”` }
  // In a question of Windows a letter presses the button that has it, with Alt or, where there is no field to write in, alone.
  if (win && view.dialog && !view.web && ['key', 'type'].includes(step.do)) {
    const k = step.do === 'key' ? chord(step.keys ?? [], system) : [], alt = k.includes('alt'), letters = step.do === 'type' ? [...String(step.text ?? '').toLowerCase()] : k.includes('ctrl') || [...(k.at(-1) ?? '')].length !== 1 ? [] : [k.at(-1)]
    const b = alt || !view.field ? (view.buttons ?? []).find(b => letters.some(c => /[\p{L}\p{N}]/u.test(c) && b.toLowerCase().includes(c)) && !GAME.test(flat(b)) && (RISK.test(unmarked(b)) || ok(unmarked(b)) && RISK.test(view.text))) : null; if (b) return `Press ${step.do === 'type' ? 'letters' : k.join(' + ')}, which may press “${b}”`
  }
  if (step.do === 'key') {
    const k = chord(step.keys ?? [], system), main = k.at(-1), cmd = k.includes(win ? 'ctrl' : 'cmd')
    if (win) {
      if (main === 'delete' && (k.includes('shift') || files || messaging) || cmd && main === 'd' && (files || messaging && !view.web && !k.includes('shift'))) return 'Delete with the keyboard'
      if (files && ['return', 'enter'].includes(main)) return 'Press Return, which may open or start something'        // the address line there starts programs
      if (messaging && k.includes('alt') && main === 's') return 'Send the message'
      if (k.includes('alt') && main === 'f4') return `Quit ${app.name}`
    }
    if (messaging && ['return', 'enter'].includes(main)) return 'Press Return, which may send the message'
    if (messaging && cmd && k.includes('shift') && main === 'd') return 'Send the message'
    if (presses(step) && view.focus && !GAME.test(flat(view.focus)) && needsYes({ do: 'click' }, view.focus, app, view, system)) return `Press ${enters(step) ? 'Return' : 'Space'}, which presses “${view.focus}”`
    // The button that Return presses in a pop-up seldom has the focus, and “Are you sure?” does not say what it does. Its name does.
    if (presses(step) && view.dialog) { const deed = [view.text, ...(view.buttons ?? []).filter(b => view.buttons.length < 2 || !DISCARD.test(b))].find(t => RISK.test(win ? unmarked(t) : t)); if (deed !== undefined) return deed === view.text ? 'Confirm this dialog with the keyboard' : `Confirm this dialog with the keyboard, which may press “${deed}”` }
    if (cmd && ['delete', 'backspace'].includes(main)) return 'Delete with the keyboard'
    if (cmd && ['q', 'w'].includes(main)) return main === 'q' ? `Quit ${app.name}` : null
  }
  if (step.do === 'type' && messaging && /[\r\n]/.test(step.text ?? '')) return 'Type a message with a line break, which may send it'
  return null
}

export const isSecret = el => !!el?.is_password || /secure|password|passcode/i.test(`${el?.role ?? ''} ${el?.subrole ?? ''} ${el?.label ?? ''}`)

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
const DECIDES = words('approve|reject|decline|deny|merge(?! (?:(?:all|selected) )?(?:cells|horizontally|vertically|all|layers|shapes|fields|down))|(?:re)?deploy|roll ?back|promote|revoke|release(?! notes)|sign ?out|log ?out|make (?:public|admin|owner)|close (?:(?:my|your|the|this) )?account|withdraw|restore|run workflow|^wipe$|cancel (?:(?:my|your|the|this) )?(?:subscription|order|booking|reservation|membership|plan)|genehmigen|freigeben|weiterleiten|ablehnen|zusammenführen|approuver|rejeter|refuser|fusionner|aprobar|rechazar|fusionar|одобрить|отклонить|переслать|^перевести$|رفض|دمج|^تحويل$|الغاء (?:الطلب|الحجز)'), DECIDES_SIGNS = /批准|拒绝|拒絕|合并|合併|部署|却下|拒否|マージ|デプロイ|转发|轉發|転送/
// Here Return posts what stands in the field. In most other long fields it only begins a new line. A field for a message or a
// comment says so itself, on whatever site it is.
const POSTS = /(^|\.)(linkedin|facebook|messenger|instagram|threads|twitter|x|reddit|tiktok|bsky|mastodon|intercom|zendesk)\.\w+|(^|\.)(chat|messages?|messaging|talk|dm)\./
const WRITES = either(words('messages?|reply|comments?|chat|say something|nachricht(?:en)?|antwort(?:en)?|kommentar(?:e|ieren)?|répon(?:dre|se)|commentaires?|mensajes?|respuesta|responder|comentarios?|сообщени[ея]|ответ(?:ить)?|комментари[йи]|رسالة|رد|تعليق'), /消息|訊息|留言|评论|評論|回复|回覆|メッセージ|返信|コメント|메시지|댓글/), SEEKS = either(words('search|find|filter|suchen?|(?:re)?chercher|buscar|поиск|بحث'), /搜索|搜尋|検索|검색/)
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
const BUYS = /^(?:purchase|buy-?now|place-?order|one-?click)$/i
// Opening an address can be the deed as well, and then it asks just as the link to it would.
export function needsYesToOpen(address, signedIn = false) { const d = deed(address); return d ? { question: `Open an address that does something at once (“${d}”)`, firm: signedIn && BUYS.test(d.replace(/_/g, '-')) } : null }
// A link that only leads to another page. One without an address, or with a script or a method behind it, is a button in disguise.
const leads = ({ role, url, acts }) => role === 'link' && !acts && /^https?:/i.test(url ?? '') && !/#$/.test(url)
// Read through accessibility, a link does not tell whether a method hangs on it. One that says nothing but the deed, “Approve”
// or “Buy”, is taken for a button, unless its address is plainly a page of that name.
export const deedOnly = (label, url) => {
  const s = flat(label), w = s.toLowerCase().split(' ').filter(Boolean); if (!w.length || w.length > 2 || !(PAYS.test(s) || DECIDES.test(s) || DECIDES_SIGNS.test(s))) return false
  let path = ''; try { path = decodeURIComponent(new URL(url).pathname).toLowerCase() } catch {} return !w.some(x => x.length > 2 && path.includes(x))
}
const cookies = (label, view) => !!view.dialog && /cookie/i.test(view.text) && DECLINE.some(r => r.test(String(label).trim()))

// facts: what the page itself says about the control. role, url: a link and where it goes. acts: a script or a method hangs on it.
// submits, submitLabel: the form it sends off. hint: what a button without a name is called in the page. focus: the same facts
// for the button that has the focus, which Return and the space bar press. long: a field with several lines. message, kind: of a
// browser message. signedIn: this is the person's own browser. free: they gave full access. field: a place to write in. says:
// what stands in it while it is empty. shown: the words that can be seen on it, where its name for screen readers is another.
export function needsYesOnWeb(step, label, site, view, facts = {}) {
  // A click into a field only puts the cursor there, whatever the field is called: “Payer name”, “Send a message”.
  if (step.do === 'click' && facts.field && !step.risky) return null
  const asked = onWeb(step, label, site, view, facts) ?? (facts.shown && step.do === 'click' ? onWeb(step, facts.shown, site, view, facts) : null); if (asked) return asked
  if (!mustPress(step, label, view, facts)) return null
  const name = presses(step) ? facts.focus?.label || facts.submitLabel : facts.shown || label; return `Press ${name ? `“${name}”` : 'a button without a name'}, which may pay or order something`
}
function onWeb(step, label, site, view, facts) {
  const asked = needsYes(step, label, { name: site, bundle_id: site }, { ...view, hint: facts.hint, web: true })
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
  if (enters(step) && signedIn && ((facts.long && (!free || POSTS.test(site) || chord(step.keys).some(k => k === 'cmd' || k === 'ctrl'))) || (WRITES.test(facts.says) && !SEEKS.test(facts.says)))) return 'Press Return, which may send or post this'
  if (step.do === 'dialog') return step.accept && facts.kind !== 'alert' ? 'Say OK to the message on this page' : null
  return null
}

// Does this pay or order something in the person's own browser? Then only a pressed yes counts: a card may be saved there.
const SURE = words('now|place|submit|confirm|complete|finish|1-click|one-click'), TILL = /^(?:go|proceed|continue) to check ?out$/i
// A list or a paper about paying pays nothing: “Purchase history”. It still asks, but may run out like other questions.
const ABOUT_PAY = /(?<![\p{L}\p{N}])(?:pay|purchase|buy|donate)s?[ -](?:history|slips?|stubs?|rolls?|periods?|dates?|days?|grades?|scales?|rates?|gap|details|info(?:rmation)?|lists?|logs?|reports?|records?|settings|policy|guide|terms|status)(?![\p{L}\p{N}])/giu
// A page that says it will take money now. There a plain Confirm is the deed, also when it is not in a pop-up.
const TILL_PAGE = /(?:will be|you(?:'|’)ll be) charged|we(?:'|’| wi)ll charge|card ending|ending in \d{4}|amount due|wird belastet|sera débitée?|se (?:te |le )?cobrará|будет списан|سيتم خصم/iu
const DUE = words('rent|hire|unlock|join|bid|tip|finish|complete|proceed|continue|confirm|submit|subscribe|upgrade|renew|book|reserve|order|start|get|accept|agree|yes|next|weiter|continuer|continuar|متابعة')
export function mustPress(step, label, view, facts = {}) {
  if (!facts.signedIn) return false
  if (/\b(?:pays?|paying|buys?|buying|purchas\w+|orders?|ordering|checks? out)\b/i.test(String(step.risky ?? '').replace(/\bin order\b/gi, ''))) return true
  if (step.do === 'dialog') return !!step.accept && PAYS.test(facts.message)
  const key = presses(step), f = key ? facts.focus : facts, name = key ? f ? f.label : enters(step) ? facts.submitLabel : '' : label, named = flat(name).replace(ABOUT_PAY, ' ')
  if (!key && (step.do !== 'click' || facts.field)) return false
  if (f?.shown && mustPress({ do: 'click' }, f.shown, view, { ...f, signedIn: true, shown: '' })) return true
  if (['tab', 'option', 'radio', 'checkbox', 'switch', ...FIELDS].includes(f?.role) || TILL.test(flat(name))) return false
  if (BUYS.test(deed(f?.url)?.replace(/_/g, '-') ?? '')) return true
  if (PAYS.test(named) || /^order$/i.test(flat(name)) || (PRICED.test(name) && DUE.test(flat(name)))) return !leads(f ?? {}) || SURE.test(flat(name))        // a link called “Buy a bike” only leads to the shop
  if (!name && /buy|pay|purchase|checkout/.test(looksLike(f?.hint) ?? '')) return true
  if (view?.page && plainOk(name ?? '') && (!key || f || facts.submits) && PRICED.test(view.page) && TILL_PAGE.test(view.page)) return true
  return !!view?.dialog && PAYS.test(view.text) && (plainOk(name) || key)
}
// A part of another site inside the page can only be seen as a picture. Nearly every card form and quick-pay button is one.
// from: what the page says about that part, such as its address. around: the words on the page. A film or a map sells nothing.
const TILL_FRAME = /(?<![a-z])(?:pay(?:ment|pal|ments|button|js)?|g(?:oogle)?-?pay|apple-?pay|stripe|adyen|braintree|klarna|checkout|(?:credit-?)?card-?(?:number|form|element|cvc|expiry)|credit-?card|cvc|billing|donat\w*|buy|purchase)(?![a-z])/i
const SHOWS_ONLY = /^https?:\/\/(?:[\w-]+\.)*(?:youtube(?:-nocookie)?\.com|vimeo\.com|dailymotion\.com|openstreetmap\.org|google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)(?:[/:?]|$)/i
export const mayPay = (from, src, around) => TILL_FRAME.test(from) || (!SHOWS_ONLY.test(src) && PRICED.test(around) && PAYS.test(around))

// Are these still the same words as some seconds ago? Only a clock or a countdown in them may have gone on, by about the time
// that has passed. Money and every other number belong to what the person said yes to. loose is for the long text of a pop-up
// or a page, where a progress or a number of messages may change too, but never the money.
const MONEY = /(?:[$€£¥₹]|(?<!\p{L})(?:usd|eur|gbp|qar|sar|aed|chf)(?!\p{L}))\s?\d[\d.,'’]*|\d[\d.,'’]*\s?(?:[€£¥₹$円元]|(?:usd|eur|gbp|qar|sar|aed|chf)(?!\p{L}))/giu
const CLOCK = /(?<![\d:.,])(?:\d{1,3}(?::\d\d){1,2}(?![\d:])|\(\d{1,4}\)|\d{1,4}(?=\s?(?:s|secs?|seconds?|mins?|minutes?|sek|sekunden?|secondes?|segundos?|minuten?|minutos?|сек|мин)(?![\p{L}\p{N}])))/giu
export function still(was, now, seconds = 5, loose = false) {
  const read = s => { const times = [], money = []; s = flat(s).toLowerCase().replace(/\s+/g, ' ').replace(MONEY, m => { money.push(m.replace(/\s/g, '')); return '¤' }).replace(CLOCK, m => { times.push({ down: m[0] === '(', s: m.replace(/[()]/g, '').split(':').reduce((n, x) => n * 60 + Number(x), 0) }); return '⏱' }).replace(/⏱\s?(\p{L}+?)s?(?!\p{L})/gu, '⏱$1'); return { text: loose ? s.replace(/[\d⏱]+/g, '') : s, times, money: money.join() } }
  // Cut off at the end, both may be cut a letter apart.
  const cut = loose && /…$/.test(was) && /…$/.test(now), [a, b] = [was, now].map(s => read(cut ? String(s).slice(0, -12) : s)), n = Math.min(a.text.length, b.text.length) - 2
  return (cut ? n > 0 && a.text.slice(0, n) === b.text.slice(0, n) : a.text === b.text) && a.money === b.money && (loose || a.times.every((t, i) => { const gone = t.s - b.times[i].s; return gone <= seconds + 3 && gone >= (t.down ? 0 : -seconds - 3) }))
}
// And the same address? What only makes it new each time may differ: the time, or a mark against forgery.
const FRESH = /^(?:_|t|ts|time|timestamp|cb|nonce|_?csrf\w*|xsrf\w*|authenticity_token|sig|signature|expires|rnd|rand)$/i, STAMP = /^1[6-9]\d{8}(?:\d{3})?$/
export function sameLink(was, now) {
  if ((was || '') === (now || '')) return true
  let a, b; try { a = new URL(was); b = new URL(now) } catch { return false }
  const rest = u => JSON.stringify([u.origin, u.username, u.pathname, u.hash, [...u.searchParams].map(([k, v]) => FRESH.test(k) || STAMP.test(v) ? [k] : [k, v])]); return rest(a) === rest(b)
}

// The title of a tab that may show money or passwords. Only the title is known there, not the address. Names that are ordinary
// words too count only where a site puts its own name: at the start, or after a dash or a bar.
const SECRET_TITLE = words('pass ?words?|passcodes?|passwörter|mots? de passe|contraseñas?|парол[ьи]|كلمات? (?:ال)?مرور|online banking|hsbc|barclays|citi(?:bank)?|wells ?fargo|american express|western union|qnb|cbq|qib|paypal|venmo|coinbase|binance|robinhood|etoro|payoneer|charles schwab|metamask|tradingview'), SECRET_NAME = /(?:^|[-–—|·:]\s*)(?:chase|wise|fidelity|vanguard|schwab|stripe|revolut|kraken|plaid)(?![\p{L}\p{N}])/iu
export const secretTitle = t => { t = String(t ?? ''); return /passwords|money/.test(blockedReason({ name: t }) ?? '') || SECRET_TITLE.test(flat(t)) || SECRET_NAME.test(t) }

// The number of a payment card, by its first digits, its length and its check digit.
export function cardNumber(text) {
  for (const m of String(text ?? '').matchAll(/(?<!\d)\d(?:[ -]?\d){13,18}(?!\d)/g)) { const d = m[0].replace(/\D/g, ''); if (/^(?:4(?:\d{15}|\d{18})|(?:5[1-5]|2[2-7])\d{14}|3[47]\d{13}|3(?:0[0-5]|[68]\d)\d{11}|(?:6011|65\d\d|64[4-9]\d|62\d\d)\d{12,15}|35\d{14})$/.test(d) && [...d].reverse().reduce((n, c, i) => n + (i % 2 ? (c * 2 > 9 ? c * 2 - 9 : c * 2) : +c), 0) % 10 === 0) return true }
  return false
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
