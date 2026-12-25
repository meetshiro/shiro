import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ShaderBuilds } from '../src/focus/shaderBuilds'

type Rec = { currentProgram?: { isReady(): boolean } }

/**
 * A renderer that builds shaders the way three.js 0.170 does (WebGLRenderer.compileAsync and
 * WebGLProperties): a timer checks every 10 ms whether each material's program is ready through
 * the renderer's record of the material, a missing record reads as an empty one, and dispose
 * empties every record.
 */
class Renderer {
  private records = new WeakMap<object, Rec>()
  constructor(private buildMs: number) {}
  private get(m: object): Rec {
    let r = this.records.get(m)
    if (!r) this.records.set(m, (r = {}))
    return r
  }
  compileAsync(material: object): Promise<unknown> {
    const start = Date.now()
    this.get(material).currentProgram = { isReady: () => Date.now() - start >= this.buildMs }
    const waiting = new Set([material])
    return new Promise((resolve) => {
      const check = () => {
        for (const m of waiting) if (this.get(m).currentProgram!.isReady()) waiting.delete(m)
        if (!waiting.size) return resolve(material)
        setTimeout(check, 10)
      }
      setTimeout(check, 10)
    })
  }
  dispose() {
    this.records = new WeakMap()
  }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('a scene left while its shaders build', () => {
  it('throws from three.js when the renderer goes at once (the crash report)', async () => {
    const r = new Renderer(50)
    void r.compileAsync({})
    r.dispose()
    await expect(vi.advanceTimersByTimeAsync(100)).rejects.toThrow("reading 'isReady'")
  })

  it('is let go only once the running build has ended', async () => {
    const r = new Renderer(50)
    const builds = new ShaderBuilds()
    void builds.wait(r.compileAsync({}), 6000)
    const release = vi.fn(() => r.dispose())
    builds.whenIdle(release)
    expect(release).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(30)
    expect(release).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(100)
    expect(release).toHaveBeenCalledOnce()
  })

  it('still waits for a build that outlasted the wait', async () => {
    const r = new Renderer(10_000)
    const builds = new ShaderBuilds()
    const waited = vi.fn()
    void builds.wait(r.compileAsync({}), 6000).then(waited)
    await vi.advanceTimersByTimeAsync(6000)
    expect(waited).toHaveBeenCalledOnce()
    const release = vi.fn(() => r.dispose())
    builds.whenIdle(release)
    await vi.advanceTimersByTimeAsync(3000)
    expect(release).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(2000)
    expect(release).toHaveBeenCalledOnce()
  })

  it('goes at once when no build runs', () => {
    const release = vi.fn()
    new ShaderBuilds().whenIdle(release)
    expect(release).toHaveBeenCalledOnce()
  })

  it('is how the Far waters scene waits for its builds and goes', () => {
    const src = readFileSync(resolve(__dirname, '../src/focus/farWatersScene.ts'), 'utf8')
    expect(src).toMatch(/this\.builds\.wait\(/)
    expect(src).toMatch(/this\.builds\.whenIdle\(\(\) => this\.release\(\)\)/)
    expect(src.match(/compileAsync\(/g)?.length).toBe(src.match(/await built\(/g)?.length)
  })
})
