import { describe, expect, it } from 'vitest'
import { analysisPrompt, builtinAction, jobOf } from '../src'
import { makeBook, sceneId } from './helpers'

// Story analysis reads scene after scene: what does not change with the scene comes first, so the
// provider reads it from its cache, and the scene comes last.
describe('story analysis prompts', () => {
  it('start the same way for every scene and end on the scene', async () => {
    const b = await makeBook()
    const ids = ['The Harbour', 'The Wheelhouse'].map((t) => sceneId(b, t))
    const jobs = (id: string) =>
      ['scene-info', 'beat-places'].map((a) => jobOf(b, builtinAction(a), id))
    await b.vault.updateMeta(ids[0]!, { beats: ['Mara arrives'] })
    await b.vault.updateMeta(ids[1]!, { beats: ['The light goes out'] })
    const [one, two] = ids.map((id) => analysisPrompt(b, id, jobs(id)))
    expect(one!.system).toEqual(two!.system)
    expect(one!.system.at(-1)!.stable).toBe(true)
    // The analyzer that reads the scene's beats stays with the scene, after the shared part.
    expect(JSON.stringify(one!.system)).not.toContain('Mara arrives')
    expect(one!.text).toContain('Mara arrives')
    expect(one!.text).toMatch(/## Scene\n\n[\s\S]+$/)
    expect(one!.text.indexOf('Mara arrives')).toBeLessThan(one!.text.indexOf('## Scene'))
  })
})
