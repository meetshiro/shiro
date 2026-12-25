import { readdir, readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'
import {
  activeProcess,
  builtinProcesses,
  markStep,
  nextStep,
  openStep,
  processesFor,
  processState,
  startProcess,
  stepState,
  stopProcess,
  Vault,
} from '../src'
import { BUILTIN_PROCESS_FILES } from '../src/processes/builtin-processes'
import { MemoryFs } from '../src/vault/fs'

const book = (fiction = true) =>
  Vault.create(new MemoryFs(), {
    title: 'Tides',
    language: 'en',
    book: { fiction },
    starter: { chapter: 'One', scene: 'First' },
  })

describe('processes', () => {
  it('bundles every file in packages/core/processes, each one readable', async () => {
    const root = new URL('../processes/', import.meta.url)
    const files: Record<string, string> = {}
    for (const f of await readdir(root))
      if (f.endsWith('.md')) files[f] = await readFile(new URL(f, root), 'utf8')
    expect(BUILTIN_PROCESS_FILES).toEqual(files)
    for (const lang of ['en', 'fr'] as const)
      expect(
        builtinProcesses(lang)
          .map((p) => p.id)
          .sort(),
      ).toEqual(['book-proposal', 'first-draft-month', 'snowflake'])
    expect(builtinProcesses('fr').find((p) => p.id === 'snowflake')!.name).toBe('Méthode du flocon')
  })

  it('offers the processes that suit the book', async () => {
    expect(processesFor(await book()).map((p) => p.id)).toEqual(['snowflake', 'first-draft-month'])
    expect(processesFor(await book(false)).map((p) => p.id)).toEqual([
      'first-draft-month',
      'book-proposal',
    ])
  })

  it('walks the steps: a note for each, done once it has the writer’s words', async () => {
    const v = await book()
    const def = builtinProcesses('en').find((p) => p.id === 'snowflake')!
    await startProcess(v, def)
    const a = activeProcess(v)!
    expect(nextStep(v, a.def, a.state)!.id).toBe('sentence')
    const n = (await openStep(v, def, def.steps[0]!))!
    expect(n.title).toBe('1. One sentence')
    expect(v.parentOf(n.id)!.title).toBe('Snowflake planning')
    // The prompt alone is no answer.
    expect(stepState(v, processState(v)!, def.steps[0]!)).toBe('todo')
    expect((await openStep(v, def, def.steps[0]!))!.id).toBe(n.id)
    await v.saveScene(n.id, 'A keeper loses the light and finds her sister.')
    expect(stepState(v, processState(v)!, def.steps[0]!)).toBe('done')
    await markStep(v, 'paragraph', 'skipped')
    expect(nextStep(v, def, processState(v)!)!.id).toBe('characters')
    await stopProcess(v)
    expect(activeProcess(v)).toBeNull()
    expect(v.node(n.id)).toBeDefined()
  })

  it('counts a manuscript step done at its words', async () => {
    const v = await book()
    const def = builtinProcesses('en').find((p) => p.id === 'first-draft-month')!
    await startProcess(v, def)
    const quarter = def.steps.find((s) => s.id === 'quarter')!
    expect(await openStep(v, def, quarter)).toBeNull()
    expect(stepState(v, processState(v)!, quarter)).toBe('todo')
    const scene = v.manuscript.children[0]!.children![0]!
    await v.saveScene(scene.id, 'word '.repeat(12500))
    expect(stepState(v, processState(v)!, quarter)).toBe('done')
  })
})
