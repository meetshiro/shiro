import { HOSTED_MODELS, ScriptedAdapter, type ModelHandle, type OutlineIdea } from '@shiro/ai'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, getActivePinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, watch } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey, type Backend } from '../src/backend/types'
import OutlineDraftEditor from '../src/components/start/OutlineDraftEditor.vue'
import { createShiroI18n } from '../src/i18n'
import { useAiStore } from '../src/stores/ai'
import { useBoardReviewStore } from '../src/stores/boardReview'
import { useNoticesStore } from '../src/stores/notices'
import { useOutlineDraftStore } from '../src/stores/outlineDraft'
import { useSettingUpStore } from '../src/stores/settingUp'
import {
  answerMarks,
  rowThread,
  useSetupCommentsStore,
  withAnswer,
  withRow,
} from '../src/stores/setupComments'
import { SETUP_STOPPED, useShiroStore } from '../src/stores/shiro'
import { useSuggestedScenesStore } from '../src/stores/suggestedScenes'
import { useUiStore } from '../src/stores/ui'
import { useWorkspaceStore } from '../src/stores/workspace'

// Guided starts and the outline Shiro proposes on the Board (docs/ai, "Guided starts"; docs/board,
// "Outline"): a start card on a new conversation, the outline as dashed chapters kept one at a time
// or all at once, and "Discuss in chat", which starts a conversation only when asked.

const project = (id: string) => ({
  '.shiro/project.json': JSON.stringify({
    id,
    title: id,
    type: 'novel',
    language: 'en',
    schema: 1,
  }),
})

const TWO: OutlineIdea = {
  chapters: [
    {
      title: 'The Ferry',
      scenes: [
        { title: 'Missed crossing', synopsis: 'Mara misses the last ferry.' },
        { title: 'The inn', synopsis: 'Joss gives her a room.' },
      ],
    },
    { title: 'The Storm', scenes: [{ title: 'Night watch', synopsis: 'The light goes out.' }] },
  ],
}

/** A short story's outline: no chapter, its scenes straight in the book. */
const STORY: OutlineIdea = {
  chapters: [
    {
      title: '',
      scenes: [
        { title: 'The ferry', synopsis: 'Mara lands.' },
        { title: 'The light', synopsis: 'The lamp goes out.' },
      ],
    },
  ],
}

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile

async function setup(opts: { blank?: boolean } = {}) {
  const backend = new MemoryBackend({ P: project('P') })
  const app = createApp({})
  app.provide(BackendKey, backend as unknown as Backend)
  app.use(createPinia())
  return app.runWithContext(async () => {
    const workspace = useWorkspaceStore()
    expect(await workspace.open('P')).toBe(true)
    const v = workspace.vault!
    if (opts.blank !== false) {
      // A new book: one chapter holding one empty scene.
      const ch = await v.createFolder(v.manuscript.id, 'Chapter 1')
      await v.createScene(ch.id, 'Scene 1')
    }
    return {
      app,
      backend,
      workspace,
      shiro: useShiroStore(),
      draft: useOutlineDraftStore(),
      ai: useAiStore(),
      ui: useUiStore(),
    }
  })
}

/** The Board's review store: it speaks through the notices, so it is made in a component. */
function reviewStore() {
  let r!: ReturnType<typeof useBoardReviewStore>
  mount(
    defineComponent({
      setup() {
        r = useBoardReviewStore()
        return () => null
      },
    }),
    { global: { plugins: [getActivePinia()!, createShiroI18n('en')] } },
  )
  return r
}

describe('the outline waiting on the Board', () => {
  it('fills a new book’s empty chapter and scene first, synopses marked as Shiro’s', async () => {
    const { draft, workspace } = await setup()
    draft.show(TWO)
    expect(draft.scenes).toBe(3)
    expect((await draft.keep()).chapters).toBe(2)
    const v = workspace.vault!
    expect(v.scenes().map((s) => s.title)).toEqual(['Missed crossing', 'The inn', 'Night watch'])
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['The Ferry', 'The Storm'])
    expect(v.scenes()[0]!.meta.ai_filled).toEqual(['synopsis'])
    expect(draft.chapters).toEqual([])
  })

  it('keeps one chapter, lets another go, and adds after a book that has begun', async () => {
    const { draft, workspace } = await setup()
    const v = workspace.vault!
    await v.saveScene(v.scenes()[0]!.id, 'The harbour at dusk.')
    draft.show(TWO)
    await draft.keep(draft.chapters[1]!.key)
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['Chapter 1', 'The Storm'])
    expect(draft.chapters.map((c) => c.title)).toEqual(['The Ferry'])
    draft.dismiss(draft.chapters[0]!.key)
    expect(draft.chapters).toEqual([])
  })

  it('keeps one scene: the chapter is made around it, the others wait in it, and Undo takes it back', async () => {
    const { app, draft, workspace } = await setup()
    const v = workspace.vault!
    await v.saveScene(v.scenes()[0]!.id, 'The harbour at dusk.')
    draft.show(TWO)
    const ferry = draft.chapters[0]!
    await app.runWithContext(async () => {
      const review = reviewStore()
      const gaps = useSuggestedScenesStore()
      await review.keepScene(ferry.key, ferry.scenes[1]!.key)
      expect(v.manuscript.children.map((c) => c.title)).toEqual(['Chapter 1', 'The Ferry'])
      const made = v.manuscript.children[1]!
      expect(made.children.map((c) => c.title)).toEqual(['The inn'])
      // The scene before it waits at the top of the chapter, now real; the other chapter still waits.
      expect(gaps.list.map((g) => [g.title, g.after])).toEqual([['Missed crossing', made.id]])
      expect(draft.chapters.map((c) => c.title)).toEqual(['The Storm'])
      expect(review.items.map((x) => x.title)).toEqual(['Missed crossing', 'Night watch'])
      // Kept from its card, it goes above the scene it came before.
      await review.keepGap(gaps.list[0]!.key)
      expect(made.children.map((c) => c.title)).toEqual(['Missed crossing', 'The inn'])
      // Keep all takes the rest.
      await review.keepAll()
      expect(v.manuscript.children.map((c) => c.title)).toEqual([
        'Chapter 1',
        'The Ferry',
        'The Storm',
      ])
      expect(review.items).toEqual([])
    })
  })

  it('keeps an outline with no chapters: its scenes go in the book outside any chapter', async () => {
    const { app, draft, workspace } = await setup()
    const v = workspace.vault!
    draft.show(STORY)
    // No chapter: no number, and it stays first when another chapter is added and moved.
    expect(draft.headOf(draft.chapters[0]!)).toEqual({ title: '', label: '', number: null })
    const later = draft.addChapter('After')
    draft.moveChapter(later, 0)
    draft.moveChapter(draft.chapters[0]!.key, 1)
    expect(draft.chapters.map((c) => c.title)).toEqual(['', 'After'])
    draft.dismiss(later)
    await app.runWithContext(async () => {
      const review = reviewStore()
      const notices = useNoticesStore()
      await review.keepAll()
      // The new book's empty chapter makes way: the scenes are the book, with no chapter.
      expect(v.manuscript.children.map((c) => [c.kind, c.title])).toEqual([
        ['scene', 'The ferry'],
        ['scene', 'The light'],
      ])
      expect(v.outline().chapters).toEqual([])
      expect(v.scenes()[0]!.meta.synopsis).toBe('Mara lands.')
      expect(draft.chapters).toEqual([])
      // Undo brings the empty chapter back and the dashed cards with it.
      notices.list.find((n) => n.key === 'board-keep')!.action!.run()
      await vi.waitFor(() =>
        expect(v.manuscript.children.map((c) => [c.kind, c.title])).toEqual([
          ['folder', 'Chapter 1'],
        ]),
      )
      expect(v.scenes().map((x) => x.title)).toEqual(['Scene 1'])
      expect(draft.chapters.map((c) => c.scenes.length)).toEqual([2])
    })
  })

  it('keeps scenes outside chapters after a book that has begun, as the Board shows them', async () => {
    const { draft, workspace } = await setup()
    const v = workspace.vault!
    await v.saveScene(v.scenes()[0]!.id, 'The harbour at dusk.')
    draft.show(STORY)
    await draft.keep()
    expect(v.manuscript.children.map((c) => [c.kind, c.title])).toEqual([
      ['folder', 'Chapter 1'],
      ['scene', 'The ferry'],
      ['scene', 'The light'],
    ])
  })

  it('keeps one scene with no chapter: the ones before it wait before it', async () => {
    const { app, draft, workspace } = await setup()
    const v = workspace.vault!
    draft.show(STORY)
    const c = draft.chapters[0]!
    await app.runWithContext(async () => {
      const review = reviewStore()
      const gaps = useSuggestedScenesStore()
      await review.keepScene(c.key, c.scenes[1]!.key)
      expect(v.manuscript.children.map((x) => [x.kind, x.title])).toEqual([['scene', 'The light']])
      await review.keepGap(gaps.list[0]!.key)
      expect(v.manuscript.children.map((x) => x.title)).toEqual(['The ferry', 'The light'])
    })
  })

  it('a name makes the scenes outside chapters a chapter', async () => {
    const { draft, workspace } = await setup()
    draft.show(STORY)
    draft.renameChapter(draft.chapters[0]!.key, 'The island')
    await draft.keep()
    const v = workspace.vault!
    expect(v.manuscript.children.map((c) => [c.kind, c.title])).toEqual([['folder', 'The island']])
    expect(v.scenes().map((x) => x.title)).toEqual(['The ferry', 'The light'])
  })

  it('Undo after keeping a chapter trashes it and puts the dashed cards back', async () => {
    const { app, draft, workspace } = await setup()
    const v = workspace.vault!
    await v.saveScene(v.scenes()[0]!.id, 'The harbour at dusk.')
    draft.show(TWO)
    await app.runWithContext(async () => {
      const review = reviewStore()
      const notices = useNoticesStore()
      await review.keepChapter(draft.chapters[1]!.key)
      expect(v.manuscript.children.map((c) => c.title)).toEqual(['Chapter 1', 'The Storm'])
      const undo = notices.list.find((n) => n.key === 'board-keep')!.action!
      undo.run()
      await vi.waitFor(() =>
        expect(v.manuscript.children.map((c) => c.title)).toEqual(['Chapter 1']),
      )
      expect(draft.chapters.map((c) => c.title)).toEqual(['The Ferry', 'The Storm'])
    })
  })

  it('writes a scene’s beat and its card’s seed on keep, and Undo takes them off the first scene', async () => {
    const { app, draft, workspace } = await setup()
    const v = workspace.vault!
    const o: OutlineIdea = {
      chapters: [
        {
          title: 'The inventory',
          scenes: [
            {
              title: 'Yann’s desk',
              synopsis: 'She finds the island.',
              beat: 'Hook',
              card: 'ordinary',
            },
            { title: 'Gwen calls', synopsis: 'Sell the house.', template: 'how-to-section' },
          ],
        },
      ],
    }
    draft.show(o, null, {
      cards: {
        ordinary: {
          meta: { slot: 'beat.ordinary', brief: 'A life worth losing.' },
          body: '%%? Readers expect: a life worth losing. %%\n\n',
        },
      },
      templates: {
        'how-to-section': {
          meta: { template: 'how-to-section' },
          body: '',
          label: 'How-to section',
        },
      },
    })
    expect(draft.labelOf('how-to-section')).toBe('How-to section')
    await app.runWithContext(async () => {
      const review = reviewStore()
      const notices = useNoticesStore()
      await review.keepAll()
      const [desk, gwen] = v.scenes()
      expect(desk!.title).toBe('Yann’s desk')
      expect(desk!.meta).toMatchObject({
        structure_beat: 'Hook',
        slot: 'beat.ordinary',
        brief: 'A life worth losing.',
        synopsis: 'She finds the island.',
        ai_filled: ['synopsis'],
      })
      // The card's guidance is the plan's tips, never text (docs/templates, “The scene's plan”).
      expect(JSON.stringify(desk!.meta.tips)).toContain('Readers expect')
      expect(v.bodyOf(desk!.id)).toBe('')
      expect(gwen!.meta.template).toBe('how-to-section')
      notices.list.find((n) => n.key === 'board-keep')!.action!.run()
      await vi.waitFor(() => expect(v.scenes()[0]!.title).toBe('Scene 1'))
      const back = v.scenes()[0]!
      expect(back.meta.structure_beat).toBeUndefined()
      expect(back.meta.slot).toBeUndefined()
      expect(back.meta.tips).toBeUndefined()
      expect(v.bodyOf(back.id)).toBe('')
    })
  })

  it('keeps an outline in parts: real parts, the chapter titles without them', async () => {
    const { draft, workspace } = await setup()
    const v = workspace.vault!
    const PART = 'Part I: Demystifying the machine'
    draft.show({
      chapters: [
        { title: 'Turning on the tap', scenes: [{ title: 'Hook', synopsis: 'The metaphor.' }] },
        {
          title: 'A tractor for the mind',
          part: PART,
          scenes: [{ title: 'Leaps', synopsis: 'a' }],
        },
        { title: 'How it learns', part: PART, scenes: [{ title: 'Cats', synopsis: 'b' }] },
        {
          title: 'Garbage in',
          part: 'Part II: Real value',
          scenes: [{ title: 'Data', synopsis: 'c' }],
        },
      ],
    })
    await draft.keep()
    const top = v.manuscript.children
    expect(top.map((c) => [c.title, v.isPart(c)])).toEqual([
      ['Turning on the tap', false],
      [PART, true],
      ['Part II: Real value', true],
    ])
    expect(top[1]!.children.map((c) => c.title)).toEqual([
      'A tractor for the mind',
      'How it learns',
    ])
    expect(top[2]!.children.map((c) => c.title)).toEqual(['Garbage in'])
  })

  it('puts a new book’s empty chapter in the first part, and Undo takes it back out', async () => {
    const { app, draft, workspace } = await setup()
    const v = workspace.vault!
    draft.show({
      chapters: [
        {
          title: 'A tractor for the mind',
          part: 'Part I',
          scenes: [{ title: 'Leaps', synopsis: 'a' }],
        },
        { title: 'How it learns', part: 'Part I', scenes: [{ title: 'Cats', synopsis: 'b' }] },
      ],
    })
    await app.runWithContext(async () => {
      const review = reviewStore()
      const notices = useNoticesStore()
      await review.keepAll()
      expect(v.manuscript.children.map((c) => c.title)).toEqual(['Part I'])
      expect(v.manuscript.children[0]!.children.map((c) => c.title)).toEqual([
        'A tractor for the mind',
        'How it learns',
      ])
      notices.list.find((n) => n.key === 'board-keep')!.action!.run()
      // The writer's own chapter comes back out of the part before the part goes.
      await vi.waitFor(() =>
        expect(v.manuscript.children.map((c) => c.title)).toEqual(['Chapter 1']),
      )
      expect(v.isPart(v.manuscript.children[0]!)).toBe(false)
      expect(v.scenes().map((x) => x.title)).toEqual(['Scene 1'])
    })
  })

  it('a chapter without a part goes in the book’s last part', async () => {
    const { draft, workspace } = await setup({ blank: false })
    const v = workspace.vault!
    const part = await v.createFolder(v.manuscript.id, 'Part I', undefined, { part: true })
    const ch = await v.createFolder(part.id, 'Chapter 1')
    await v.saveScene((await v.createScene(ch.id, 'Begun')).id, 'Words.')
    draft.append({ chapters: [{ title: 'Next', scenes: [{ title: 'More', synopsis: 'x' }] }] })
    await draft.keep()
    expect(v.manuscript.children).toHaveLength(1)
    expect(part.children.map((c) => c.title)).toEqual(['Chapter 1', 'Next'])
  })

  it('keys follow chapters and scenes by title, then by place, as the outline is sent again', async () => {
    const { draft } = await setup()
    const THREE: OutlineIdea = {
      chapters: [
        ...TWO.chapters,
        { title: 'Low water', scenes: [{ title: 'The causeway', synopsis: 'She walks out.' }] },
      ],
    }
    draft.show(THREE)
    const [ferry, storm, low] = draft.chapters
    // The first chapter goes: the others keep their keys, where place alone gave them the next.
    draft.show({ chapters: THREE.chapters.slice(1) })
    expect(draft.chapters.map((c) => c.key)).toEqual([storm!.key, low!.key])
    expect(draft.chapters[0]!.scenes[0]!.key).toBe(storm!.scenes[0]!.key)
    // Renamed in place, a chapter keeps its key; a scene moved to another chapter keeps its own.
    draft.show({
      chapters: [
        { title: 'The Gale', scenes: [] },
        {
          title: 'Low water',
          scenes: [storm!.scenes[0]!, { title: 'The causeway', synopsis: 'She walks out.' }],
        },
      ],
    })
    expect(draft.chapters[0]!.key).toBe(storm!.key)
    expect(draft.chapters[1]!.key).toBe(low!.key)
    expect(draft.chapters[1]!.scenes.map((s) => s.key)).toEqual([
      storm!.scenes[0]!.key,
      low!.scenes[0]!.key,
    ])
    expect(ferry!.key).not.toBe(storm!.key)
  })

  it('counts every change; a turn’s host knows the outline moved, and Undo puts the ratings back', async () => {
    const { draft } = await setup()
    const rated: OutlineIdea = {
      ...TWO,
      fields: [{ key: 'pull', name: 'Pull', type: 'rating' }],
    }
    draft.show(rated, 'c1')
    const h = draft.host('c1')
    expect(h.moved!()).toBe(false)
    const back = draft.chapters
    const ratings = draft.fields
    // Shiro's change, on the outline the turn had: the turn is up to date after it.
    h.show({ chapters: TWO.chapters.slice(0, 1) })
    expect(h.moved!()).toBe(false)
    expect(draft.fields).toEqual([])
    const after = draft.revision
    // The writer edits: the turn's outline is old now.
    draft.renameChapter(draft.chapters[0]!.key, 'The crossing')
    expect(draft.revision).not.toBe(after)
    expect(h.moved!()).toBe(true)
    h.seen!()
    expect(h.moved!()).toBe(false)
    draft.restore(back, 'c1', ratings)
    expect(draft.chapters.map((c) => c.title)).toEqual(['The Ferry', 'The Storm'])
    expect(draft.fields.map((f) => f.key)).toEqual(['pull'])
  })

  it('keeps each scene in one write with its synopsis, and says how far it is', async () => {
    const { draft, workspace } = await setup()
    const v = workspace.vault!
    const meta = vi.spyOn(v, 'updateMeta')
    draft.show(TWO)
    const seen: string[] = []
    const stop = watch(
      () => draft.keepProgress && `${draft.keepProgress.done}/${draft.keepProgress.total}`,
      (x) => x && seen.push(x),
      { flush: 'sync', deep: true },
    )
    await draft.keep()
    stop()
    // Only the new book's empty scene, which the first one takes, is written again.
    expect(meta).toHaveBeenCalledTimes(1)
    expect(v.scenes().map((s) => s.meta.synopsis)).toEqual([
      'Mara misses the last ferry.',
      'Joss gives her a room.',
      'The light goes out.',
    ])
    expect(v.scenes()[2]!.meta.ai_filled).toEqual(['synopsis'])
    expect(seen).toEqual(['0/3', '1/3', '2/3', '3/3'])
    expect(draft.keepProgress).toBeNull()
  })

  it('appends the next chapter, and reads back as the chat sees it', async () => {
    const { draft } = await setup()
    draft.show(TWO, 'c1')
    draft.append({ chapters: [{ title: 'Low tide', scenes: [{ title: 'Ebb', synopsis: '' }] }] })
    expect(draft.current()!.chapters.map((c) => c.title)).toEqual([
      'The Ferry',
      'The Storm',
      'Low tide',
    ])
    const host = draft.host('c2')
    host.show(TWO)
    expect(draft.from).toBe('c2')
    expect(host.current()).toEqual(TWO)
  })

  it('goes when the project closes', async () => {
    const { draft, workspace } = await setup()
    draft.show(TWO, 'c1')
    workspace.currentId = 'Q' as never
    await Promise.resolve()
    expect(draft.chapters).toEqual([])
    expect(draft.from).toBeNull()
  })
})

describe('the writer shaping With AI’s outline', () => {
  /** Two parts of two chapters each. */
  const PARTS: OutlineIdea = {
    chapters: ['One', 'Two', 'Three', 'Four'].map((title, i) => ({
      title,
      part: i < 2 ? 'Part I' : 'Part II',
      scenes: [
        { title: `${title} a`, synopsis: '' },
        { title: `${title} b`, synopsis: '' },
      ],
    })),
  }
  const shape = (d: ReturnType<typeof useOutlineDraftStore>) =>
    d.chapters.map((c) => `${c.part}: ${c.title}`)

  it('a card or a chapter dropped where it was changes nothing, not even the count', async () => {
    const { draft } = await setup()
    draft.show(PARTS)
    const [, two, three] = draft.chapters
    const at = draft.revision
    const was = draft.chapters
    draft.moveScene(two!.scenes[1]!.key, two!.key, 1)
    draft.moveScene(two!.scenes[0]!.key, two!.key, 0)
    // A part's first chapter dropped in place, either side of its middle: still in its part.
    draft.moveChapter(three!.key, 2, three!.key)
    draft.moveChapter(three!.key, 2)
    expect(draft.chapters).toBe(was)
    expect(draft.revision).toBe(at)
    expect(shape(draft)).toEqual(['Part I: One', 'Part I: Two', 'Part II: Three', 'Part II: Four'])
  })

  it('a chapter takes the part of the side it is dropped on, so it can open a later part', async () => {
    const { draft } = await setup()
    draft.show(PARTS)
    const [, two, three] = draft.chapters
    // Part I's last chapter, dropped on Part II's first, before it: it opens Part II.
    draft.moveChapter(two!.key, 1, three!.key)
    expect(shape(draft)).toEqual(['Part I: One', 'Part II: Two', 'Part II: Three', 'Part II: Four'])
    // Dropped back on One's side of the same place: Part I again.
    const one = draft.chapters[0]!
    draft.moveChapter(two!.key, 1, one.key)
    expect(shape(draft)).toEqual(['Part I: One', 'Part I: Two', 'Part II: Three', 'Part II: Four'])
  })

  it('Alt + arrows on a chapter follow the same rule: across the edge of a part first', async () => {
    const { draft } = await setup()
    draft.show(PARTS)
    const two = draft.chapters[1]!.key
    draft.stepChapter(two, 1)
    expect(shape(draft)).toEqual(['Part I: One', 'Part II: Two', 'Part II: Three', 'Part II: Four'])
    draft.stepChapter(two, 1)
    expect(shape(draft)).toEqual(['Part I: One', 'Part II: Three', 'Part II: Two', 'Part II: Four'])
    draft.stepChapter(two, -1)
    draft.stepChapter(two, -1)
    expect(shape(draft)).toEqual(['Part I: One', 'Part I: Two', 'Part II: Three', 'Part II: Four'])
    // Nothing before the first: nothing changes.
    const at = draft.revision
    draft.stepChapter(draft.chapters[0]!.key, -1)
    expect(draft.revision).toBe(at)
  })

  it('a removal has one step of Undo, until the next change', async () => {
    const { draft } = await setup()
    draft.show(TWO, 'c1')
    const ferry = draft.chapters[0]!
    draft.remove(ferry.key, ferry.scenes[1]!.key)
    expect(draft.chapters[0]!.scenes.map((s) => s.title)).toEqual(['Missed crossing'])
    expect(draft.removed).toMatchObject({ title: 'The inn', chapter: ferry.key, index: 1 })
    const at = draft.revision
    draft.undoRemove()
    expect(draft.chapters[0]!.scenes.map((s) => s.title)).toEqual(['Missed crossing', 'The inn'])
    // Put back, the outline changed again: counted.
    expect(draft.revision).not.toBe(at)
    expect(draft.removed).toBeNull()
    // The next change ends it: Undo then does nothing.
    draft.remove(ferry.key)
    expect(draft.removed).toMatchObject({ title: 'The Ferry', index: 0 })
    draft.renameChapter(draft.chapters[0]!.key, 'The Gale')
    expect(draft.removed).toBeNull()
    draft.undoRemove()
    expect(draft.chapters.map((c) => c.title)).toEqual(['The Gale'])
  })

  it('the last chapter removed leaves the outline emptied, not missing, until a chapter is back', async () => {
    const { draft } = await setup()
    draft.show(TWO, 'c1')
    draft.remove(draft.chapters[1]!.key)
    expect(draft.emptied).toBe(false)
    draft.remove(draft.chapters[0]!.key)
    expect(draft.chapters).toEqual([])
    expect(draft.emptied).toBe(true)
    draft.undoRemove()
    expect(draft.chapters.map((c) => c.title)).toEqual(['The Ferry'])
    expect(draft.from).toBe('c1')
    expect(draft.emptied).toBe(false)
    draft.remove(draft.chapters[0]!.key)
    draft.addChapter('By hand')
    expect(draft.emptied).toBe(false)
  })

  it('a name or a synopsis left as it was changes nothing: the removal’s Undo stays', async () => {
    const { draft } = await setup()
    draft.show(TWO, 'c1')
    const ferry = draft.chapters[0]!
    draft.remove(ferry.key, ferry.scenes[1]!.key)
    const at = draft.revision
    draft.renameChapter(ferry.key, 'The Ferry')
    draft.editScene(ferry.key, ferry.scenes[0]!.key, { synopsis: 'Mara misses the last ferry.' })
    draft.renamePart('Part I', 'Part I')
    expect(draft.revision).toBe(at)
    expect(draft.removed).toMatchObject({ title: 'The inn' })
  })

  it('keeps the parts in the sheet’s order: a part named again after another is a part of its own', async () => {
    const { draft, workspace } = await setup({ blank: false })
    const v = workspace.vault!
    draft.show({
      chapters: [
        { title: 'A', part: 'One', scenes: [{ title: 'a', synopsis: 'x' }] },
        { title: 'B', part: 'Two', scenes: [{ title: 'b', synopsis: 'x' }] },
        { title: 'C', part: 'One', scenes: [{ title: 'c', synopsis: 'x' }] },
      ],
    })
    await draft.keep()
    expect(
      v.manuscript.children.map((p) => `${p.title}: ${p.children.map((c) => c.title)}`),
    ).toEqual(['One: A', 'Two: B', 'One: C'])
  })

  it('keeping chapter by chapter never renames the first one kept in the new book’s empty chapter', async () => {
    const { draft, workspace } = await setup()
    const v = workspace.vault!
    draft.show({
      chapters: [
        { title: 'The Ferry', scenes: [{ title: 'Missed crossing', synopsis: '' }] },
        { title: 'The Storm', scenes: [{ title: 'Night watch', synopsis: '' }] },
      ],
    })
    await draft.keep(draft.chapters[0]!.key)
    await draft.keep(draft.chapters[0]!.key)
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['The Ferry', 'The Storm'])
    expect(v.scenes().map((s) => s.title)).toEqual(['Missed crossing', 'Night watch'])
  })

  it('+ Part takes a name no part has, and Enter in a name gives the focus back to it', async () => {
    const { draft, backend } = await setup()
    draft.show({
      chapters: ['Part 1', 'Part 3'].map((part, i) => ({
        title: `C${i}`,
        part,
        scenes: [{ title: `s${i}`, synopsis: '' }],
      })),
    })
    const w = mount(OutlineDraftEditor, {
      attachTo: document.body,
      global: {
        plugins: [getActivePinia()!, createShiroI18n('en')],
        provide: { [BackendKey as symbol]: backend },
      },
    })
    await w.get('[data-testid="draft-add-part"]').trigger('click')
    await flushPromises()
    const field = w.get('input.part')
    expect((field.element as HTMLInputElement).value).toBe('Part 4')
    await field.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(draft.chapters.map((c) => c.part)).toEqual(['Part 1', 'Part 3', 'Part 4'])
    // The new part's name has the focus, never the page.
    expect(document.activeElement?.textContent?.trim()).toBe('Part 4')
    // A card's name opened and closed with Enter: the card has the focus.
    const card = w.findAll('[data-testid="draft-scene"]')[0]!
    await card.trigger('keydown', { key: 'Enter' })
    await flushPromises()
    await w.get('textarea.name-field').trigger('keydown', { key: 'Enter' })
    await flushPromises()
    expect(document.activeElement).toBe(card.element)
    w.unmount()
  })

  it('keeps a first chapter left empty in the new book’s empty chapter, and skips an emptied No chapter', async () => {
    const { draft, workspace } = await setup()
    const v = workspace.vault!
    draft.show({
      chapters: [{ title: '', scenes: [{ title: 'Prologue', synopsis: 'x' }] }, ...TWO.chapters],
    })
    // The writer empties the "No chapter" column and the first chapter, to write it themselves.
    const [loose, ferry] = draft.chapters
    draft.removeScene(loose!.key, loose!.scenes[0]!.key)
    for (const s of ferry!.scenes) draft.removeScene(ferry!.key, s.key)
    expect(draft.headOf(draft.chapters[1]!).label).toBe('Chapter 1')
    await draft.keep()
    expect(v.manuscript.children.map((c) => c.title)).toEqual(['The Ferry', 'The Storm'])
    // Its empty scene stays, to begin in; nothing named Untitled.
    expect(v.manuscript.children[0]!.children.map((c) => c.title)).toEqual(['Scene 1'])
    expect(v.scenes().map((s) => s.title)).toEqual(['Scene 1', 'Night watch'])
    expect(draft.chapters).toEqual([])
  })
})

/** With AI's chat: kept in the list under its name, not opened in the chat panel. */
const setupOf = (shiro: ReturnType<typeof useShiroStore>) =>
  shiro.list.find((x) => x.kind === 'setup')!

describe('start cards', () => {
  it('open on the empty conversation, or on a new one when it has messages', async () => {
    const { shiro, ui } = await setup()
    ui.shiroOpen = false
    const first = shiro.conv
    shiro.begin({ id: 'outline', values: { about: 'A keeper.' } })
    expect(shiro.conv).toBe(first)
    expect(shiro.conv.start?.id).toBe('outline')
    expect(ui.shiroOpen).toBe(true)
    shiro.dropStart()
    expect(shiro.conv.start).toBeUndefined()
    first.turns.push({ type: 'user', id: 'u', text: 'Hello', at: '', sees: [] })
    shiro.begin({ id: 'outline', values: {} })
    expect(shiro.conv).not.toBe(first)
    expect(shiro.conv.start?.id).toBe('outline')
  })

  it('send the outline’s card: the outline lands on the Board, the conversation keeps both', async () => {
    const { shiro, draft, ai } = await setup()
    const adapter = new ScriptedAdapter([{ text: JSON.stringify(TWO) }])
    const handle: ModelHandle = { adapter, id: 'm', name: 'Test model', profile }
    vi.spyOn(ai, 'handle').mockResolvedValue(handle)
    const start = { id: 'outline', values: { about: 'A keeper.', length: 'short', feel: [] } }
    shiro.begin(start)
    await shiro.sendStart(start, 'Outline the book.\nAbout: A keeper.', {
      premise: 'A keeper.',
      options: { length: 'short' },
      title: 'Outline the book',
      reply: (o) => `Outlined ${o?.chapters.length ?? 0}`,
    })
    const c = shiro.conv
    expect(c.start).toBeUndefined()
    expect(c.title).toBe('Outline the book')
    expect(c.turns.map((t) => t.type)).toEqual(['user', 'assistant'])
    expect(c.turns[0]).toMatchObject({ start: { id: 'outline' } })
    expect(c.turns[1]).toMatchObject({ text: 'Outlined 2' })
    expect(draft.chapters.map((x) => x.title)).toEqual(['The Ferry', 'The Storm'])
    expect(draft.from).toBe(c.id)
    expect(JSON.stringify(adapter.requests[0]!.messages)).toContain('about 8 chapters')
    expect(shiro.list.some((x) => x.id === c.id)).toBe(true)
  })

  it('an outline of one chapter lands like any other', async () => {
    const { shiro, draft, ai } = await setup()
    const one = { chapters: [TWO.chapters[0]!] }
    const adapter = new ScriptedAdapter([{ text: JSON.stringify(one) }])
    vi.spyOn(ai, 'handle').mockResolvedValue({ adapter, id: 'm', name: 'Test model', profile })
    // With AI asks for it once the book is made, on its outline stage: an outline that comes
    // after the stage is over is not shown (it would wait on the Board as a second one).
    await useSettingUpStore().save({ by: 'ai', step: 'outline' })
    await shiro.proposeOutline('Outline the book', {
      premise: 'A short story about a keeper.',
      options: { words: 3000, chapterWords: 3000 },
      title: 'Outline the book',
      reply: (o) => `Outlined ${o?.chapters.length ?? 0}`,
    })
    // With AI's outline: Shiro speaks first, no request of the writer's above it. The setting
    // up's chat is kept in the list, never opened in the chat panel (comments are the way in).
    const c = setupOf(shiro)
    expect(c.turns).toHaveLength(1)
    expect(c.turns[0]).toMatchObject({ text: 'Outlined 1' })
    expect(c.turns[0]).not.toHaveProperty('error')
    expect(draft.chapters.map((x) => x.title)).toEqual(['The Ferry'])
  })

  it('With AI’s chat is named for the setting up, and Shiro says each stage there', async () => {
    const { shiro, ai } = await setup()
    const one = { chapters: [TWO.chapters[0]!] }
    const adapter = new ScriptedAdapter([{ text: JSON.stringify(one) }])
    vi.spyOn(ai, 'handle').mockResolvedValue({ adapter, id: 'm', name: 'Test model', profile })
    const title = 'Setting up The Ferry'
    await shiro.proposeOutline(
      'Outline the book',
      { premise: 'A keeper.', options: {}, title: 'Outline the book', reply: () => 'Here it is' },
      title,
    )
    const c = setupOf(shiro)
    expect(c.title).toBe(title)
    shiro.startNew()
    await shiro.guide('The beats now.', title)
    const kept = shiro.list.find((x) => x.id === c.id)!
    expect(kept.turns.map((x) => [x.type, 'text' in x ? x.text : ''])).toEqual([
      ['assistant', 'Here it is'],
      ['assistant', 'The beats now.'],
    ])
  })

  it('an answer with no outline in it is a failed reply, never an outline in 0 chapters', async () => {
    const { shiro, draft, ai } = await setup()
    const none = JSON.stringify({ chapters: [] })
    const adapter = new ScriptedAdapter([{ text: none }, { text: none }])
    vi.spyOn(ai, 'handle').mockResolvedValue({ adapter, id: 'm', name: 'Test model', profile })
    const o = await shiro.proposeOutline('Outline the book', {
      premise: 'A keeper.',
      options: {},
      title: 'Outline the book',
      reply: (x) => `Outlined ${x?.chapters.length ?? 0}`,
    })
    expect(o).toBeNull()
    expect(adapter.requests).toHaveLength(2)
    const c = setupOf(shiro)
    expect(c.turns[0]).toMatchObject({ text: '' })
    expect(c.turns[0]!.type === 'assistant' && c.turns[0]!.error).toBeTruthy()
    expect(draft.chapters).toEqual([])
  })

  it('Stop ends the outline being written: nothing shown, said as stopped', async () => {
    const { shiro, draft, ai } = await setup()
    let go!: () => void
    const held = new Promise<void>((r) => (go = r))
    let signal: AbortSignal | undefined
    const adapter = {
      async *stream(_req: unknown, s?: AbortSignal) {
        signal = s
        await held
        yield { type: 'text' as const, text: JSON.stringify(TWO) }
        yield { type: 'stop' as const, reason: 'end' as const }
      },
    }
    vi.spyOn(ai, 'handle').mockResolvedValue({ adapter, id: 'm', name: 'Test model', profile })
    const asked = shiro.proposeOutline('Outline the book', {
      premise: 'A keeper.',
      options: {},
      title: 'Outline the book',
      reply: () => 'Here it is',
    })
    await vi.waitFor(() => expect(signal).toBeDefined())
    shiro.stopOutline()
    expect(signal!.aborted).toBe(true)
    go()
    expect(await asked).toBeNull()
    expect(draft.chapters).toEqual([])
    expect(shiro.setupFailed).toBe(SETUP_STOPPED)
  })

  it('passages quoted above the composer join what the outline is about', async () => {
    const { shiro, ai } = await setup()
    const adapter = new ScriptedAdapter([{ text: JSON.stringify(TWO) }])
    const handle: ModelHandle = { adapter, id: 'm', name: 'Test model', profile }
    vi.spyOn(ai, 'handle').mockResolvedValue(handle)
    const start = { id: 'outline', values: { about: 'A keeper.' } }
    shiro.begin(start)
    shiro.quotes = [{ scene: 's1', text: 'The lamp went out at midnight.' }]
    await shiro.sendStart(start, 'Outline the book.\nAbout: A keeper.', {
      premise: 'A keeper.',
      options: {},
      title: 'Outline the book',
      reply: () => 'ok',
    })
    expect(shiro.quotes).toEqual([])
    expect(JSON.stringify(adapter.requests[0]!.messages)).toContain(
      'The lamp went out at midnight.',
    )
  })

  it('keep the card when there is no model to send it to', async () => {
    const { shiro, ai } = await setup()
    vi.spyOn(ai, 'handle').mockResolvedValue(null)
    vi.spyOn(ai, 'discover').mockResolvedValue(undefined as never)
    const start = { id: 'outline', values: { about: 'A keeper.' } }
    shiro.begin(start)
    await shiro.sendStart(start, 'Outline the book.', {
      premise: 'A keeper.',
      options: {},
      title: 'Outline the book',
      reply: () => '',
    })
    expect(shiro.conv.start).toEqual(start)
    expect(shiro.conv.turns).toEqual([])
    expect(shiro.notice).toBe('noModel')
  })
})

describe('discuss in chat', () => {
  it('starts a conversation only when asked, holding the request and what came back', async () => {
    const { shiro, ui } = await setup()
    ui.shiroOpen = false
    const before = shiro.conv
    await shiro.discussIdeas({
      title: 'Suggest names',
      ask: 'Suggest names for Chapter 3.',
      answer: 'Here is what I suggested:\n\n- The Crossing',
    })
    expect(shiro.conv).not.toBe(before)
    expect(shiro.conv.title).toBe('Suggest names')
    expect(shiro.conv.turns.map((t) => [t.type, 'text' in t ? t.text : ''])).toEqual([
      ['user', 'Suggest names for Chapter 3.'],
      ['assistant', 'Here is what I suggested:\n\n- The Crossing'],
    ])
    expect(ui.shiroOpen).toBe(true)
    expect(shiro.list[0]!.id).toBe(shiro.conv.id)
  })
})

describe('With AI’s comments', () => {
  it('Undo on an answer puts back that question’s answer and marks, and leaves the others', () => {
    const before = {
      braindump: '',
      files: [],
      answers: { logline: 'A keeper.', cast: 'Mara' },
      touched: ['logline', 'cast'],
      aside: { plot: ['Old row'] },
      extras: {},
    }
    const was = answerMarks(before, 'logline')
    // Shiro wrote it again; then the writer changed the cast and another question.
    const now = {
      ...before,
      answers: { logline: 'A keeper and a storm.', cast: 'Mara, Joss', end: 'She stays' },
      touched: ['cast', 'end'],
    }
    const back = withAnswer(now, was)
    expect(back.answers).toEqual({ logline: 'A keeper.', cast: 'Mara, Joss', end: 'She stays' })
    expect(back.touched).toEqual(['cast', 'end', 'logline'])
    expect(back.aside).toEqual({ plot: ['Old row'] })
  })

  it('Undo on a row Shiro wrote again puts back that row only, wherever it has moved', () => {
    const now = {
      braindump: '',
      files: [],
      // Shiro wrote "Low tide" again as "The flood"; the writer then moved it and changed another.
      answers: { plot: 'The flood\nOne, changed\nTwo' },
      aside: { plot: ['Low tide', 'Older'] },
    }
    const back = withRow(now, 'plot', 'The flood', 'Low tide')!
    expect(back.answers).toEqual({ plot: 'Low tide\nOne, changed\nTwo' })
    expect(back.aside).toEqual({ plot: ['Older'] })
    // Shiro's row gone since: nothing to put back.
    expect(
      withRow({ ...now, answers: { plot: 'One' } }, 'plot', 'The flood', 'Low tide'),
    ).toBeNull()
  })

  it('keeps a comment on a row with the row as the rows move and its words change', async () => {
    const { app } = await setup()
    await app.runWithContext(async () => {
      const comments = useSetupCommentsStore()
      comments.answer = async () => ({ text: 'Done.' })
      comments.start({ kind: 'question', q: 'plot', row: 2, text: 'Three' })
      await comments.send('Darker', 'Me')
      const th = comments.threads[0]!
      // Its place is its own, not the row's number: another row moved to third is not it.
      expect(th.key).not.toBe('q:plot:2')
      expect(rowThread(comments.threads, 'plot', 'Three')?.id).toBe(th.id)
      comments.retarget(th.id, 'Three, darker')
      expect(rowThread(comments.threads, 'plot', 'Three')).toBeUndefined()
      // Opening the comment on that row, wherever it is now, opens its thread.
      comments.start({ kind: 'question', q: 'plot', row: 0, text: 'Three, darker' })
      expect(comments.draft).toBeNull()
      expect(comments.active).toBe(th.id)
    })
  })

  it('answers comments on answers one at a time: a second waits its turn instead of failing', async () => {
    const { app } = await setup()
    await app.runWithContext(async () => {
      const comments = useSetupCommentsStore()
      const running: string[] = []
      let most = 0
      const ends: (() => void)[] = []
      comments.answer = (th) =>
        new Promise((r) => {
          running.push(th.id)
          most = Math.max(most, running.length)
          ends.push(() => {
            running.splice(running.indexOf(th.id), 1)
            r({ text: 'Done.' })
          })
        })
      comments.start({ kind: 'question', q: 'logline' })
      const first = comments.send('Shorter', 'Me')
      comments.start({ kind: 'question', q: 'plot', row: 0, text: 'One' })
      const second = comments.send('Darker', 'Me')
      await flushPromises()
      expect(running).toHaveLength(1)
      ends.shift()!()
      await first
      await flushPromises()
      expect(running).toHaveLength(1)
      ends.shift()!()
      await second
      expect(most).toBe(1)
      expect(comments.threads.map((x) => x.turns.at(-1)!.text)).toEqual(['Done.', 'Done.'])
    })
  })

  it('gives the focus back to what opened a comment when it is cancelled', async () => {
    const { app } = await setup()
    await app.runWithContext(async () => {
      const comments = useSetupCommentsStore()
      const button = document.createElement('button')
      document.body.append(button)
      button.focus()
      comments.start({ kind: 'question', q: 'logline' })
      ;(document.activeElement as HTMLElement).blur()
      comments.cancel()
      expect(document.activeElement).toBe(button)
      button.remove()
    })
  })

  it('takes one comment on the outline at a time, and Undo only while the outline is as it was left', async () => {
    const { app } = await setup()
    await app.runWithContext(async () => {
      const comments = useSetupCommentsStore()
      let answered!: () => void
      let ok = true
      comments.answer = (_th, _text) =>
        new Promise((r) => {
          answered = () => r({ text: 'Done.', undo: () => {}, undoable: () => ok })
        })
      comments.start({ kind: 'outline', chapter: 'a' })
      const first = comments.send('Merge it', 'Me')
      expect(comments.outlineBusy).toBe(true)
      // A second comment on the outline waits: not sent, no thread for it.
      comments.start({ kind: 'outline', chapter: 'b' })
      await comments.send('Rename it', 'Me')
      expect(comments.threads).toHaveLength(1)
      answered()
      await first
      expect(comments.outlineBusy).toBe(false)
      const th = comments.threads[0]!
      expect(comments.canUndo(th)).toBe(true)
      // The outline moved on since: no Undo, and pressing it changes nothing.
      ok = false
      expect(comments.canUndo(comments.threads[0]!)).toBe(false)
      await comments.undo(th.id)
      expect(comments.threads[0]!.undone).toBe(false)
    })
  })
})
