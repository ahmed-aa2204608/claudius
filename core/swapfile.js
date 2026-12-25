// Puts a new version of a file in the place of the old one, the way a Mac program saves: in one move, so that there is never
// half a file, and with the colour tag, the date it was made, and the rights of the old one.
//   osascript -l JavaScript swapfile.js <place of the file> <new version>
ObjC.import('Foundation')
function run([to, from]) {
  const m = $.NSFileManager.defaultManager, u = p => $.NSURL.fileURLWithPath(p), said = e => ObjC.unwrap(e[0].localizedDescription) || 'failed', e = Ref()
  // A folder of the system's on the same disk. A half-written file never appears beside the person's own files.
  const dir = m.URLForDirectoryInDomainAppropriateForURLCreateError($.NSItemReplacementDirectory, $.NSUserDomainMask, u(to), true, e); if (dir.isNil()) return said(e)
  const temp = dir.URLByAppendingPathComponent(u(to).lastPathComponent)
  try { if (!m.copyItemAtURLToURLError(u(from), temp, e)) return said(e); return m.replaceItemAtURLWithItemAtURLBackupItemNameOptionsResultingItemURLError(u(to), temp, $(), 0, null, e) ? 'ok' : said(e) } finally { m.removeItemAtURLError(dir, null) }
}
