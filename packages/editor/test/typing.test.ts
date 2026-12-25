// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createSceneEditor, editorMarkdown } from '../src/editor'
import { TypingEffect, typingKey, type TypingEffectName } from '../src/typing'

function setup(effect: TypingEffectName) {
  let current = effect
  const e = createSceneEditor({
    element: document.createElement('div'),
    markdown: 'The heron waited.',
    lang: 'en',
    extensions: [TypingEffect.configure({ effect: () => current })],
  })
  e.commands.focus('end')
  return { e, set: (v: TypingEffectName) => (current = v) }
}

describe('typing effect', () => {
  it('marks letters as they are typed, without touching the text', () => {
    const { e } = setup('ink')
    const at = e.state.selection.from
    e.view.dispatch(e.state.tr.insertText(' S', at))
    e.view.dispatch(e.state.tr.insertText('o', at + 2))
    const typed = typingKey.getState(e.state)!.typed
    expect(typed.map((x) => e.state.doc.textBetween(x.from, x.to))).toEqual([' S', 'o'])
    expect(e.view.dom.querySelectorAll('.typed-ink').length).toBeGreaterThan(0)
    expect(editorMarkdown(e)).toBe('The heron waited. So\n')
    e.destroy()
  })

  it('leaves pastes, long insertions and no effect alone', () => {
    const { e, set } = setup('rise')
    const at = e.state.selection.from
    e.view.dispatch(e.state.tr.insertText(' A long pasted sentence', at))
    e.view.dispatch(e.state.tr.insertText('x', 1).setMeta('paste', true))
    expect(typingKey.getState(e.state)!.typed).toEqual([])
    set('none')
    e.view.dispatch(e.state.tr.insertText('y', 1))
    expect(typingKey.getState(e.state)!.typed).toEqual([])
    expect(e.view.dom.querySelector('.typed-rise')).toBeNull()
    e.destroy()
  })

  it('holds still while a dead key composes, and leaves the letter composed as it is', () => {
    const { e } = setup('ink')
    const view = e.view as unknown as { input: { composing: boolean } }
    const at = e.state.selection.from
    e.view.dispatch(e.state.tr.insertText(' p', at))
    const before = [...e.view.dom.querySelectorAll('.typed-ink')]
    expect(before.length).toBeGreaterThan(0)
    // compositionstart, then the browser's "^" while the dead key waits for its letter.
    view.input.composing = true
    e.view.dispatch(e.state.tr.insertText('^', at + 2).setMeta('composition', 1))
    // The spans drawn before are the same elements: nothing around the composition was redrawn.
    const during = [...e.view.dom.querySelectorAll('.typed-ink')]
    expect(during).toEqual(before)
    expect(during.map((s) => s.textContent).join('')).not.toContain('^')
    e.view.dispatch(e.state.tr.insertText('ê', at + 2, at + 3).setMeta('composition', 1))
    expect([...e.view.dom.querySelectorAll('.typed-ink')]).toEqual(before)
    // compositionend, then the next key. The composed letter has been on the page, in full,
    // since it was typed: it is not given the effect now, which would start it over from faint.
    view.input.composing = false
    e.view.dispatch(e.state.tr.insertText('t', at + 3))
    const typed = typingKey.getState(e.state)!.typed
    expect(typed.map((x) => e.state.doc.textBetween(x.from, x.to))).toEqual([' p', 't'])
    const after = [...e.view.dom.querySelectorAll('.typed-ink')].map((s) => s.textContent)
    expect(after.join('')).not.toContain('ê')
    expect(editorMarkdown(e)).toBe('The heron waited. pêt\n')
    e.destroy()
  })

  it('leaves a composition’s last change alone when the view reads it after the end', () => {
    const { e } = setup('ink')
    const at = e.state.selection.from
    // ProseMirror reads the DOM a moment after `compositionend`, and marks what it finds.
    e.view.dispatch(e.state.tr.insertText('ê', at).setMeta('composition', 3))
    expect(typingKey.getState(e.state)!.typed).toEqual([])
    expect(e.view.dom.querySelector('.typed-ink')).toBeNull()
    e.destroy()
  })
})
