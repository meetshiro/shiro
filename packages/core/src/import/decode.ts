/**
 * A text file's characters, whatever wrote it: UTF-16 when it starts with a UTF-16 byte order
 * mark (Notepad's "Unicode", older Word's "Unicode Text"), else UTF-8 when the bytes are valid
 * UTF-8 (even holding a "�" of their own), else Japanese in Shift_JIS or EUC-JP when they read as
 * Japanese in one of them (Notepad and most Japanese editors saved Shift_JIS for decades), else
 * Windows-1252: a single odd character never turns every accent of a UTF-8 file into mojibake.
 * The byte order mark goes; line ends become "\n".
 */
export function decodeText(data: Uint8Array): string {
  let text: string
  if (data[0] === 0xff && data[1] === 0xfe) text = new TextDecoder('utf-16le').decode(data)
  else if (data[0] === 0xfe && data[1] === 0xff) text = new TextDecoder('utf-16be').decode(data)
  else {
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(data)
    } catch {
      text = japaneseText(data) ?? new TextDecoder('windows-1252').decode(data)
    }
  }
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
}

/**
 * The bytes read as Shift_JIS or EUC-JP, when that gives Japanese. Accented letters of a Western
 * file can pair up into valid kanji ("été" does), but never into kana, and no Japanese prose is
 * without them: a quarter of the characters past ASCII must be hiragana or katakana.
 */
function japaneseText(data: Uint8Array): string | null {
  let best: { text: string; share: number } | null = null
  for (const encoding of ['shift_jis', 'euc-jp']) {
    let text: string
    try {
      text = new TextDecoder(encoding).decode(data)
    } catch {
      continue // A runtime built without the Japanese encodings.
    }
    const wide = text.match(/[^\0-\x7f]/g)?.length ?? 0
    const kana = text.match(/[\u3041-\u3096\u30a1-\u30fa]/g)?.length ?? 0
    const broken = text.match(/\ufffd/g)?.length ?? 0
    // A few characters of another code page (Windows' own additions) do not spoil the rest.
    if (!wide || broken > wide / 50) continue
    const share = kana / wide
    if (share >= 0.25 && (!best || share > best.share)) best = { text, share }
  }
  return best?.text ?? null
}
