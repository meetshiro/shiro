import { CLOUD_FILE_MAX_BYTES, CloudError } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import { CloudBlobs, FileTooLargeError, KNOWN_FOR_MS, MemorySpool } from '../src/cloud/blobs'

const bytes = (s: string) => new TextEncoder().encode(s)

/** Shiro Cloud's file uploads, refusing what `refuse` says. */
function remote(refuse: (hash: string) => CloudError | null = () => null) {
  const stored = new Map<string, Uint8Array>()
  return {
    stored,
    get: async (h: string) => stored.get(h)!,
    put: async (h: string, d: Uint8Array) => {
      const e = refuse(h)
      if (e) throw e
      stored.set(h, d)
    },
  }
}

describe('files waiting to upload', () => {
  it('send a file again once Shiro Cloud may have freed it', async () => {
    let now = 0
    const r = remote()
    const b = new CloudBlobs(
      r,
      () => true,
      null,
      undefined,
      () => now,
    )
    expect(await b.has('h1')).toBe(false)
    await b.put('h1', bytes('map'))
    expect(await b.has('h1')).toBe(true)
    // A day on, the project may have let it go and Shiro Cloud freed it: writing it sends it.
    now = KNOWN_FOR_MS
    expect(await b.has('h1')).toBe(false)
    // Another device reads it from Shiro Cloud, so it is there.
    const c = new CloudBlobs(
      r,
      () => true,
      null,
      undefined,
      () => now,
    )
    await c.get('h1')
    expect(await c.has('h1')).toBe(true)
  })

  it('are sent again when Shiro Cloud asks for files it lacks and this device has', async () => {
    const r = remote()
    const b = new CloudBlobs(r, () => true, new MemorySpool())
    await b.put('h1', bytes('map'))
    // Shiro Cloud lost it (or never kept it after a move made offline).
    r.stored.delete('h1')
    expect(await b.offer(['h1', 'h2'])).toBe(1)
    expect(r.stored.get('h1')).toEqual(bytes('map'))
    expect(b.waiting).toBe(0)
  })

  it('are kept on the device until uploaded, and go up after a restart', async () => {
    const spool = new MemorySpool()
    let online = false
    const r = remote()
    const a = new CloudBlobs(r, () => online, spool)
    await a.put('h1', bytes('map'))
    expect(a.waiting).toBe(1)
    expect([...spool.items.keys()]).toEqual(['h1'])

    // The app closed before it went; the next session finds it and sends it.
    online = true
    const b = new CloudBlobs(r, () => online, spool)
    expect(await b.has('h1')).toBe(true)
    await b.flush()
    expect(r.stored.has('h1')).toBe(true)
    expect(b.waiting).toBe(0)
    expect(spool.items.size).toBe(0)
  })

  it('stop when the storage is full, and say so, until there is room', async () => {
    let full = true
    const r = remote(() => (full ? new CloudError(413, 'storage', 'Cloud storage is full') : null))
    const b = new CloudBlobs(r, () => true, new MemorySpool())
    await b.put('h1', bytes('a'))
    await b.put('h2', bytes('b'))
    expect(b.problem).toBe('full')
    expect(b.waiting).toBe(2)
    full = false
    await b.flush()
    expect(b.problem).toBeNull()
    expect(b.waiting).toBe(0)
  })

  it('keep a file the server refuses for its size on the device, so the others still upload', async () => {
    const r = remote((h) => (h === 'big' ? new CloudError(413, 'too_large', 'Too large') : null))
    const spool = new MemorySpool()
    const b = new CloudBlobs(r, () => true, spool)
    await b.put('big', bytes('x'))
    await b.put('small', bytes('y'))
    expect(b.refused).toBe(1)
    expect(r.stored.has('small')).toBe(true)
    // Never dropped while it may be the only copy.
    expect(b.waiting).toBe(1)
    expect(spool.items.has('big')).toBe(true)
  })

  it('refuse a file too large before the project points to it', async () => {
    const b = new CloudBlobs(remote(), () => true)
    const huge = { byteLength: CLOUD_FILE_MAX_BYTES + 1 } as Uint8Array
    await expect(b.put('huge', huge)).rejects.toBeInstanceOf(FileTooLargeError)
    expect(b.waiting).toBe(0)
  })

  it('stop and say so when the project is gone for this account, keeping the files', async () => {
    const r = remote(() => new CloudError(403, 'forbidden', 'Not your project'))
    const b = new CloudBlobs(r, () => true, new MemorySpool())
    await b.put('a', bytes('x'))
    expect(b.problem).toBe('gone')
    expect(b.waiting).toBe(1)
  })

  it('wait when the server cannot be reached, and are forgotten with the project', async () => {
    const r = remote(() => new CloudError(0, 'network', 'Offline'))
    const spool = new MemorySpool()
    const b = new CloudBlobs(r, () => true, spool)
    await b.put('h1', bytes('a'))
    expect(b.waiting).toBe(1)
    expect(b.problem).toBeNull()
    await b.discard()
    expect(b.waiting).toBe(0)
    expect(spool.items.size).toBe(0)
  })
})

describe('closing with files waiting', () => {
  it('counts as unkept only what no device copy holds', async () => {
    const r = remote()
    // Offline: the file waits.
    const kept = new CloudBlobs(r, () => false, new MemorySpool())
    const bare = new CloudBlobs(r, () => false, null)
    await kept.put('h1', bytes('map'))
    await bare.put('h1', bytes('map'))
    expect(kept.waiting).toBe(1)
    expect(kept.unkept).toBe(0)
    expect(bare.unkept).toBe(1)
  })
})
