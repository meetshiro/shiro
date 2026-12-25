import {
  bookCopy,
  MemoryFs,
  newPenName,
  readPublish,
  sha256,
  Vault,
  type Account,
  type PenName,
} from '@shiro/core'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick, reactive } from 'vue'
import { BackendKey, type Backend } from '../src/backend/types'
import { usePenNamesStore } from '../src/stores/pennames'

// A 1×1 PNG.
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
)

function fakeCloud(account: Partial<Account> | null, reachable = true) {
  const state = reactive({ account: account as Account | null })
  const sent: PenName[][] = []
  const photos = new Map<string, Uint8Array>()
  const cloud = {
    state,
    get signedIn() {
      return !!state.account
    },
    reachable,
    isCloud: () => false,
    setPenName: vi.fn(),
    updateAccount: vi.fn(async (patch: { penNames?: PenName[] }) => {
      if (!cloud.reachable) throw new Error('offline')
      sent.push(patch.penNames!)
      state.account = { ...state.account!, penNames: patch.penNames }
      return state.account
    }),
    api: {
      putPenNamePhoto: vi.fn(async (hash: string, data: Uint8Array) => {
        photos.set(hash, data)
      }),
      penNamePhoto: vi.fn(async (hash: string) => photos.get(hash) ?? null),
    },
  }
  return { cloud, sent, photos }
}

function storeWith(cloud: unknown) {
  const app = createApp({})
  app.provide(BackendKey, { cloud } as unknown as Backend)
  const pinia = createPinia()
  app.use(pinia)
  setActivePinia(pinia)
  return app.runWithContext(() => usePenNamesStore())
}

const flush = async () => {
  for (let i = 0; i < 8; i++) {
    await nextTick()
    await new Promise((r) => setTimeout(r, 0))
  }
}

describe('pen names kept and synced', () => {
  beforeEach(() => localStorage.clear())

  it('keeps pen names on this device, and each change raises its rev', () => {
    const s = storeWith(undefined)
    const p = s.create('Mara Vell')
    s.update(p.id, { sortName: 'Vell, Mara', bio: { en: 'By the sea.' } })
    expect(s.get(p.id)).toMatchObject({ name: 'Mara Vell', sortName: 'Vell, Mara', rev: 2 })
    // The same values again change nothing.
    s.update(p.id, { sortName: 'Vell, Mara' })
    expect(s.get(p.id)!.rev).toBe(2)
    const again = storeWith(undefined)
    expect(again.list.map((x) => x.name)).toEqual(['Mara Vell'])
    again.remove(p.id)
    expect(storeWith(undefined).list).toEqual([])
  })

  it('sends a device’s pen names up when the account has none, then its photos', async () => {
    const s0 = storeWith(undefined)
    const p = s0.create('Mara Vell')
    expect(await s0.setPhoto(p.id, PNG)).toBeNull()
    const hash = s0.get(p.id)!.photo!.hash
    expect(hash).toBe(await sha256(PNG))
    const { cloud, sent, photos } = fakeCloud({ id: 'u' })
    storeWith(cloud)
    await flush()
    expect(sent.at(-1)!.map((x) => x.name)).toEqual(['Mara Vell'])
    expect(photos.get(hash)).toEqual(PNG)
  })

  it('takes the account’s list at sign-in, and fetches photos it lacks', async () => {
    const theirs = { ...newPenName('J. K. Ashdown'), rev: 3 }
    const hash = await sha256(PNG)
    theirs.photo = { hash, type: 'image/png', width: 1, height: 1 }
    const { cloud, photos } = fakeCloud({ id: 'u', penNames: [theirs] })
    photos.set(hash, PNG)
    const s = storeWith(cloud)
    await flush()
    expect(s.list.map((x) => x.name)).toEqual(['J. K. Ashdown'])
    expect(await s.photoBytes(hash)).toEqual(PNG)
    // Kept on the device now.
    cloud.api.penNamePhoto.mockClear()
    expect(await storeWith(undefined).photoBytes(hash)).toEqual(PNG)
  })

  it('keeps changes made offline and sends them once Shiro Cloud is reached', async () => {
    const { cloud, sent } = fakeCloud({ id: 'u', penNames: [] }, false)
    const s = storeWith(cloud)
    await flush()
    s.create('Offline Name')
    await flush()
    expect(sent).toEqual([])
    cloud.reachable = true
    // The next read of the account sends what waited.
    cloud.state.account = { ...cloud.state.account!, penNames: [] }
    await flush()
    expect(sent.at(-1)!.map((x) => x.name)).toEqual(['Offline Name'])
  })

  it('refuses a picture that is not a JPEG or PNG', async () => {
    const s = storeWith(undefined)
    const p = s.create('A')
    expect(await s.setPhoto(p.id, new TextEncoder().encode('GIF89a nope'))).toBe('type')
    expect(s.get(p.id)!.photo).toBeUndefined()
  })
})

describe('a book’s copy of its pen name', () => {
  beforeEach(() => localStorage.clear())

  it('writes the copy and the photo, and removes the old photo on a change', async () => {
    const s = storeWith(undefined)
    const v = await Vault.create(new MemoryFs(), { title: 'T', type: 'novel', language: 'en' })
    const p = s.create('Mara Vell')
    await s.setPhoto(p.id, PNG)
    await s.applyTo(v, s.get(p.id)!, true)
    const pub = readPublish(v.project)
    expect(pub.penName).toEqual(bookCopy(s.get(p.id)!))
    expect(pub.penNameOwn).toBe(true)
    expect(await v.fs.readBytes('assets/author.png')).toEqual(PNG)

    // Another pen name, without a photo: the old file goes.
    const q = s.create('J. K. Ashdown')
    await s.applyTo(v, q, false)
    expect(readPublish(v.project).penName!.name).toBe('J. K. Ashdown')
    expect(readPublish(v.project).penNameOwn).toBeUndefined()
    expect(await v.fs.exists('assets/author.png')).toBe(false)
  })
})
