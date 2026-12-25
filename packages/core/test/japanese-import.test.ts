import { describe, expect, it } from 'vitest'
import { planText } from '../src'
import { aozoraText, isJapaneseBreak, isJapaneseChapter } from '../src/import/japanese'

const utf8 = (s: string) => new TextEncoder().encode(s)
const SERIAL = `第一章\u3000嵐の夜

\u3000灯台の灯りが消えた。
「誰だ」
\u3000彼は振り返った。

\u3000それから三日が過ぎた。
◇
\u3000翌朝、船が着いた。
\u3000海は静かだった。

第二章\u3000港

\u3000港には誰もいなかった。`

describe('Japanese plain text', () => {
  it('reads a line as a paragraph, chapters and breaks, and keeps the indents', async () => {
    const plan = await planText('灯台.txt', utf8(SERIAL))
    expect(plan.language).toBe('ja')
    expect(plan.manuscript.map((c) => c.title)).toEqual(['第一章　嵐の夜', '第二章　港'])
    const [one, two] = plan.manuscript[0]!.children
    expect(one!.body).toBe(
      '　灯台の灯りが消えた。\n\n「誰だ」\n\n　彼は振り返った。\n\n　\n\n　それから三日が過ぎた。',
    )
    expect(two!.body).toBe('　翌朝、船が着いた。\n\n　海は静かだった。')
  })

  it('drops the blank lines a web text puts between all its paragraphs', async () => {
    const plan = await planText(
      'a.txt',
      utf8('朝だった。\n\n雨が降る。\n\n「おはよう」\n\n彼は笑う。'),
    )
    expect(plan.manuscript[0]!.body).toBe('朝だった。\n\n雨が降る。\n\n「おはよう」\n\n彼は笑う。')
  })

  it('knows chapters from sentences that start alike', () => {
    for (const l of ['第3話「港」', '第十二章', 'プロローグ', '序章　夜明け', '■第１章　海'])
      expect(isJapaneseChapter(l), l).toBe(true)
    for (const l of [
      '　第一章を読み終えた彼は、本を閉じた。',
      '第三部隊が来た。',
      '終章まで読んだ',
    ])
      expect(isJapaneseChapter(l), l).toBe(false)
    for (const l of ['◇', '◆◇◆', '　＊　＊　＊', '――――']) expect(isJapaneseBreak(l), l).toBe(true)
    for (const l of ['「……」', '――', '――行くぞ。']) expect(isJapaneseBreak(l), l).toBe(false)
  })

  it('reads the notes of an Aozora Bunko file', () => {
    const rule = '-'.repeat(55)
    expect(
      aozoraText(
        `こころ\n${rule}\n【テキスト中に現れる記号について】\n${rule}\n\u3000私《わたくし》はその人を先生と呼んだ［＃「先生」に傍点］。\n［＃改ページ］\n\u3000次。`,
      ),
    ).toBe('こころ\n　私《わたくし》はその人を先生と呼んだ。\n\n◇\n\n　次。')
    expect(aozoraText('その人を先生［＃「先生」に傍点］と呼ぶ。')).toBe(
      'その人を《《先生》》と呼ぶ。',
    )
  })
})
