import { afterEach, describe, expect, it, vi } from 'vitest'

describe('carnetOn', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('is on when the env says nothing', async () => {
    vi.stubEnv('VITE_SHIRO_CARNET', undefined)
    expect((await import('../src/flags')).carnetOn).toBe(true)
  })

  it('is off with VITE_SHIRO_CARNET=off', async () => {
    vi.stubEnv('VITE_SHIRO_CARNET', 'off')
    expect((await import('../src/flags')).carnetOn).toBe(false)
  })
})
