// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { fixTypographyMarkdown, fixTypographyRange } from '../src/fix'
import { cleanPastedHTML, looksLikeMarkdown, paragraphPerLine, pasteKey } from '../src/paste'
import { fixTypographyText, NBSP, NNBSP } from '../src/typography'

const make = (markdown: string) =>
  createSceneEditor({ element: document.createElement('div'), markdown, lang: 'en' })

describe('pasting', () => {
  it('turns Word list paragraphs into a list and drops fonts and colours', () => {
    const html =
      '<html xmlns:o="urn:schemas-microsoft-com:office:office"><body>' +
      '<p class=MsoListParagraph style="mso-list:l0 level1 lfo1;color:red"><span style="mso-list:Ignore">1.<span>&nbsp;</span></span>One</p>' +
      '<p class=MsoListParagraph style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">2.</span>Two</p>' +
      '<p class=MsoNormal><span style="font-family:Calibri;font-style:italic">Ital</span></p></body></html>'
    const out = cleanPastedHTML(html)
    expect(out).toContain('<ol>')
    expect(out).toContain('One')
    expect(out).not.toContain('Calibri')
    expect(out).toContain('font-style:italic')
  })

  it('turns Word and Docs footnotes into Shiro footnotes and drops comments', () => {
    const word =
      '<p class=MsoNormal>Text<a href="#_ftn1" name="_ftnref1"><span class=MsoFootnoteReference>[1]</span></a>.</p>' +
      '<div id=ftn1><p class=MsoFootnoteText><a href="#_ftnref1">[1]</a> The <i>note</i>.</p></div>'
    expect(cleanPastedHTML(word)).toContain('data-text="The *note*."')
    const docs =
      '<p>Text<sup><a href="#ftnt1" id="ftnt_ref1">[1]</a></sup> and<sup><a href="#cmnt1" id="cmnt_ref1">[a]</a></sup>.</p>' +
      '<div><p><a href="#ftnt_ref1" id="ftnt1">[1]</a>&nbsp;Docs note</p></div>' +
      '<div><p><a href="#cmnt_ref1" id="cmnt1">[a]</a>A comment</p></div><p></p>'
    const out = cleanPastedHTML(docs)
    expect(out).toContain('data-text="Docs note"')
    expect(out).not.toContain('A comment')
    expect(out).not.toContain('[a]')
  })

  it('reads plain text that looks like Markdown as Markdown', () => {
    expect(looksLikeMarkdown('Some **bold** text')).toBe(true)
    expect(looksLikeMarkdown('- one\n- two')).toBe(true)
    expect(looksLikeMarkdown('Just a sentence.')).toBe(false)
  })
})

describe('plain text pasted with one paragraph a line', () => {
  const lines = (text: string) => {
    const e = make('')
    const parse = pasteKey.get(e.state)!.props.clipboardTextParser as unknown as (
      text: string,
      context: unknown,
      plain: boolean,
      view: unknown,
    ) => { content: { textBetween: (a: number, b: number, sep: string) => string; size: number } }
    const slice = parse(text, e.state.doc.resolve(1), false, e.view)
    const out = slice.content.textBetween(0, slice.content.size, '\n')
    e.destroy()
    return out.split('\n')
  }

  it('keeps its paragraphs when one line starts with a dash', () => {
    // French dialogue typed with a hyphen: the text "looks like Markdown".
    const text =
      'Il entra dans la pièce.\n- Bonjour, dit-il.\n- Salut.\nElle sourit.\nPuis elle partit.'
    expect(lines(text)).toEqual([
      'Il entra dans la pièce.',
      'Bonjour, dit-il.',
      'Salut.',
      'Elle sourit.',
      'Puis elle partit.',
    ])
    expect(paragraphPerLine(text)).toBe(
      'Il entra dans la pièce.\n- Bonjour, dit-il.\n- Salut.\n\nElle sourit.\n\nPuis elle partit.',
    )
  })

  it('reads Markdown that has blank lines, or code, as it is written', () => {
    const wrapped = 'A paragraph that\nruns over two lines.\n\n- one\n- two'
    expect(paragraphPerLine(wrapped)).toBe(wrapped)
    expect(lines(wrapped)[0]).toBe('A paragraph that runs over two lines.')
    const code = '**Run this:**\n```\nline one\nline two\n```'
    expect(paragraphPerLine(code)).toBe(code)
    expect(paragraphPerLine('one line')).toBe('one line')
  })
})

describe('fixing typography', () => {
  it('fixes quotes, apostrophes, elisions and dashes in English', () => {
    expect(fixTypographyText(`"It's 'tis the '90s," she said -- rock 'n' roll...`, 'en')).toBe(
      '“It’s ’tis the ’90s,” she said – rock ’n’ roll…',
    )
  })

  it('fixes guillemets and the spaces before ; : ! ? in French', () => {
    expect(fixTypographyText('Il dit "oui" : vraiment ? Voir https://x.fr', 'fr')).toBe(
      `Il dit «${NBSP}oui${NBSP}»${NBSP}: vraiment${NNBSP}? Voir https://x.fr`,
    )
  })

  it('keeps ; ! ? against the word in Quebec French, and a narrow space the text had', () => {
    expect(
      fixTypographyText(`Il dit "oui" : vraiment ? Non${NBSP}! Bon${NNBSP}; https://x.fr?a`, 'fr', {
        spelling: 'fr-CA',
      }),
    ).toBe(`Il dit «${NBSP}oui${NBSP}»${NBSP}: vraiment? Non! Bon${NNBSP}; https://x.fr?a`)
  })

  it('fixes the whole text in one undo step, leaving code alone', () => {
    const e = make('She said "go" and `"code"` stayed.\n')
    expect(fixTypographyRange(e.view, 'en')).toBeGreaterThan(0)
    expect(editorMarkdown(e)).toBe('She said “go” and `"code"` stayed.\n')
    e.commands.undo()
    expect(editorMarkdown(e)).toBe('She said "go" and `"code"` stayed.\n')
    e.destroy()
  })

  it('leaves correct French as it is, however often it runs, across italics', () => {
    const src = `Il lut *«${NBSP}Défense d’entrer${NBSP}»* sur la porte.\n`
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: src,
      lang: 'fr',
    })
    expect(fixTypographyRange(e.view, 'fr')).toBe(0)
    expect(fixTypographyRange(e.view, 'fr')).toBe(0)
    expect(editorMarkdown(e)).toBe(src)
    e.destroy()
    expect(fixTypographyMarkdown(src, 'fr')).toEqual({ markdown: src, count: 0 })
  })

  it('pairs quotes that open and close around italics', () => {
    const src = '"*Germinal*" est un roman de Zola, "le plus grand" selon lui.\n'
    const want = `«${NBSP}*Germinal*${NBSP}» est un roman de Zola, «${NBSP}le plus grand${NBSP}» selon lui.\n`
    expect(fixTypographyMarkdown(src, 'fr').markdown).toBe(want)
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: src,
      lang: 'fr',
      typography: false,
    })
    fixTypographyRange(e.view, 'fr')
    expect(editorMarkdown(e)).toBe(want)
    // Fixed once, it is right: a second run changes nothing.
    expect(fixTypographyRange(e.view, 'fr')).toBe(0)
    e.destroy()
  })

  it('fixes only the selection, with the text around it as context', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'She said "go". He said "stay".\n',
      lang: 'en',
      typography: false,
    })
    const from = e.state.doc.textContent.indexOf('He') + 1
    fixTypographyRange(e.view, 'en', { from, to: e.state.doc.content.size })
    expect(editorMarkdown(e)).toBe('She said "go". He said “stay”.\n')
    e.destroy()
  })

  it('fixes a scene file at once', () => {
    const r = fixTypographyMarkdown('He said "*no*" -- twice.\n', 'en')
    expect(r.markdown).toBe('He said “*no*” – twice.\n')
    expect(r.count).toBeGreaterThan(0)
  })
})
