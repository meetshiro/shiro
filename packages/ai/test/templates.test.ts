import { describe, expect, it } from 'vitest'
import { textOf, variableGetter } from '../src'
import { makeBook, sceneId } from './helpers'

// Prompts a template left in a scene (docs/templates) are the writer's questions: the AI never
// reads them as the manuscript.
describe('prompts and the AI', () => {
  it('reads a scene without its prompts', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.saveScene(id, 'Mara waited.\n\n%%? Who arrives late?%%\n\nThe ferry was gone.\n')
    expect(textOf(b, id)).toBe('Mara waited.\n\nThe ferry was gone.\n')
    const get = variableGetter({
      book: b,
      place: { scene: id },
      locale: 'en',
    } as Parameters<typeof variableGetter>[0])
    expect(get('scene')).not.toContain('Who arrives late')
    expect(get('scene')).toContain('The ferry was gone.')
  })
})
