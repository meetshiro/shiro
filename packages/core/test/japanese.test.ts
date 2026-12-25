import { describe, expect, it } from 'vitest'
import { analyzeProse, ProseBook, proseDefaults } from '../src'
import { decodeText } from '../src/import/decode'
import { inlineMarkdown, parseBody } from '../src/compile/markdown'
import {
  escapeRuby,
  gridLines,
  gridPages,
  manuscriptText,
  platformText,
  proofJapanese,
  rubyPieces,
  stripRuby,
  textLines,
  uprightSpans,
  variantCounts,
  writeRuby,
} from '../src/japanese'
import { countWords } from '../src/vault/words'

const fixed = (text: string) => {
  let out = text
  for (const h of [...proofJapanese(text)].reverse())
    if (h.fix !== undefined) out = out.slice(0, h.from) + h.fix + out.slice(h.to)
  return out
}

describe('ruby and dots', () => {
  it('reads the notation', () => {
    expect(rubyPieces('彼は｜漢字《かんじ》と《《言葉》》。')).toEqual([
      { text: '彼は' },
      { text: '漢字', ruby: 'かんじ' },
      { text: 'と' },
      { text: '言葉', dots: true },
      { text: '。' },
    ])
    expect(rubyPieces('この漢字《かんじ》')).toEqual([
      { text: 'この' },
      { text: '漢字', ruby: 'かんじ' },
    ])
    expect(rubyPieces('|Tokyo《とうきょう》')[0]).toEqual({ text: 'Tokyo', ruby: 'とうきょう' })
  })
  it('leaves book titles and stray signs alone', () => {
    for (const t of ['名著《罪と罰》を読む', '新聞《朝日》', 'a | b 《x', '《》'])
      expect(stripRuby(t)).toBe(t)
  })
  it('round trips, escaped text too', () => {
    for (const t of ['｜漢字《かんじ》', '《《言葉》》', '漢字《かんじ》', '｜《《a》》']) {
      const lit = escapeRuby(t)
      expect(stripRuby(lit)).toBe(t)
      expect(rubyPieces(lit)).toHaveLength(1)
      const written = rubyPieces(t).map(writeRuby).join('')
      expect(rubyPieces(written)).toEqual(rubyPieces(t))
    }
  })
  it('never counts readings', () => {
    expect(countWords('｜漢字《かんじ》')).toBe(countWords('漢字'))
  })
})

describe('manuscript paper', () => {
  it('counts lines as the paper takes them', () => {
    expect(gridLines('あ'.repeat(20), 20)).toBe(1)
    expect(gridLines('あ'.repeat(21), 20)).toBe(2)
    // A full stop hangs on a full line.
    expect(gridLines(`${'あ'.repeat(20)}。`, 20)).toBe(1)
    expect(gridLines(`${'あ'.repeat(20)}。」`, 20)).toBe(1)
    // An opening bracket never ends a line, a small kana never starts one.
    expect(gridLines(`${'あ'.repeat(19)}「${'あ'.repeat(19)}`, 20)).toBe(2)
    expect(gridLines(`${'あ'.repeat(19)}「${'あ'.repeat(20)}`, 20)).toBe(3)
    expect(gridLines('', 20)).toBe(1)
    expect(gridLines('…'.repeat(50), 20)).toBe(3)
  })
  it('counts speech and blank lines as whole lines', () => {
    expect(textLines('　はい。\n「うん」\n\n　そう。', 20)).toBe(4)
    expect(gridPages(21)).toBe(2)
  })
  it('keeps indents and breaks of the source, not its markup', () => {
    expect(manuscriptText('　｜漢字《かんじ》が**太い**。\n\n「はい」\n\n***\n\n　次。')).toBe(
      '　漢字が太い。\n「はい」\n　\n　次。',
    )
  })
})

describe('upright figures', () => {
  it('finds two figures and !?', () => {
    const t = '12月の!?と2025年とA1'
    expect(uprightSpans(t).map((s) => t.slice(s.from, s.to))).toEqual(['12', '!?'])
  })
})

describe('proof', () => {
  it('puts the signs right', () => {
    expect(fixed('「そうだ。」')).toBe('「そうだ」')
    expect(fixed('「本当か？うそだ！」')).toBe('「本当か？　うそだ！」')
    expect(fixed('待って…そんな―')).toBe('待って……そんな――')
    expect(fixed('それは・・・まさか...')).toBe('それは……まさか……')
    expect(fixed('ｶﾞｽが漏れた!')).toBe('ガスが漏れた！')
    expect(fixed('そんな!?　3.5倍、')).toBe('そんな!?　3.5倍、')
    expect(fixed('「何！？」と。')).toBe('「何！？」と。')
  })
  it('says nothing of clean prose', () => {
    const t =
      '　吾輩は猫である。名前はまだ無い。\n「どこで生れたか、とんと見当がつかぬ……」\n　何でも薄暗い所で――泣いていた。\n「本当に？　嘘だろう！」'
    expect(proofJapanese(t)).toEqual([])
  })
  it('holds indents to what the text does', () => {
    expect(fixed('　一つ目。\n　二つ目。\n三つ目。\n「はい」\n　「いいえ」\n「うん」')).toBe(
      '　一つ目。\n　二つ目。\n　三つ目。\n「はい」\n「いいえ」\n「うん」',
    )
    expect(proofJapanese('一つ目。\n二つ目。')).toEqual([])
  })
  it('finds a bracket left open', () => {
    expect(proofJapanese('「はい\nそう」').map((h) => h.kind)).toEqual(['unmatched', 'unmatched'])
  })
  it('finds one word written two ways, outside speech', () => {
    const t = 'それは出来る。できると思う。できた。「出来るさ」'
    expect(proofJapanese(t)).toEqual([{ from: 3, to: 5, rule: 'variant', fix: 'でき' }])
    expect(proofJapanese('コンピューターとコンピュータとコンピューター')).toHaveLength(1)
    // The book decides.
    const book = variantCounts('出来る。出来た。出来ない。')
    expect(proofJapanese('できる。', book)).toEqual([
      { from: 0, to: 2, rule: 'variant', fix: '出来' },
    ])
    expect(proofJapanese('仕事のことを')).toEqual([])
  })
  it('is part of the prose report, in Japanese only', () => {
    const settings = proseDefaults({ language: 'ja' })
    const book = new ProseBook('ja')
    book.set('a', '出来る。出来た。')
    book.set('b', 'できる。')
    const r = analyzeProse('できる。「そうだ。」', {
      lang: 'ja',
      settings,
      baseline: book.baseline,
    })
    expect(r.findings.map((f) => [f.rule, f.hint])).toEqual([
      ['variant', '出来'],
      ['notation', ''],
    ])
    book.set('a', null)
    expect(book.baseline.variants).toEqual({ '0\tでき': 1 })
    expect(proseDefaults({ language: 'en' }).off).toContain('notation')
  })
})

describe('publishing sites', () => {
  const md = '　｜漢字《かんじ》と《《言葉》》。\n\n「はい」\n\n***\n\n　彼《か》の人（ひと）。'
  it('writes each site’s signs', () => {
    expect(platformText(md, 'kakuyomu').text).toBe(
      '　｜漢字《かんじ》と《《言葉》》。\n「はい」\n\n　　　＊\n\n　｜彼《か》の人（ひと）。\n',
    )
    expect(platformText(md, 'narou').text).toContain('｜言《・》｜葉《・》。')
    expect(platformText(md, 'narou').text).toContain('人｜（ひと）')
    expect(platformText(md, 'pixiv').text).toContain(
      '[[rb:漢字 > かんじ]]と[[emphasismark:言葉>﹅]]',
    )
    expect(platformText(md, 'aozora').text).toContain('言葉［＃「言葉」に傍点］')
    expect(platformText(md, 'alphapolis').text).toContain('#漢字__かんじ__#')
    expect(platformText(md, 'plain').text).toContain('漢字（かんじ）と言葉。')
  })
  it('spaces speech for the web', () => {
    expect(
      platformText('　一。\n\n「二」\n\n「三」\n\n　四。', 'narou', { spacing: 'speech' }).text,
    ).toBe('　一。\n\n「二」\n「三」\n\n　四。\n')
  })
  it('says what a site would refuse', () => {
    const r = platformText(`｜${'漢'.repeat(12)}《か ん》`, 'narou')
    expect(r.issues.map((i) => i.kind)).toEqual(['base', 'space'])
    expect(r.characters).toBe(12)
  })
})

describe('compile', () => {
  it('reads ruby and joins lines without a space', () => {
    expect(inlineMarkdown('一行目\n｜二行目《に》 a\nb')).toEqual([
      { text: '一行目' },
      { text: '二行目', ruby: 'に' },
      { text: ' a b' },
    ])
    expect(parseBody('　', { noteCount: 0, notes: [] })).toEqual([
      { t: 'p', runs: [{ text: '　' }] },
    ])
  })
})

describe('files', () => {
  it('reads Shift_JIS and EUC-JP', () => {
    const sjis = new Uint8Array([0x82, 0xa0, 0x82, 0xa2, 0x8a, 0xbf, 0x8e, 0x9a, 0x81, 0x42])
    expect(decodeText(sjis)).toBe('あい漢字。')
    const euc = new Uint8Array([0xa4, 0xa2, 0xa4, 0xa4, 0xb4, 0xc1, 0xbb, 0xfa, 0xa1, 0xa3])
    expect(decodeText(euc)).toBe('あい漢字。')
    expect(decodeText(new Uint8Array([0xe9, 0x74, 0xe9]))).toBe('été')
  })
})
