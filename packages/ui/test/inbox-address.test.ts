import { CAPTURE_SOURCES } from '@shiro/core'
import { createPinia } from 'pinia'
import { createApp } from 'vue'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import { Cloud } from '../src/cloud/cloud'
import { withCloud } from '../src/cloud/backend'
import { messages } from '../src/i18n'
import { useAccountStore } from '../src/stores/account'
import { memorySecrets, server } from './cloud-server'

// Email to Inbox (Settings › Profile): the writer's private address, as the account store holds it.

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
  const app = createApp({})
  app.provide(BackendKey, withCloud(new MemoryBackend({ projects: {} }), cloud))
  app.use(createPinia())
  return { s, account: app.runWithContext(() => useAccountStore()) }
}

describe('Email to Inbox', () => {
  it('has no address until the writer asks, then shows it', async () => {
    const { account } = await setup()
    expect(account.inboxAddress).toBeUndefined()
    await account.loadInboxAddress()
    expect(account.inboxAddress).toBeNull()
    await account.makeInboxAddress()
    expect(account.inboxAddress).toBe('addr1@in.meetshiro.com')
    // Read again, as another device would.
    await account.loadInboxAddress()
    expect(account.inboxAddress).toBe('addr1@in.meetshiro.com')
  })

  it('replaces the address with a new one, and turns it off', async () => {
    const { s, account } = await setup()
    await account.makeInboxAddress()
    await account.makeInboxAddress()
    expect(account.inboxAddress).toBe('addr2@in.meetshiro.com')
    await account.removeInboxAddress()
    expect(account.inboxAddress).toBeNull()
    expect(s.mail.address).toBeNull()
    expect(s.calls.filter((c) => c.endsWith('/inbox/address'))).toEqual([
      'POST /inbox/address',
      'POST /inbox/address',
      'DELETE /inbox/address',
    ])
  })

  it('stays unknown where Shiro Cloud takes no mail, so Settings shows nothing', async () => {
    const { s, account } = await setup()
    s.mail.on = false
    await account.loadInboxAddress()
    expect(account.inboxAddress).toBeUndefined()
  })

  it('names every source an item can come from, in English and French', () => {
    for (const lang of ['en', 'fr'] as const) {
      const labels = (messages[lang] as { inbox: { source: Record<string, string> } }).inbox.source
      expect(Object.keys(labels).sort(), lang).toEqual([...CAPTURE_SOURCES].sort())
    }
    expect(messages.en.inbox.source.email).toBe('Email')
    expect(messages.fr.inbox.source.email).toBe('E-mail')
  })
})
