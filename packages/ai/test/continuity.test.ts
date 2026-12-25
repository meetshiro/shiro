import { describe, expect, it } from 'vitest'
import {
  checkContinuity,
  HOSTED_MODELS,
  projectCard,
  runTool,
  ScriptedAdapter,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

describe('continuity across books', () => {
  it('keeps findings that quote the book and links both passages', async () => {
    const b = await makeBook()
    b.earlier = [{ book: 0, title: 'Prequel', summary: 'Mara loses the ferry to Rousse.' }]
    const harbour = sceneId(b, 'The Harbour')
    const wheel = sceneId(b, 'The Wheelhouse')
    const a = new ScriptedAdapter([
      {
        text: JSON.stringify({
          findings: [
            {
              message: 'Rousse is on the water while the ferry is gone from the harbour.',
              scene: wheel,
              quote: 'Rousse kept his eyes on the channel markers.',
              other_scene: harbour,
              other_quote: 'She looked everywhere for the ferry',
            },
            {
              message: 'Made up',
              scene: harbour,
              quote: 'Never written.',
              other_scene: '',
              other_quote: '',
            },
          ],
        }),
      },
    ])
    const f = (await checkContinuity(handle(a), b))!
    expect(f).toHaveLength(1)
    expect(f[0]!.passages.map((p) => p.title)).toEqual(['The Wheelhouse', 'The Harbour'])
    const prompt = JSON.stringify(a.requests[0]!.messages)
    expect(prompt).toContain('Mara loses the ferry to Rousse.')
    expect(prompt).toContain('Mara Vey (character')
  })

  it('always reads the scenes it checks, however late in a long book', async () => {
    const b = await makeBook()
    const v = b.vault
    // Twelve chapters of 8,000 characters: more than one pass can read.
    const filler = 'The tide came in and the tide went out. '.repeat(200)
    let late = ''
    for (let n = 2; n <= 13; n++) {
      const ch = await v.createFolder(v.manuscript.id, `Chapter ${n}`)
      const s = await v.createScene(ch.id, `Scene ${n}`)
      await v.saveScene(s.id, `${filler}\n\nMarker ${n}.`, {})
      late = s.id
    }
    const empty = () => ({ text: JSON.stringify({ findings: [] }) })

    // A run on the last chapter reads it, with the scenes just before it as context.
    const one = new ScriptedAdapter([empty()])
    expect(await checkContinuity(handle(one), b, undefined, [late])).toEqual([])
    expect(one.requests).toHaveLength(1)
    const prompt = JSON.stringify(one.requests[0]!.messages)
    expect(prompt).toContain('Marker 13.')
    expect(prompt).toContain('Marker 12.')
    expect(prompt).toContain(`Check only these scenes: ${late}.`)

    // A run on the whole book reads every scene, in several passes.
    const all = new ScriptedAdapter([empty(), empty(), empty()])
    expect(await checkContinuity(handle(all), b)).toEqual([])
    expect(all.requests.length).toBeGreaterThan(1)
    const read = all.requests.map((r) => JSON.stringify(r.messages)).join('')
    for (let n = 2; n <= 13; n++) expect(read).toContain(`Marker ${n}.`)
  })

  it('tells Shiro about earlier books', async () => {
    const b = await makeBook()
    b.earlier = [{ book: 1, title: 'The Drowned Bell', summary: 'The bell is found.' }]
    expect(projectCard(b)).toContain('Book 1, "The Drowned Bell": The bell is found.')
  })

  it('the check tool reports a character in two places', async () => {
    const b = await makeBook()
    const r = await runTool('check', { what: 'continuity' }, { book: b } as never)
    expect(JSON.stringify(r)).toContain(
      'Mara Vey is in Port Laurent (The Harbour) and Open water (The Wheelhouse) at Day 1, dusk.',
    )
  })
})
