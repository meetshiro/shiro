import { describe, expect, it } from 'vitest'
import { run, VERSION } from '../src/run'

function capture() {
  const out: string[] = []
  const err: string[] = []
  return { io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) }, out, err }
}

describe('shiro cli', () => {
  it('prints the version', async () => {
    const c = capture()
    expect(await run(['--version'], c.io)).toBe(0)
    expect(c.out).toEqual([VERSION])
  })

  it('rejects unknown commands with exit code 2', async () => {
    const c = capture()
    expect(await run(['nope'], c.io)).toBe(2)
    expect(c.err[0]).toContain('Unknown command')
  })
})
