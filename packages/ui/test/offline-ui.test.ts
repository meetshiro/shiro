import { Vault } from '@shiro/core'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import { withCloud } from '../src/cloud/backend'
import { Cloud } from '../src/cloud/cloud'
import OfflinePage from '../src/components/settings/OfflinePage.vue'
import SyncDot from '../src/components/shell/SyncDot.vue'
import { createShiroI18n } from '../src/i18n'
import { agoLabel, useOfflineStore } from '../src/stores/offline'
import { useWorkspaceStore } from '../src/stores/workspace'
import { memorySecrets, server } from './cloud-server'

const about = { title: 'Low Water', type: 'novel', language: 'en' } as const

async function setup() {
  const s = server()
  const cloud = new Cloud({
    device: 'Test',
    fetch: s.fetch,
    persist: false,
    secrets: memorySecrets(),
    provider: s.provider,
  })
  await cloud.signIn('email', { email: 'ines@example.com', locale: 'en' }, undefined, 1)
  const backend = Object.assign(withCloud(new MemoryBackend({ projects: {} }), cloud), {
    opensOffline: true,
  })
  const pinia = createPinia()
  const app = createApp({})
  app.provide(BackendKey, backend)
  app.use(pinia)
  const offline = app.runWithContext(() => useOfflineStore())
  const workspace = app.runWithContext(() => useWorkspaceStore())
  const plugins = [pinia, createShiroI18n('en')]
  const mountIt = <T>(c: T, props?: Record<string, unknown>) =>
    mount(c as never, {
      props: props as never,
      attachTo: document.body,
      global: { plugins, provide: { [BackendKey]: backend } },
    })
  return { s, cloud, backend, offline, workspace, mountIt }
}

describe('offline, as the writer sees it', () => {
  beforeEach(() => {
    localStorage.clear()
    document.body.innerHTML = ''
  })

  it('tells a cloud book not on this device from one that is, only while offline', async () => {
    const { cloud, offline } = await setup()
    const here = await cloud.create(about)
    await Vault.create(await cloud.fs(here), about)
    const far = await cloud.create({ ...about, title: 'Far Shore' })
    expect(offline.far({ id: far, storage: 'cloud' })).toBe(false)
    cloud.setOfflineMode(true)
    expect(offline.online).toBe(false)
    expect(offline.far({ id: far, storage: 'cloud' })).toBe(true)
    expect(offline.far({ id: here, storage: 'cloud' })).toBe(false)
    expect(offline.far({ id: 'x', storage: 'local' })).toBe(false)
  })

  it('shows the sync dot hollow while changes wait, and the sheet says what and since when', async () => {
    const { cloud, mountIt } = await setup()
    const id = await cloud.create(about)
    const v = await Vault.create(await cloud.fs(id), about)
    const dot = mountIt(SyncDot, { projectId: id })
    cloud.setOfflineMode(true)
    await v.saveScene((await v.createScene(v.manuscript.id, 'Arrival')).id, 'On the ferry.')
    await flushPromises()
    expect(dot.find('[data-testid="sync-dot"]').attributes('data-state')).toBe('offline')
    await dot.find('[data-testid="sync-dot"]').trigger('click')
    const sheet = document.querySelector('[data-testid="sync-sheet"]')!
    expect(sheet.textContent).toContain('You’re offline'.replace('’', "'"))
    expect(document.querySelector('[data-testid="sync-waiting"]')!.textContent).toMatch(
      /1 scene\s*since just now/,
    )
    expect(sheet.textContent).toContain('Sends by itself')
    dot.unmount()
  })

  it('lists cloud books on Settings › Offline, with Download for one not here', async () => {
    const { cloud, workspace, mountIt } = await setup()
    const here = await cloud.create(about)
    await Vault.create(await cloud.fs(here), about)
    await cloud.create({ ...about, title: 'Far Shore' })
    await workspace.refresh()
    const page = mountIt(OfflinePage)
    await flushPromises()
    const rows = page.findAll('[data-book]')
    expect(rows.map((r) => r.find('b').text())).toEqual(['Low Water', 'Far Shore'])
    expect(rows[0]!.text()).toContain('On this device')
    expect(rows[1]!.text()).toContain('Not on this device')
    expect(rows[1]!.find('[data-testid="offline-download"]').text()).toBe('Download')
    await page.find('[data-testid="offline-files-always"]').trigger('click')
    expect(cloud.state.filesOver).toBe('always')
    page.unmount()
  })

  it('says when, in words', () => {
    const now = Date.parse('2026-12-29T10:00:00Z')
    expect(agoLabel(now - 20_000, 'en', 'just now', now)).toBe('just now')
    expect(agoLabel(now - 12 * 60_000, 'en', 'just now', now)).toBe('12 min. ago')
    expect(agoLabel(now - 3 * 3600_000, 'en', 'just now', now)).toBe('3 hr. ago')
    expect(agoLabel(now - 26 * 3600_000, 'en', 'just now', now)).toBe('yesterday')
  })
})
