// @vitest-environment happy-dom
// Moving the caret in a script. A line can read differently while the caret is on it (a name in
// capitals above the line being written is a cue), so the layout follows the caret; an arrow key
// must still not lay out every line of every scene again.
import { EditorState, TextSelection } from '@tiptap/pm/state'
import { describe, expect, it } from 'vitest'
import { createSceneEditor } from '../src/editor'
import { scriptKey } from '../src/script'

const SCRIPT = `INT. STUDIO - NIGHT

Rain on the glass.

MARA

ALINE
Good evening.

THOMAS ^
Is it.
`

/** Dual dialogue only while the caret is on the blank line under the second name. */
const DUET = `EVE
Hi.

BOB ^

The end.
`

const scenes = () => [
  { id: 'a', title: 'Arrival', markdown: 'The train was *late*.\n\nNobody came.\n' },
  { id: 'b', title: 'Broadcast', markdown: SCRIPT, format: 'screenplay' },
  {
    id: 'c',
    title: 'Notes',
    markdown: 'Prose first.\n\n> [!script]\n> MARA\n>\n> Hello.\n\nProse after.\n',
  },
  {
    id: 'd',
    title: 'Stage',
    markdown: 'ACT ONE\n\nMARA\n\nAn empty room.\n',
    format: 'stage-play',
  },
  { id: 'e', title: 'Duet', markdown: DUET, format: 'screenplay' },
]

const book = () =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown: '',
    scenes: scenes(),
    lang: 'en',
  })
const alone = (markdown = SCRIPT) =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown,
    format: 'screenplay',
    lang: 'en',
  })
type Ed = ReturnType<typeof book>

type Drawn = [number, number, Record<string, string>][]
const drawn = (state: EditorState): { decos: Drawn; dual: boolean } => {
  const s = scriptKey.getState(state)!
  return {
    decos: s.decos
      .find()
      .map((d): Drawn[number] => [
        d.from,
        d.to,
        (d as unknown as { type: { attrs: Record<string, string> } }).type.attrs,
      ])
      .sort((a, b) => a[0] - b[0] || b[1] - a[1]),
    dual: s.dual,
  }
}
/** The layout is what an editor just opened on this text, with the caret here, would draw. */
function exact(e: Ed) {
  const opened = EditorState.create({
    doc: e.state.doc,
    selection: e.state.selection,
    plugins: e.state.plugins,
  })
  expect(drawn(e.state)).toEqual(drawn(opened))
}
/** Each text line's start, in reading order. */
function lines(e: Ed) {
  const out: { at: number; text: string }[] = []
  e.state.doc.descendants((n, p) => {
    if (n.isTextblock) out.push({ at: p + 1, text: n.textContent })
  })
  return out
}
const caret = (e: Ed, pos: number) =>
  e.view.dispatch(e.state.tr.setSelection(TextSelection.create(e.state.doc, pos)))
const roleOf = (e: Ed, at: number) =>
  drawn(e.state).decos.find((d) => d[0] === at - 1 && d[2]['data-sc'])?.[2]['data-sc']

describe('the caret in a script', () => {
  it('reads a name in capitals as a cue while the caret is on the line after it', () => {
    const e = book()
    const all = lines(e)
    const mara = all.find((l) => l.text === 'MARA')!
    const after = all[all.indexOf(mara) + 1]!
    caret(e, 2)
    expect(roleOf(e, mara.at)).toBe('action')
    exact(e)
    caret(e, after.at)
    expect(roleOf(e, mara.at)).toBe('character')
    exact(e)
    // Up to the name itself, then out of the scene.
    caret(e, mara.at + 2)
    expect(roleOf(e, mara.at)).toBe('action')
    exact(e)
    caret(e, after.at)
    caret(e, 2)
    expect(roleOf(e, mara.at)).toBe('action')
    exact(e)
    e.destroy()
  })

  it('lays out as an editor just opened would, wherever the caret goes', () => {
    const e = book()
    const all = lines(e)
    for (const l of all) {
      caret(e, l.at)
      exact(e)
      caret(e, l.at + l.text.length)
      exact(e)
    }
    for (const l of [...all].reverse()) {
      caret(e, l.at)
      exact(e)
    }
    // From one script to another, to prose, to a passage, and back.
    let seed = 5
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed % n
    }
    for (let i = 0; i < 200; i++) {
      const l = lines(e)[rnd(lines(e).length)]!
      const pos = l.at + rnd(l.text.length + 1)
      if (rnd(4) === 0) e.view.dispatch(e.state.tr.insertText(['x', 'MARA', ' '][rnd(3)]!, pos))
      else if (rnd(9) === 0)
        e.view.dispatch(
          e.state.tr.setSelection(TextSelection.create(e.state.doc, pos, lines(e)[0]!.at)),
        )
      else caret(e, pos)
      exact(e)
    }
    e.destroy()
  })

  it('does the same in one script scene alone, with its dual dialogue', () => {
    const e = alone()
    const all = lines(e)
    const mara = all.find((l) => l.text === 'MARA')!
    for (const l of all) {
      caret(e, l.at + l.text.length)
      exact(e)
    }
    expect(drawn(e.state).dual).toBe(true)
    caret(e, all[all.indexOf(mara) + 1]!.at)
    expect(roleOf(e, mara.at)).toBe('character')
    caret(e, 1)
    expect(roleOf(e, mara.at)).toBe('action')
    exact(e)
    e.destroy()
  })

  it('draws nothing again for a move that changes no line', () => {
    const e = book()
    const all = lines(e)
    const rain = all.find((l) => l.text.startsWith('Rain'))!
    const evening = all.find((l) => l.text.startsWith('Good'))!
    caret(e, rain.at)
    const before = scriptKey.getState(e.state)!.decos
    // Along the line, to another line of the scene, and to a prose scene.
    caret(e, rain.at + 3)
    expect(scriptKey.getState(e.state)!.decos).toBe(before)
    caret(e, evening.at + 2)
    expect(scriptKey.getState(e.state)!.decos).toBe(before)
    caret(e, 3)
    expect(scriptKey.getState(e.state)!.decos).toBe(before)
    exact(e)
    e.destroy()
  })

  it('follows dual dialogue that comes and goes with the caret', () => {
    for (const e of [alone(DUET), book()]) {
      const all = lines(e)
      const bob = all.find((l) => l.text === 'BOB ^')!
      const under = all[all.indexOf(bob) + 1]!
      const end = all.find((l) => l.text === 'The end.')!
      caret(e, end.at)
      expect(roleOf(e, bob.at)).toBe('action')
      const before = drawn(e.state).dual
      caret(e, under.at)
      expect(roleOf(e, bob.at)).toBe('character')
      expect(drawn(e.state).dual).toBe(true)
      exact(e)
      caret(e, end.at + 2)
      expect(drawn(e.state).dual).toBe(before)
      exact(e)
      e.destroy()
    }
  })
})
