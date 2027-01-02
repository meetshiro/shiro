import { createPinia } from 'pinia'
import { createSceneEditor } from '@shiro/editor'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h } from 'vue'
import { BackendKey, type Backend } from '../src/backend/types'
import { useReadAloud } from '../src/composables/useReadAloud'
import type { NativeListenEvent, NativeReading } from '../src/native/types'

/** The iPhone's reader, by hand: what it was given, and what it says back. */
function shell() {
  const readings: NativeReading[] = []
  const calls: string[] = []
  let run: (e: NativeListenEvent) => void = () => {}
  return {
    readings,
    calls,
    say: async (e: object) => {
      run({ id: readings.at(-1)!.id, ...e } as NativeListenEvent)
      await new Promise((r) => requestAnimationFrame(() => r(null)))
    },
    listen: {
      voices: async () => [{ id: 'ava', name: 'Ava', lang: 'en-US' }],
      start: async (r: NativeReading) => void readings.push(r),
      pause: async () => void calls.push('pause'),
      stop: async () => void calls.push('stop'),
      on(h: typeof run) {
        run = h
        return () => {}
      },
    },
  }
}

const SCENES: Record<string, string[]> = {
  one: ['The ferry left. Mara stayed.', 'Nobody waved.'],
  two: ['Rain came at noon.'],
}

function reader() {
  const s = shell()
  let scene = 'one'
  const edit = (id: string) =>
    createSceneEditor({
      element: document.createElement('div'),
      markdown: SCENES[id]!.join('\n\n'),
      lang: 'en',
    })
  let editor = edit('one')
  let reading!: ReturnType<typeof useReadAloud>
  const opened: string[] = []
  const show = (id: string) => {
    scene = id
    editor = edit(id)
    reading.ready(editor)
  }
  mount(
    defineComponent({
      setup() {
        reading = useReadAloud({
          editor: () => editor,
          lang: () => 'en',
          scene: () => scene,
          first: () => 'one',
          next: () => (scene === 'one' ? 'two' : null),
          open: (id) => void opened.push(id),
          book: () => 'Low Water',
          title: () => 'The Ferry',
          after: () =>
            scene === 'one' ? [{ id: 'two', title: 'Noon', paragraphs: SCENES.two! }] : [],
          say: () => {},
          noVoice: () => '',
          mac: false,
        })
        return () => h('div')
      },
    }),
    {
      global: {
        plugins: [createPinia()],
        provide: { [BackendKey as symbol]: { native: { listen: s.listen } } as unknown as Backend },
      },
    },
  )
  reading.ready(editor)
  return { s, opened, show, reading: () => reading }
}

describe('read aloud by the iPhone', () => {
  it('hands over the chapter, later scenes too, each under its own title', async () => {
    const r = reader()
    await r.reading().read('chapter')
    const given = r.s.readings[0]!
    expect(given).toMatchObject({ book: 'Low Water', voice: 'ava', rate: 1 })
    expect(given.passages.filter((p) => p.text).map((p) => [p.scene, p.title, p.text])).toEqual([
      ['one', 'The Ferry', 'The ferry left.'],
      ['one', 'The Ferry', 'Mara stayed.'],
      ['one', 'The Ferry', 'Nobody waved.'],
      ['two', 'Noon', 'Rain came at noon.'],
    ])
  })

  it('opens the scene the voice went on into, without starting the voice again', async () => {
    const r = reader()
    await r.reading().read('chapter')
    const last = r.s.readings[0]!.passages.findIndex((p) => p.scene === 'two')
    await r.s.say({ kind: 'passage', index: last })
    expect(r.opened).toEqual(['two'])
    r.show('two')
    expect(r.reading().state.value).toBe('playing')
    expect(r.s.readings).toHaveLength(1)
    await r.s.say({ kind: 'ended' })
    expect(r.reading().state.value).toBe('idle')
  })

  it('follows a pause from the Lock Screen, and plays on from the same sentence', async () => {
    const r = reader()
    await r.reading().read('scene')
    await r.s.say({ kind: 'passage', index: 1 })
    await r.s.say({ kind: 'paused' })
    expect(r.reading().state.value).toBe('paused')
    await r.s.say({ kind: 'playing' })
    expect(r.reading().state.value).toBe('playing')
    r.reading().toggle()
    expect(r.s.calls.at(-1)).toBe('pause')
    r.reading().toggle()
    expect(r.s.readings.at(-1)!.passages[0]!.text).toBe('Mara stayed.')
  })

  it('takes no word from a reading that is over', async () => {
    const r = reader()
    await r.reading().read('scene')
    const old = r.s.readings[0]!.id
    r.reading().skip(1)
    await r.s.say({ id: old, kind: 'stopped' })
    expect(r.reading().state.value).toBe('playing')
  })
})
