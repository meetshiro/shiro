import { createMemoryHistory } from 'vue-router'
import { describe, expect, it } from 'vitest'
import { createShiroRouter } from '../src/router'

// Each route loads its view the first time, which takes a while on a cold run.
describe('settings over a book', { timeout: 30_000 }, () => {
  it('keeps the book’s place but not Extras open over it', async () => {
    const router = createShiroRouter(createMemoryHistory())
    await router.push('/p/sample/write?scope=book&extras=ai')
    await router.push({
      name: 'settings',
      params: { section: 'plugins' },
      query: { view: 'gallery' },
    })
    const at = router.currentRoute.value
    expect(at.name).toBe('lens-settings')
    expect(at.query).toEqual({ scope: 'book', view: 'gallery' })
  })

  it('opens Extras over You when the link asks for it', async () => {
    const router = createShiroRouter(createMemoryHistory())
    await router.push('/p/sample/write?extras=ai')
    await router.push({ name: 'settings', query: { extras: 'tools' } })
    expect(router.currentRoute.value.query).toEqual({ extras: 'tools' })
  })
})
