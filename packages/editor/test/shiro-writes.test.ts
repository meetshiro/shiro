// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { createSceneEditor, replaceMarkdown } from '../src/editor'
import {
  liveBlocks,
  settleShiroChanges,
  AGENT_MARK_MS,
  SHIRO_MARK_MS,
  setShiroWriting,
  shiroChanges,
  shiroLanded,
  ShiroWrites,
  splitLanded,
  undoShiroChange,
} from '../src/shiro-writes'

const make = (markdown: string, onStop: () => void = () => {}) =>
  createSceneEditor({
    element: document.createElement('div'),
    markdown,
    lang: 'en',
    extensions: [ShiroWrites.configure({ onStop })],
  })

const OLD = 'nobody on the quay looked up.'
const NEW = 'the men on the quay watched her come.'

describe('Shiro writing from the chat', () => {
  it('strikes the passage it replaces and writes the new words after it, with its caret and name', () => {
    const stop = vi.fn()
    const e = make(`The boats sat low, and ${OLD}\n`, stop)
    setShiroWriting(e.view, { kind: 'replace', old: OLD, text: 'the men on' })
    expect(e.view.dom.querySelector('.sw-old')?.textContent).toBe(OLD)
    const live = e.view.dom.querySelector('.sw-live')!
    expect(live.textContent).toContain('the men on')
    expect(live.querySelector('.sw-name')?.textContent).toBe('Shiro')
    expect(live.querySelectorAll('.sw-dots .sw-dot')).toHaveLength(3)
    setShiroWriting(e.view, { kind: 'replace', old: OLD, text: 'the men on the quay' })
    expect(e.view.dom.querySelector('.sw-live')!.textContent).toContain('the men on the quay')
    // The name stays on as long as Shiro writes.
    expect(e.view.dom.querySelector('.sw-live .sw-name')?.textContent).toBe('Shiro')
    // The text itself is untouched.
    expect(e.state.doc.textContent).toBe(`The boats sat low, and ${OLD}`)
    e.view.dom
      .querySelector('.sw-stop')!
      .dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(stop).toHaveBeenCalled()
    e.destroy()
  })

  it('marks the change once it lands, and puts the old words back on Undo', () => {
    const e = make(`The boats sat low, and ${OLD}\n`)
    setShiroWriting(e.view, { kind: 'replace', old: OLD, text: NEW })
    setShiroWriting(e.view, null)
    shiroLanded(e.view, [{ old: OLD, new: NEW }])
    // Still on its way until the file's text comes back.
    expect(e.view.dom.querySelector('.sw-live')).not.toBeNull()
    expect(shiroChanges(e.state)).toHaveLength(0)
    replaceMarkdown(e, `The boats sat low, and ${NEW}\n`, { history: true })
    expect(e.view.dom.querySelector('.sw-live')).toBeNull()
    const [c] = shiroChanges(e.state)
    expect(e.state.doc.textBetween(c!.range.from, c!.range.to)).toBe(NEW)
    // Highlighted, with no rule in the margin (that is the chat card's).
    expect(e.view.dom.querySelector('.sw-changed')).toBeNull()
    expect(e.view.dom.querySelector('.sw-text.sw-fresh')?.textContent).toBe(NEW)
    expect(e.view.dom.querySelector('.sw-gone')?.textContent).toBe(OLD)
    // Typing elsewhere keeps the mark.
    e.view.dispatch(e.state.tr.insertText('Then ', 1))
    expect(shiroChanges(e.state)).toHaveLength(1)
    expect(undoShiroChange(e.view, c!.id)).toBe(true)
    expect(e.state.doc.textContent).toBe(`Then The boats sat low, and ${OLD}`)
    expect(shiroChanges(e.state)).toHaveLength(0)
    e.destroy()
  })

  it('takes the highlight off once the writer edits the new words, not on a reload', () => {
    const e = make(`The boats sat low, and ${OLD}\n`)
    shiroLanded(e.view, [{ old: OLD, new: NEW }])
    replaceMarkdown(e, `The boats sat low, and ${NEW}\n`, { history: true })
    // The file's text put back as it was: still marked.
    replaceMarkdown(e, `Rain. The boats sat low, and ${NEW}\n`)
    const [c] = shiroChanges(e.state)
    expect(e.state.doc.textBetween(c!.range.from, c!.range.to)).toBe(NEW)
    // Typing inside the words: they are the writer's now.
    e.view.dispatch(e.state.tr.insertText('old ', c!.range.from + 4))
    expect(shiroChanges(e.state)).toHaveLength(0)
    expect(e.view.dom.querySelector('.sw-text')).toBeNull()
    e.destroy()
  })

  it('writes added words beside their anchor, and Undo takes them out', () => {
    const e = make('Mara ran. The ferry was gone.\n')
    setShiroWriting(e.view, { kind: 'insert', anchor: 'Mara ran.', text: 'Gulls cried.' })
    expect(e.view.dom.querySelector('.sw-old')).toBeNull()
    expect(e.view.dom.querySelector('.sw-live')!.textContent).toContain('Gulls cried.')
    shiroLanded(e.view, [{ old: '', new: 'Gulls cried.' }])
    replaceMarkdown(e, 'Mara ran. Gulls cried. The ferry was gone.\n', { history: true })
    const [c] = shiroChanges(e.state)
    expect(undoShiroChange(e.view, c!.id)).toBe(true)
    expect(e.state.doc.textContent).toBe('Mara ran. The ferry was gone.')
    e.destroy()
  })

  it('writes a whole scene as the paragraphs it will be, in one block it adds to in place', () => {
    const e = make('\n')
    const one = 'Mara stood on the quay.'
    setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text: one })
    const page = e.view.dom.querySelector<HTMLElement>('.sw-live.sw-page.sw-quiet')!
    expect(page).not.toBeNull()
    // The scene's empty paragraph gives way to the block: the first words sit where they will.
    expect(e.view.dom.querySelector('p.sw-replaced')).not.toBeNull()
    expect(
      [...page.querySelectorAll('p')].map((p) => p.querySelector('.sw-run')!.textContent),
    ).toEqual([one])
    const caret = page.querySelector('.sw-stop')!
    const firstRun = page.querySelector('.sw-run')!
    // More words, a second paragraph, Markdown marks and a line break inside a paragraph.
    const two = `${one} The ferry was *gone*.\n\nJoss came late,\nas ever.`
    setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text: two })
    // The same block, the same first paragraph and the same caret: nothing was built again.
    expect(e.view.dom.querySelector('.sw-live')).toBe(page)
    expect(page.querySelector('.sw-run')).toBe(firstRun)
    expect(page.querySelector('.sw-stop')).toBe(caret)
    expect(
      [...page.querySelectorAll('p')].map((p) => p.querySelector('.sw-run')!.textContent),
    ).toEqual([`${one} The ferry was gone.`, 'Joss came late, as ever.'])
    // The caret follows the last paragraph.
    expect(page.querySelector('p:last-child .sw-stop')).toBe(caret)
    expect(page.querySelectorAll('.sw-stop')).toHaveLength(1)
    // Its words revised under it (typography): drawn again in the same block.
    const three = two.replace('Mara stood', 'Mara waited')
    setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text: three })
    expect(e.view.dom.querySelector('.sw-live')).toBe(page)
    expect(page.querySelector('p')!.textContent).toContain('Mara waited on the quay.')
    // Landed: the block goes in the same update the text arrives in, and nothing is marked.
    setShiroWriting(e.view, null)
    replaceMarkdown(e, `${three}\n`, { history: true })
    expect(e.view.dom.querySelector('.sw-live')).toBeNull()
    expect(e.view.dom.querySelector('.sw-replaced')).toBeNull()
    expect(shiroChanges(e.state)).toHaveLength(0)
    e.destroy()
  })

  it('writes a scene’s next part under what it holds, and gives way the moment it lands', () => {
    const e = make('Mara stood on the quay.\n')
    const more = 'The ferry was gone.'
    setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text: more })
    const page = e.view.dom.querySelector<HTMLElement>('.sw-live.sw-page')!
    expect(page).not.toBeNull()
    // After the paragraph the scene holds, which stays as it is.
    expect(page.previousElementSibling?.textContent).toBe('Mara stood on the quay.')
    expect(e.view.dom.querySelector('.sw-replaced')).toBeNull()
    // It lands while Shiro still holds the scene (its notes come next): the text takes its place
    // in the same update, never both at once.
    replaceMarkdown(e, `Mara stood on the quay.\n\n${more}\n`, { history: true })
    expect(e.view.dom.querySelector('.sw-live')).toBeNull()
    expect(e.view.dom.textContent).toBe(`Mara stood on the quay.${more}`)
    e.destroy()
  })

  const FRAME =
    '## What to do\n\n%%? What does the reader do first?%%\n\n## How to tell it worked\n\n%%? What do they notice?%%\n\n## If it is too hard\n\n%%? What helps?%%\n'
  const FILLED =
    '## What to do\n\nFind a place.\n\n## How to tell it worked\n\nYou notice less.\n\n## If it is too hard\n\nTry two minutes.'

  it('gives a template’s headings way to the section on its way, and draws its headings as headings', () => {
    const e = make(FRAME)
    const live = (text: string) =>
      setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, unwritten: true, text })
    // A heading split across two ticks, then its paragraph.
    live('## Wh')
    live('## What to do\n\nFind a place.\n\n## How to tell it worked\n\nYou notice')
    const page = e.view.dom.querySelector<HTMLElement>('.sw-live.sw-page')!
    expect(page).not.toBeNull()
    // Every block of the template gives way: its headings are the block's own now, once each.
    const shown = [...e.view.dom.querySelectorAll('h2')].filter(
      (h) => !h.classList.contains('sw-replaced'),
    )
    expect(shown.map((h) => h.textContent)).toEqual(['What to do', 'How to tell it worked'])
    expect(shown.every((h) => page.contains(h))).toBe(true)
    expect([...page.querySelectorAll('.sw-run')].some((r) => r.textContent?.includes('#'))).toBe(
      false,
    )
    expect([...page.children].map((c) => c.tagName)).toEqual(['H2', 'P', 'H2', 'P'])
    // Landed: the headings are the template's, once each.
    setShiroWriting(e.view, null)
    replaceMarkdown(e, `${FILLED}\n`, { history: true })
    expect(e.view.dom.querySelector('.sw-live')).toBeNull()
    expect([...e.view.dom.querySelectorAll('h2')].map((h) => h.textContent)).toEqual([
      'What to do',
      'How to tell it worked',
      'If it is too hard',
    ])
    e.destroy()
  })

  it('keeps the same block and caret as a heading grows out of its marks', () => {
    const e = make('\n')
    const live = (text: string) =>
      setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text })
    live('Find a place.\n\n#')
    const page = e.view.dom.querySelector<HTMLElement>('.sw-live.sw-page')!
    const caret = page.querySelector('.sw-stop')!
    // A `#` alone may yet be a heading: nothing of it shows.
    expect(page.textContent).not.toContain('#')
    live('Find a place.\n\n## ')
    live('Find a place.\n\n## W')
    live('Find a place.\n\n## What')
    expect(e.view.dom.querySelector('.sw-live')).toBe(page)
    expect(page.querySelector('.sw-stop')).toBe(caret)
    expect([...page.children].map((c) => c.tagName)).toEqual(['P', 'H2'])
    expect(page.querySelector('h2 .sw-run')!.textContent).toBe('What')
    expect(page.querySelector('h2 .sw-stop')).toBe(caret)
    e.destroy()
  })

  it('hides nothing of a section with words of its own, whatever it is told', () => {
    const e = make('## What to do\n\nFind a place.\n')
    setShiroWriting(e.view, {
      kind: 'insert',
      full: true,
      quiet: true,
      unwritten: true,
      text: 'More.',
    })
    expect(e.view.dom.querySelector('.sw-replaced')).toBeNull()
    e.destroy()
  })

  it('reads a heading as its own block wherever it stands', () => {
    expect(liveBlocks('Sit.\n## What to do\nFind a place.')).toEqual([
      { tag: 'p', text: 'Sit.' },
      { tag: 'h2', text: 'What to do' },
      { tag: 'p', text: 'Find a place.' },
    ])
    expect(liveBlocks('### Then ###\n\n')).toEqual([{ tag: 'h3', text: 'Then' }])
    expect(liveBlocks('#')).toEqual([{ tag: 'p', text: '' }])
    expect(liveBlocks('Sit.\n##')).toEqual([{ tag: 'p', text: 'Sit.' }])
  })

  it('draws italics and bold as the words stream, as they will read once landed', () => {
    const e = make('\n')
    const live = (text: string) =>
      setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text })
    live('She thought: *not')
    const page = e.view.dom.querySelector<HTMLElement>('.sw-live.sw-page')!
    const run = page.querySelector('.sw-run')!
    // Open, it runs to the end, as it will once it closes.
    expect(run.querySelector('em')?.textContent).toBe('not')
    live('She thought: *not again*. And **then** she_was gone.')
    expect(page.querySelector('.sw-run')).toBe(run)
    expect(run.querySelector('em')?.textContent).toBe('not again')
    expect(run.querySelector('strong')?.textContent).toBe('then')
    expect(run.textContent).toBe('She thought: not again. And then she_was gone.')
    e.destroy()
  })

  it('draws a scene break as the editor’s own break, the caret staying with the words', () => {
    const e = make('\n')
    const live = (text: string) =>
      setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text })
    live('She left.\n\n***')
    const page = e.view.dom.querySelector<HTMLElement>('.sw-live.sw-page')!
    expect([...page.children].map((c) => c.tagName)).toEqual(['P', 'HR'])
    expect(page.querySelector('p .sw-stop')).not.toBeNull()
    live('She left.\n\n***\n\nMorning.')
    expect([...page.children].map((c) => c.tagName)).toEqual(['P', 'HR', 'P'])
    expect(page.querySelector('p:last-child .sw-stop')).not.toBeNull()
    expect(liveBlocks('A.\n\n* * *\n\nB.').map((b) => b.tag)).toEqual(['p', 'hr', 'p'])
    e.destroy()
  })

  it('draws a long scene word by word as it draws it whole', () => {
    const text =
      '## One\n\nShe *sat*.\n\nThen **stood**, and _left_.\n#\n\n***\n\nA line\nbroken.\n\n## Two\n\nEnd.'
    const whole = make('\n')
    setShiroWriting(whole.view, { kind: 'insert', full: true, quiet: true, text })
    const want = whole.view.dom.querySelector('.sw-live')!.innerHTML
    const e = make('\n')
    for (let i = 1; i <= text.length; i++)
      setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text: text.slice(0, i) })
    const got = e.view.dom.querySelector('.sw-live')!
    // The words as they stand, the fade of each tick aside.
    for (const s of [...got.querySelectorAll('.sw-new')]) s.replaceWith(s.textContent ?? '')
    got.normalize()
    const strip = (h: string) => h.replace(/<span>|<\/span>/g, '')
    expect(strip(got.innerHTML)).toBe(strip(want))
    whole.destroy()
    e.destroy()
  })

  it('pauses the first draft from its caret, and says Pause', () => {
    const stop = vi.fn()
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '\n',
      lang: 'en',
      extensions: [
        ShiroWrites.configure({
          onStop: stop,
          stopLabel: (w) => (w?.quiet ? 'Pause (Esc)' : 'Stop (Esc)'),
        }),
      ],
    })
    setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text: 'Rain.' })
    const caret = e.view.dom.querySelector<HTMLElement>('.sw-stop')!
    expect(caret.classList.contains('sw-pause')).toBe(true)
    expect(caret.getAttribute('aria-label')).toBe('Pause (Esc)')
    caret.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }))
    expect(stop).toHaveBeenCalledWith(expect.objectContaining({ quiet: true }))
    e.destroy()
  })

  it('shows Shiro’s caret in an empty scene before its first word', () => {
    const e = make('\n')
    setShiroWriting(e.view, { kind: 'insert', full: true, text: '' })
    const page = e.view.dom.querySelector('.sw-live.sw-page')!
    expect(page.querySelectorAll('p')).toHaveLength(1)
    expect(page.querySelector('.sw-run')!.textContent).toBe('')
    expect(page.querySelector('.sw-name')?.textContent).toBe('Shiro')
    e.destroy()
  })

  it('says what Shiro does under its caret until the first word, then shows only the words', () => {
    const e = make('\n')
    const waiting = (lines: string[]) =>
      setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text: '', waiting: lines })
    waiting(['Reading the story so far'])
    const page = e.view.dom.querySelector('.sw-live.sw-page')!
    const note = () => page.querySelector('.sw-waiting')
    expect(note()?.textContent).toBe('Reading the story so far')
    // The brief, once written: its lines in place of what Shiro did.
    waiting(['She comes in from the rain.', 'He does not look up.'])
    expect(Array.from(note()!.querySelectorAll('p'), (p) => p.textContent)).toEqual([
      'She comes in from the rain.',
      'He does not look up.',
    ])
    // The same block all along: the first word takes the lines' place.
    setShiroWriting(e.view, { kind: 'insert', full: true, quiet: true, text: 'Rain.' })
    expect(e.view.dom.querySelector('.sw-live.sw-page')).toBe(page)
    expect(note()).toBeNull()
    expect(page.textContent).toContain('Rain.')
    e.destroy()
  })

  it('keeps an outside agent’s words washed in its colour a few seconds, hoverable after', () => {
    vi.useFakeTimers()
    try {
      const e = createSceneEditor({
        element: document.createElement('div'),
        markdown: `The boats sat low, and ${OLD}\n`,
        lang: 'en',
        extensions: [ShiroWrites.configure({ onStop: () => {}, toneOf: () => 'claude' })],
      })
      setShiroWriting(e.view, { kind: 'replace', old: OLD, text: NEW, by: 'Claude' })
      const live = e.view.dom.querySelector<HTMLElement>('.sw-live')!
      expect(live.dataset.agent).toBe('claude')
      expect(live.querySelector('.sw-name')?.textContent).toBe('Claude')
      setShiroWriting(e.view, null)
      shiroLanded(e.view, [{ old: OLD, new: NEW, by: 'Claude' }])
      replaceMarkdown(e, `The boats sat low, and ${NEW}\n`, { history: true })
      const [c] = shiroChanges(e.state)
      expect(c?.by).toBe('Claude')
      expect(e.view.dom.querySelector('.sw-text.sw-by')?.getAttribute('data-agent')).toBe('claude')
      // Washed at first, with nothing asked of the app or the writer.
      vi.advanceTimersByTime(AGENT_MARK_MS - 500)
      expect(e.view.dom.querySelector('.sw-text.sw-by')).not.toBeNull()
      expect(e.view.dom.querySelector('.sw-text.sw-read')).toBeNull()
      // Then the wash goes on its own: no key pressed, nothing scrolled into view.
      vi.advanceTimersByTime(1000)
      expect(e.view.dom.querySelector('.sw-text.sw-read')).not.toBeNull()
      expect(shiroChanges(e.state)[0]!.seenAt).toBeDefined()
      // The words stay hoverable, long past the chat's ten seconds, while the writer types
      // elsewhere; typing in them makes them the writer's.
      vi.advanceTimersByTime(SHIRO_MARK_MS * 3)
      expect(shiroChanges(e.state)).toHaveLength(1)
      settleShiroChanges(e.view)
      expect(shiroChanges(e.state)).toHaveLength(1)
      e.view.dispatch(e.state.tr.insertText('Rain. ', 1))
      expect(shiroChanges(e.state)).toHaveLength(1)
      const c2 = shiroChanges(e.state)[0]!
      e.view.dispatch(e.state.tr.insertText('old ', c2.range.from + 4))
      expect(shiroChanges(e.state)).toHaveLength(0)
      e.destroy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('waits for an outside agent’s words longer than for Shiro’s own: they land once every device played them', () => {
    vi.useFakeTimers()
    try {
      const open = () =>
        createSceneEditor({
          element: document.createElement('div'),
          markdown: `The boats sat low, and ${OLD}\n`,
          lang: 'en',
          extensions: [ShiroWrites.configure({ onStop: () => {} })],
        })
      // Shiro Cloud lands an agent's long edit six seconds after it shared it, then it travels.
      const agent = open()
      shiroLanded(agent.view, [{ old: OLD, new: NEW, by: 'Claude' }])
      vi.advanceTimersByTime(7000)
      replaceMarkdown(agent, `The boats sat low, and ${NEW}\n`, { history: true })
      expect(shiroChanges(agent.state).map((c) => c.by)).toEqual(['Claude'])
      agent.destroy()
      // Shiro's own edit is in the file when it is said to have landed: no such wait.
      const own = open()
      shiroLanded(own.view, [{ old: OLD, new: NEW }])
      vi.advanceTimersByTime(7000)
      replaceMarkdown(own, `The boats sat low, and ${NEW}\n`, { history: true })
      expect(shiroChanges(own.state)).toHaveLength(0)
      own.destroy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks a whole scene written by an agent a paragraph at a time, and Undo takes back one', () => {
    vi.useFakeTimers()
    try {
      const scene = [
        'Victor’s berth was empty.',
        '“Yes,” she said.',
        'The *harbour* light went round.',
        '“Yes,” she said.',
      ]
      const md = scene.join('\n\n')
      const e = createSceneEditor({
        element: document.createElement('div'),
        markdown: '\n',
        lang: 'en',
        extensions: [ShiroWrites.configure({ onStop: () => {}, toneOf: () => 'claude' })],
      })
      const parts = splitLanded('', md)
      expect(parts.map((p) => p.new)).toEqual(scene)
      shiroLanded(
        e.view,
        parts.map((p) => ({ ...p, by: 'Claude', group: 'g1' })),
      )
      replaceMarkdown(e, `${md}\n`, { history: true })
      const list = shiroChanges(e.state)
      // One mark a paragraph, the line said twice marked twice, each where it is.
      expect(list).toHaveLength(4)
      const texts = list.map((c) => e.state.doc.textBetween(c.range.from, c.range.to))
      expect(texts).toEqual([
        'Victor’s berth was empty.',
        '“Yes,” she said.',
        'The harbour light went round.',
        '“Yes,” she said.',
      ])
      expect(list[1]!.range.from).toBeLessThan(list[3]!.range.from)
      const ids = new Set(
        Array.from(
          e.view.dom.querySelectorAll<HTMLElement>('.sw-text.sw-by'),
          (x) => x.dataset.change,
        ),
      )
      expect(ids.size).toBe(4)
      // Undo on the third takes back that paragraph alone.
      expect(undoShiroChange(e.view, list[2]!.id)).toBe(true)
      const paras: string[] = []
      e.state.doc.forEach((n) => void paras.push(n.textContent))
      expect(paras).toEqual(['Victor’s berth was empty.', '“Yes,” she said.', '“Yes,” she said.'])
      expect(shiroChanges(e.state)).toHaveLength(3)
      // The first paragraph goes whole too, with no empty one left at the top.
      expect(undoShiroChange(e.view, shiroChanges(e.state)[0]!.id)).toBe(true)
      expect(e.state.doc.childCount).toBe(2)
      expect(e.state.doc.firstChild?.textContent).toBe('“Yes,” she said.')
      e.destroy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks an agent’s change again with no wash, when its scene opens again', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: `The boats sat low, and ${NEW}\n`,
      lang: 'en',
      extensions: [ShiroWrites.configure({ onStop: () => {}, toneOf: () => 'claude' })],
    })
    shiroLanded(e.view, [{ old: OLD, new: NEW, by: 'Claude', read: true }])
    const [c] = shiroChanges(e.state)
    expect(c?.seenAt).toBeDefined()
    // Hoverable at once: no wash, no struck words fading.
    expect(e.view.dom.querySelector('.sw-text.sw-by.sw-read')).not.toBeNull()
    expect(e.view.dom.querySelector('.sw-gone')).toBeNull()
    e.destroy()
  })

  it('splits a rewrite into the paragraphs it changed, leaving the others unmarked', () => {
    const old = 'One stays.\n\nTwo was.\n\nThree stays.'
    const next = 'One stays.\n\nTwo is.\n\nThree stays.\n\n## After\n\nFour is new.'
    expect(splitLanded(old, next)).toEqual([
      { old: 'Two was.', new: 'Two is.' },
      { old: '', new: 'After' },
      { old: '', new: 'Four is new.' },
    ])
    // A run rewritten into more paragraphs stays one mark, with what it read before.
    expect(splitLanded('A.\n\nB.', 'A.\n\nC.\n\nD.\n\nE.')).toEqual([
      { old: 'B.', new: 'C.\n\nD.\n\nE.' },
    ])
    // Within one paragraph: as it was.
    expect(splitLanded(OLD, NEW)).toEqual([{ old: OLD, new: NEW }])
  })

  it('writes an agent’s whole scene in an editor of that one scene, named by its id', () => {
    const e = createSceneEditor({
      element: document.createElement('div'),
      markdown: '\n',
      lang: 'en',
      extensions: [ShiroWrites.configure({ onStop: () => {}, toneOf: () => 'claude' })],
    })
    setShiroWriting(e.view, {
      scene: 'SCENE4',
      kind: 'insert',
      full: true,
      text: 'Victor’s berth was empty.',
      by: 'Claude',
    })
    const page = e.view.dom.querySelector<HTMLElement>('.sw-live.sw-page')
    expect(page?.dataset.agent).toBe('claude')
    expect(page?.querySelector('.sw-name')?.textContent).toBe('Claude')
    expect(page?.textContent).toContain('Victor’s berth was empty.')
    e.destroy()
  })
})
