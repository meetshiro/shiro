// Japanese plain text, as Notepad, Word and the publishing sites write it: a line is a paragraph,
// indents are full-width spaces, chapters open with 第一章, and a line of ◇ or ＊ parts two scenes.

/** Whether a text is Japanese: kana is in every Japanese text, and in no other. */
export function isJapaneseText(text: string): boolean {
  const some = text.slice(0, 20_000)
  const kana = some.match(/[\u3041-\u3096\u30a1-\u30fa]/g)?.length ?? 0
  const letters = some.match(/\p{L}/gu)?.length ?? 0
  return kana > 0 && kana * 5 > letters
}

const NUMBER = '[0-9０-９一二三四五六七八九十百千〇零壱弐参]+'
const CHAPTER = new RegExp(
  `^(?:第\\s*${NUMBER}\\s*[章話部回幕篇編節夜]|${NUMBER}章|(?:プロローグ|エピローグ|序章|序幕|終章|終幕|幕間|間章|番外編)(?=$|[\\s\u3000:：・―—「『(（]))[^。、]{0,40}$`,
  'u',
)

/** A line that opens a chapter: 第一章 嵐の夜, 第3話「港」, プロローグ. */
export const isJapaneseChapter = (line: string): boolean =>
  CHAPTER.test(line.replace(/^[\s\u3000■□◆◇●○【［]+|[\s\u3000】］]+$/gu, ''))

/** A line that parts two scenes: ◇, ◆◇◆, ＊ ＊ ＊, ――――. */
export const isJapaneseBreak = (line: string): boolean =>
  /^[\s\u3000]*(?:(?:[◇◆＊*☆★●○■□▽▼△▲†※§~～][\s\u3000]*){1,40}|[-―—─━＝=]{3,})$/u.test(line)

/**
 * Aozora Bunko's notes: dots become the ones authors type, the rest (page breaks, indents, how to
 * draw a character) goes, and so does the legend its files open with.
 */
export function aozoraText(text: string): string {
  if (!text.includes('［＃')) return text
  return text
    .replace(/^-{20,}\n[\s\S]*?\n-{20,}\n/m, '')
    .replace(
      /([^\n]+?)［＃「([^」\n]+)」に(?:白ゴマ|丸|白丸|黒三角|白三角|二重丸|蛇の目)?傍点］/gu,
      (all, before: string, words: string) =>
        before.endsWith(words) ? `${before.slice(0, -words.length)}《《${words}》》` : before,
    )
    .replace(/［＃(?:改ページ|改丁|改見開き)］/g, '\n◇\n')
    .replace(/［＃[^］\n]*］/g, '')
}

/**
 * Lines as paragraphs with blank lines between them, as Markdown needs. Where the text puts a blank
 * line between all its paragraphs, that is its spacing; where lines follow each other, a blank one
 * was meant and stays, as a line with its indent alone.
 */
export function japaneseParagraphs(lines: string[]): string {
  const said = (l: string | undefined) => !!l?.trim()
  let close = 0
  let apart = 0
  for (let i = 1; i < lines.length; i++) {
    if (said(lines[i]) && said(lines[i - 1])) close++
    else if (said(lines[i]) && i > 1 && said(lines[i - 2])) apart++
  }
  const keep = close > apart
  const out: string[] = []
  for (const [i, l] of lines.entries()) {
    if (said(l)) out.push(l.replace(/[ \t]+$/, ''))
    else if (keep && out.length && said(lines[i - 1])) out.push('　')
  }
  while (out.length && !said(out[out.length - 1])) out.pop()
  return out.join('\n\n')
}
