import { adaptationOf, adaptedFromOf, MemoryFs, readFrom, Vault } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  BUILTIN_SKILLS,
  DEFAULT_GUARDS,
  newChangeSet,
  runTool,
  type ScriptProjects,
  type ToolCtx,
} from '../src'
import { makeBook, sceneId } from './helpers'

type B = Awaited<ReturnType<typeof makeBook>>

function shelf() {
  const made: Vault[] = []
  const scripts: ScriptProjects = {
    open: async (id) => made.find((v) => v.project.id === id) ?? null,
    async create(o) {
      const v = await Vault.create(new MemoryFs(), {
        title: o.title,
        type: 'novel',
        language: o.language,
        format: o.format,
      } as Parameters<typeof Vault.create>[1])
      made.push(v)
      return { vault: v, shared: true }
    },
  }
  return { made, scripts }
}

const ctx = (b: B, scripts?: ScriptProjects, approved: ToolCtx['approved'] = []): ToolCtx => ({
  book: b,
  mode: 'auto',
  changes: newChangeSet('t', 'm'),
  guards: DEFAULT_GUARDS,
  skills: BUILTIN_SKILLS,
  loaded: [],
  approved,
  ...(scripts ? { scripts } : {}),
})

const SCENE = `EXT. HARBOUR - DUSK

Rain. MARA runs along the quay. No ferry.

JOSS
You're late.
`

describe('adapt', () => {
  it('briefs a chapter with its prose and the closeness', async () => {
    const b = await makeBook()
    const r = await runTool(
      'adapt',
      { action: 'brief', source: 'Chapter 1', closeness: 'faithful' },
      ctx(b),
    )
    expect(r.isError).toBeFalsy()
    expect(r.content).toContain('Faithful')
    expect(r.content).toContain('step outline')
    expect(r.content).toContain('Mara reached the harbour')
  })

  it('asks before making the script project, then links both sides', async () => {
    const b = await makeBook()
    const { made, scripts } = shelf()
    const input = { action: 'write', scene: 'The Harbour', fountain: SCENE }
    const first = await runTool('adapt', input, ctx(b, scripts))
    expect(made).toHaveLength(0)
    expect(String(first.content)).toContain('confirm')

    const r = await runTool('adapt', input, ctx(b, scripts, [{ tool: 'adapt', input }]))
    expect(r.isError).toBeFalsy()
    expect(made).toHaveLength(1)
    const script = made[0]!
    expect(adaptationOf(b.vault.project)?.project).toBe(script.project.id)
    expect(adaptedFromOf(script.project)?.project).toBe(b.vault.project.id)
    const n = script.scenes()[0]!
    expect(n.title).toBe('Harbour')
    expect(readFrom(n.meta)?.scene).toBe(sceneId(b, 'The Harbour'))
    expect(script.bodyOf(n.id)).toContain('JOSS')
  })

  it('in Manual, proposes replacing a script scene without changing it or the saved preference', async () => {
    const b = await makeBook()
    const { made, scripts } = shelf()
    const input = { action: 'write', scene: 'The Harbour', fountain: SCENE }
    await runTool('adapt', input, ctx(b, scripts, [{ tool: 'adapt', input }]))
    const script = made[0]!
    const scene = script.scenes()[0]!
    const before = await b.vault.fs.read('.shiro/project.json')
    const manual = { ...ctx(b, scripts), mode: 'manual' as const }
    const result = await runTool(
      'adapt',
      {
        action: 'write',
        scene: scene.id,
        fountain: 'EXT. HARBOUR - DAY\n\nEmpty.',
        closeness: 'free',
      },
      manual,
    )
    expect(result.isError).toBeFalsy()
    expect(manual.pause?.confirm?.tool).toBe('adapt')
    expect(script.bodyOf(scene.id)).toBe(SCENE)
    expect(await b.vault.fs.read('.shiro/project.json')).toBe(before)
  })

  it('outlines into steps, fills one, and reports a changed source', async () => {
    const b = await makeBook()
    const { made, scripts } = shelf()
    const outline = {
      action: 'outline',
      source: 'Chapter 1',
      steps: [
        {
          heading: 'EXT. HARBOUR - DUSK',
          summary: 'Mara misses the ferry.',
          from: ['The Harbour'],
        },
        { heading: 'INT. WHEELHOUSE - NIGHT', summary: 'Rousse steers.', from: ['The Wheelhouse'] },
      ],
    }
    await runTool('adapt', outline, ctx(b, scripts, [{ tool: 'adapt', input: outline }]))
    const script = made[0]!
    expect(script.scenes().map((n) => n.title)).toEqual(['Harbour', 'Wheelhouse'])
    expect(script.bodyOf(script.scenes()[0]!.id)).toBe('EXT. HARBOUR - DUSK\n')

    const w = await runTool(
      'adapt',
      { action: 'write', scene: 'Harbour', fountain: SCENE },
      ctx(b, scripts),
    )
    expect(w.isError).toBeFalsy()
    expect(script.bodyOf(script.scenes()[0]!.id)).toContain('No ferry')

    const quiet = await runTool('adapt', { action: 'status' }, ctx(b, scripts))
    expect(quiet.content).toContain('No source has changed')
    await b.vault.saveScene(sceneId(b, 'The Wheelhouse'), 'Rousse lost the channel markers.')
    const s = await runTool('adapt', { action: 'status' }, ctx(b, scripts))
    expect(s.content).toContain('Wheelhouse')
    expect(s.content).toContain('changed since')
  })

  it('says it needs the app without a host for projects', async () => {
    const b = await makeBook()
    const r = await runTool(
      'adapt',
      { action: 'write', scene: 'The Harbour', fountain: SCENE },
      ctx(b),
    )
    expect(r.isError).toBe(true)
  })

  it('counts a script: pages, cast and places', async () => {
    const b = await makeBook()
    const id = sceneId(b, 'The Harbour')
    await b.vault.saveScene(id, SCENE, { format: 'screenplay' })
    const r = await runTool('count', { what: 'script' }, ctx(b))
    expect(r.content).toContain('1 script scenes')
    expect(r.content).toContain('JOSS: 1 speeches')
    expect(r.content).toContain('HARBOUR (EXT)')
  })
})
