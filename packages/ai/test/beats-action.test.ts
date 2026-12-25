import { describe, expect, it } from 'vitest'
import { builtinAction, previewAction } from '../src'
import { makeBook, sceneId } from './helpers'

// Plan beats (docs/start-with-ai, "Beats"): what the call is given to plan one scene.

async function bookWithChapters(language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') {
  const b = await makeBook(language)
  const v = b.vault
  await v.updateMeta(sceneId(b, 'The Wheelhouse'), {
    synopsis: 'Rousse steers through the storm.',
    beats: ['ZEBRA-ONE: the storm', 'ZEBRA-TWO: the channel'],
  })
  const two = await v.createFolder(v.manuscript.id, 'Chapter 2')
  const s = await v.createScene(two.id, 'The Quay', undefined, '', { synopsis: 'Joss waits.' })
  return { b, id: s.id }
}
const preview = (
  b: Awaited<ReturnType<typeof makeBook>>,
  scene: string,
  o: { guide?: string; words?: number } = {},
) =>
  previewAction({
    action: builtinAction('beats'),
    book: b,
    place: { scene },
    locale: 'en',
    skills: [],
    ...o,
  })

describe('Plan beats', () => {
  it('sees the beats the scene has, and keeps what the direction does not ask to change', async () => {
    const { b } = await bookWithChapters()
    const p = preview(b, sceneId(b, 'The Wheelhouse'), { guide: 'Make the second beat quieter' })
    const prompt = p.steps[0]!.prompt
    expect(prompt).toContain('Make the second beat quieter')
    expect(prompt).toContain('1. ZEBRA-ONE: the storm')
    expect(prompt).toContain('2. ZEBRA-TWO: the channel')
    expect(prompt).toContain('change only what the direction asks')
  })

  it('reads the whole outline and the beats of the scene before, the outline as a cached layer', async () => {
    const { b, id } = await bookWithChapters()
    await b.vault.updateMeta(sceneId(b, 'Empty'), { beats: ['ZEBRA-ONE: the storm'] })
    const p = preview(b, id)
    // The first scene of chapter 2 sees chapter 1, and the beats of the scene before it.
    expect(p.system).toContain('Rousse steers through the storm.')
    expect(p.system).toContain('Chapter 1:')
    expect(p.steps[0]!.prompt).toContain('The beats of the scene before:\n1. ZEBRA-ONE: the storm')
  })

  it('asks a short scene for few beats and a long one for no more than eight', async () => {
    const { b, id } = await bookWithChapters()
    expect(preview(b, id, { words: 500 }).steps[0]!.prompt).toContain(': 2 short beats')
    expect(preview(b, id, { words: 500 }).steps[0]!.prompt).toContain(
      'Words the scene aims for: 500',
    )
    expect(preview(b, id, { words: 1500 }).steps[0]!.prompt).toContain(': 6 short beats')
    expect(preview(b, id, { words: 4500 }).steps[0]!.prompt).toContain(': 8 short beats')
    expect(preview(b, id, { words: 300 }).steps[0]!.prompt).toContain(': 2 short beats')
    // No aim known: the usual four to eight.
    expect(preview(b, id).steps[0]!.prompt).toContain(': four to eight short beats')
  })

  it('plans key points in a non-fiction book', async () => {
    const { b, id } = await bookWithChapters('fr')
    expect(preview(b, id).steps[0]!.prompt).not.toContain('points clés')
    ;(b.vault.project as { fiction?: boolean }).fiction = false
    expect(preview(b, id).steps[0]!.prompt).toContain('les points clés de la section')
  })
})
