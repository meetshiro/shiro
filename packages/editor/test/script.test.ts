// @vitest-environment happy-dom
import { TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { checkLoad, createSceneEditor, editorMarkdown, replaceMarkdown } from '../src/editor'
import { insertProse } from '../src/ghost'
import { sectionMarkdown } from '../src/scenes'
import { docToScript, scriptToDoc } from '../src/script'

const SCENE = `EXT. RIVER LANDING - DAWN

Fog. A flat ferry noses into the *reeds*.

ALINE
(not looking up)
Crossing's four sous.

THOMAS ^
It was two yesterday.

> FADE OUT.

# ACT TWO

[[Thomas is the engineer.]]
`

function one(markdown = SCENE) {
  return createSceneEditor({
    element: document.createElement('div'),
    markdown,
    format: 'screenplay',
    lang: 'en',
  })
}

const roles = (root: HTMLElement) =>
  [...root.querySelectorAll<HTMLElement>('[data-sc]')].map((p) => p.dataset.sc)

/** Types text where the caret is, as the browser would hand it to the editor. */
function type(e: ReturnType<typeof one>, text: string) {
  const { from, to } = e.state.selection
  const handled = e.view.someProp('handleTextInput', (f) =>
    f(e.view, from, to, text, () => e.state.tr.insertText(text, from, to)),
  )
  if (!handled) e.view.dispatch(e.state.tr.insertText(text, from, to))
}

describe('script text', () => {
  it('keeps a Fountain body exactly, line for line', () => {
    expect(docToScript(scriptToDoc(SCENE))).toBe(SCENE)
    const e = one()
    expect(editorMarkdown(e)).toBe(SCENE)
    expect(checkLoad(SCENE, e).ok).toBe(true)
    e.destroy()
  })

  it('lays out each line by its role', () => {
    const e = one()
    expect(roles(e.view.dom)).toEqual([
      'heading',
      'blank',
      'action',
      'blank',
      'character',
      'parenthetical',
      'dialogue',
      'blank',
      'character',
      'dialogue',
      'blank',
      'transition',
      'blank',
      'section',
      'blank',
      'note',
      'blank',
    ])
    expect(e.view.dom.classList.contains('script-dual')).toBe(true)
    const thomas = e.view.dom.querySelectorAll<HTMLElement>('.sc-character')[1]!
    expect(thomas.classList.contains('sc-right')).toBe(true)
    // The right speech starts on the row of the left one.
    const aline = e.view.dom.querySelectorAll<HTMLElement>('.sc-character')[0]!
    expect(thomas.style.gridRow).toBe(aline.style.gridRow)
    e.destroy()
  })

  it('types Fountain as written: no Markdown shortcuts, no smart quotes', () => {
    const e = one('Fog.\n\n')
    e.commands.setTextSelection(e.state.doc.content.size - 1)
    type(e, '# ')
    type(e, "ACT ONE's")
    expect(editorMarkdown(e)).toBe("Fog.\n\n# ACT ONE's")
    expect(e.state.doc.lastChild?.type.name).toBe('paragraph')
    e.destroy()
  })

  it('reads a name being typed as a cue', () => {
    const e = one('Fog.\n\n')
    e.commands.setTextSelection(e.state.doc.content.size - 1)
    type(e, 'ALINE')
    expect(roles(e.view.dom).at(-1)).toBe('character')
    e.destroy()
  })

  it('takes Shiro’s Fountain line by line', () => {
    const e = one('Fog.')
    const end = e.state.doc.content.size - 1
    e.view.dispatch(insertProse(e.state, end, '\n\nALINE\nFour sous.'))
    expect(editorMarkdown(e)).toBe('Fog.\n\nALINE\nFour sous.')
    e.destroy()
  })

  it('puts a changed file back line by line', () => {
    const e = one('Fog.\n\nALINE\nFour sous.')
    replaceMarkdown(e, 'Fog.\n\nALINE\nFive sous.')
    expect(editorMarkdown(e)).toBe('Fog.\n\nALINE\nFive sous.')
    e.destroy()
  })
})

describe('a script scene among prose scenes', () => {
  it('holds each scene in its own format and writes each back', () => {
    const scenes = [
      { id: 'a', title: 'Arrival', markdown: 'The train was *late*.\n' },
      {
        id: 'b',
        title: 'Broadcast',
        markdown: 'INT. STUDIO - NIGHT\n\nANNOUNCER\nGood evening.',
        format: 'screenplay',
      },
    ]
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '',
      scenes,
      lang: 'en',
      sections: { formatLabel: (f) => (f === 'screenplay' ? 'Screenplay' : '') },
    })
    const md: Record<string, string> = {}
    e.state.doc.forEach((n) => (md[n.attrs.id] = sectionMarkdown(n)))
    expect(md).toEqual({ a: scenes[0]!.markdown, b: scenes[1]!.markdown })
    const sections = e.view.dom.querySelectorAll('.scene-section')
    expect(sections[0]!.classList.contains('script-scene')).toBe(false)
    expect(sections[1]!.classList.contains('script-scene')).toBe(true)
    expect(sections[1]!.querySelector('.scene-format')?.textContent).toBe('Screenplay')
    expect(roles(sections[1] as HTMLElement)).toEqual(['heading', 'blank', 'character', 'dialogue'])
    // Typing "# " in the prose scene still makes a heading; in the script it stays text.
    const inScript = e.state.doc.content.size - 2
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, inScript)))
    type(e as never, '"')
    expect(sectionMarkdown(e.state.doc.child(1))).toBe(
      'INT. STUDIO - NIGHT\n\nANNOUNCER\nGood evening."',
    )
    e.destroy()
  })
})

describe('a script scene edited live', () => {
  it('sends lines as typed and puts the other writer’s lines back line by line', async () => {
    const { Y } = await import('@shiro/core')
    const { LiveBinding } = await import('../src/live')
    const file = '---\nid: s1\nformat: screenplay\n---\n\nFog.\n\nALINE\nFour sous.\n'
    const docs = [new Y.Doc(), new Y.Doc()] as const
    docs.forEach((d, i) =>
      d.on('update', (u: Uint8Array, origin: unknown) => {
        if (origin !== 'relay') Y.applyUpdate(docs[1 - i]!, u, 'relay')
      }),
    )
    docs[0].getMap<InstanceType<typeof Y.Text>>('files').set('a.md', new Y.Text(file))
    const eds = docs.map((doc) => {
      const text = doc.getMap<InstanceType<typeof Y.Text>>('files').get('a.md')!
      const e = one(text.toString().replace(/^---\n[\s\S]*?\n---\n\n?/, ''))
      new LiveBinding(e, { text, doc, can: () => 'edit' })
      return { e, text }
    })
    const a = eds[0]!.e
    // A new line of dialogue typed at the end of A's speech.
    const end = a.state.doc.content.size - 3
    a.view.dispatch(a.state.tr.insertText(' Five.', end))
    expect(eds[1]!.text.toString()).toBe(file.replace('Four sous.', 'Four sous. Five.'))
    expect(editorMarkdown(eds[1]!.e)).toBe('Fog.\n\nALINE\nFour sous. Five.\n')
    expect(roles(eds[1]!.e.view.dom)).toEqual(['action', 'blank', 'character', 'dialogue', 'blank'])
    for (const x of eds) x.e.destroy()
  })
})

describe('cue names', () => {
  it('finishes a name typed in capitals, from the script or the book', async () => {
    const { cueCompletion } = await import('../src/script')
    expect(cueCompletion('MA', ['MARA'], [])).toBe('RA')
    expect(cueCompletion('RO', [], ['ROUSSE', 'ROSE'])).toBe('USSE')
    expect(cueCompletion('ma', ['MARA'], [])).toBeNull()
    expect(cueCompletion('MARA', ['MARA'], [])).toBeNull()
  })

  it('offers the rest in grey and Tab takes it', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Fog.\n\nMARA\nHi.\n\n',
      format: 'screenplay',
      lang: 'en',
      scriptNames: () => ['ROUSSE'],
    })
    e.commands.setTextSelection(e.state.doc.content.size - 1)
    type(e, 'R')
    expect(e.view.dom.querySelector('.sc-complete')?.textContent).toBe('OUSSE')
    const tab = new KeyboardEvent('keydown', { key: 'Tab' })
    e.view.someProp('handleKeyDown', (f) => f(e.view, tab))
    expect(editorMarkdown(e)).toBe('Fog.\n\nMARA\nHi.\n\nROUSSE')
    type(e, '')
    e.destroy()
  })
})

describe('a stage play', () => {
  it('reads acts and scenes as headings and marks the page for the stage', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'ACT ONE\n\nA landing. Fog.\n\nALINE\nFour sous.',
      format: 'stage-play',
      lang: 'en',
    })
    expect(roles(e.view.dom)).toEqual([
      'heading',
      'blank',
      'action',
      'blank',
      'character',
      'dialogue',
    ])
    expect(e.view.dom.classList.contains('script-stage')).toBe(true)
    e.destroy()
  })
})

describe('a script passage in prose', () => {
  const PROSE = `The radio crackled.

> [!script]
> # ACT ONE
>
> ANNOUNCER
> Good *evening*.

She turned it off.
`
  it('keeps the passage as written and lays out its lines', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: PROSE,
      lang: 'en',
    })
    expect(editorMarkdown(e)).toBe(PROSE)
    expect(checkLoad(PROSE, e).ok).toBe(true)
    expect(roles(e.view.dom)).toEqual(['section', 'blank', 'character', 'dialogue'])
    expect(e.view.dom.querySelector('.callout')?.classList.contains('script-scene')).toBe(true)
    // "# " typed in the passage stays text.
    const inside = e.view.dom.querySelector('.sc-dialogue')!
    const pos = e.view.posAtDOM(inside, 0)
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)))
    type(e, '"')
    expect(editorMarkdown(e)).toContain('> "Good *evening*.')
    e.destroy()
  })
  it('Enter makes a new line, a blank one too; two blank lines at the end leave it', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: 'Fog.\n\n> [!script]\n> ANNOUNCER\n',
      lang: 'en',
    })
    const enter = () =>
      e.view.someProp('handleKeyDown', (f) =>
        f(e.view, new KeyboardEvent('keydown', { key: 'Enter' })),
      )
    const end = e.view.posAtDOM(e.view.dom.querySelector('.callout .sc')!, 0) + 'ANNOUNCER'.length
    e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, end)))
    enter()
    type(e, 'Good evening.')
    enter()
    enter()
    type(e, 'MARA')
    expect(editorMarkdown(e)).toBe('Fog.\n\n> [!script]\n> ANNOUNCER\n> Good evening.\n>\n> MARA\n')
    enter()
    enter()
    enter()
    type(e, 'She left.')
    expect(editorMarkdown(e)).toBe(
      'Fog.\n\n> [!script]\n> ANNOUNCER\n> Good evening.\n>\n> MARA\n\nShe left.\n',
    )
    e.destroy()
  })
})

describe('elements by key, as in Final Draft', () => {
  const key = (e: ReturnType<typeof one>, k: string, shiftKey = false) =>
    e.view.someProp('handleKeyDown', (f) =>
      f(e.view, new KeyboardEvent('keydown', { key: k, shiftKey })),
    )

  it('Tab steps a line through action, cue, heading and transition, Fountain kept plain', async () => {
    const { nextElement } = await import('../src/script')
    // A cue in capitals; with nothing to say yet before a blank line, `@` keeps it a cue.
    expect(nextElement(['Fog.', '', 'Mara', 'Hi.'], 2, 1)).toMatchObject({
      role: 'character',
      text: 'MARA',
    })
    expect(nextElement(['Fog.', '', 'Mara', '', 'Rain.'], 2, 1)).toMatchObject({ text: '@MARA' })
    expect(nextElement(['Fog.', '', 'MARA', 'Hi.'], 2, 1)).toMatchObject({
      role: 'heading',
      text: '.MARA',
    })
    expect(nextElement(['', 'INT. HOUSE - DAY'], 1, 1)).toMatchObject({
      role: 'transition',
      text: '> INT. HOUSE - DAY',
    })
    expect(nextElement(['', '> CUT TO:'], 1, 1)).toMatchObject({ role: 'action' })
    // Back with Shift-Tab, and a heading or a cue gets the blank line it needs.
    expect(nextElement(['Fog.', 'The ferry.'], 1, -1)).toMatchObject({
      role: 'transition',
      blankBefore: false,
    })
    expect(nextElement(['Fog.', 'mara'], 1, 1)).toMatchObject({
      role: 'character',
      blankBefore: true,
    })
    // In a speech: dialogue and parenthetical.
    expect(nextElement(['MARA', 'quietly'], 1, 1)).toMatchObject({
      role: 'parenthetical',
      text: '(quietly)',
      caret: 8,
    })
    expect(nextElement(['MARA', '(quietly)'], 1, 1)).toMatchObject({
      role: 'dialogue',
      text: 'quietly',
    })
    expect(nextElement(['MARA', ''], 1, 1)).toMatchObject({ text: '()', caret: 1 })
    // Not an element Tab steps through.
    expect(nextElement(['# ACT ONE'], 0, 1)).toBeNull()
  })

  it('Tab on an empty line starts a cue; Enter goes on to its speech', () => {
    const e = one('EXT. RIVER - DAWN\n\nFog.')
    e.commands.setTextSelection(e.state.doc.content.size - 1)
    key(e, 'Enter')
    key(e, 'Tab')
    type(e, 'aline')
    key(e, 'Enter')
    type(e, 'Four sous.')
    expect(editorMarkdown(e)).toBe('EXT. RIVER - DAWN\n\nFog.\n\nALINE\nFour sous.')
    expect(roles(e.view.dom).slice(-2)).toEqual(['character', 'dialogue'])
    e.destroy()
  })

  it('Enter after a speech starts the next element; a second Enter is taken', () => {
    const e = one('ALINE\nFour sous.')
    e.commands.setTextSelection(e.state.doc.content.size - 1)
    key(e, 'Enter')
    // Writing Fountain's own blank line by hand still gives one.
    key(e, 'Enter')
    type(e, 'THOMAS')
    key(e, 'Enter')
    type(e, '(dry)')
    key(e, 'Enter')
    type(e, 'Two.')
    key(e, 'Enter', true)
    type(e, 'Yesterday.')
    expect(editorMarkdown(e)).toBe('ALINE\nFour sous.\n\nTHOMAS\n(dry)\nTwo.\nYesterday.')
    expect(roles(e.view.dom)).toEqual([
      'character',
      'dialogue',
      'blank',
      'character',
      'parenthetical',
      'dialogue',
      'dialogue',
    ])
    e.destroy()
  })

  it('Tab on a line of dialogue makes it a parenthetical, caret inside', () => {
    const e = one('ALINE\n')
    e.commands.setTextSelection(e.state.doc.content.size - 1)
    key(e, 'Tab')
    type(e, 'beat')
    expect(editorMarkdown(e)).toBe('ALINE\n(beat)')
    expect(roles(e.view.dom)).toEqual(['character', 'parenthetical'])
    // Enter there, before the closing bracket, keeps it and goes on to the dialogue.
    key(e, 'Enter')
    type(e, 'Four sous.')
    expect(editorMarkdown(e)).toBe('ALINE\n(beat)\nFour sous.')
    e.destroy()
  })
})
