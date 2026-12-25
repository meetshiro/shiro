import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import {
  accountKeyFrom,
  accountKeyId,
  accountProof,
  E2ECardMismatchError,
  newProofSalt,
  unwrapBookKey,
  wrapBookKey,
  bookKeysFromRaw,
  DocCipher,
  e2eCheckpointUpto,
  e2eFromB64,
  E2EOpenError,
  looksLikeE2EFile,
  looksLikeE2EUpdate,
  newAccountKey,
  newBookKey,
  newRecoveryCode,
  openBookKey,
  openCard,
  openFile,
  passphraseBits,
  passphraseStrength,
  passphraseWrapIsCurrent,
  passwordStrength,
  proofVerifier,
  pushFrame,
  readFrame,
  readRecoveryCode,
  sealCard,
  sealedFileSize,
  sealFile,
  sha256,
  storageId,
  unwrapWithPassphrase,
  unwrapWithRecoveryCode,
  updateFrame,
  wrapWithPassphrase,
  wrapWithRecoveryCode,
} from '../src'

// The least a wrap may cost keeps the tests quick; the wrap carries what it cost.
const CHEAP = { memory: 19, passes: 2 }
const text = (s: string) => new TextEncoder().encode(s)
const contains = (hay: Uint8Array, needle: string) => Buffer.from(hay).includes(Buffer.from(needle))

describe('End-to-end encryption: keys', () => {
  it('a recovery code is 24 characters in six groups, and survives being typed loosely', () => {
    const code = newRecoveryCode()
    expect(code).toMatch(/^([0-9A-HJKMNP-TV-Z]{4}-){5}[0-9A-HJKMNP-TV-Z]{4}$/)
    expect(readRecoveryCode(code.toLowerCase().replace(/-/g, ' '))).toBe(code)
    expect(readRecoveryCode('7KQM-2XHD-9TRW-4NPA-C6VE-B3JY')).toBe('7KQM-2XHD-9TRW-4NPA-C6VE-B3JY')
    // The letters people confuse are read as the digits they stand for.
    expect(readRecoveryCode('OIL0-0000-0000-0000-0000-0000')).toBe('0110-0000-0000-0000-0000-0000')
    expect(readRecoveryCode('too short')).toBeNull()
    expect(readRecoveryCode('UUUU-0000-0000-0000-0000-0000')).toBeNull()
    expect(newRecoveryCode()).not.toBe(code)
  })

  it('the account key opens with the passphrase or the recovery code, and nothing else', async () => {
    const account = await newAccountKey()
    const code = newRecoveryCode()
    const byPass = await wrapWithPassphrase(account.raw, 'correct horse battery staple', CHEAP)
    const byCode = await wrapWithRecoveryCode(account.raw, code)
    expect(contains(byPass, 'correct horse')).toBe(false)
    expect(await unwrapWithPassphrase(byPass, 'correct horse battery staple')).toEqual(account.raw)
    expect(await unwrapWithRecoveryCode(byCode, code.toLowerCase())).toEqual(account.raw)
    await expect(unwrapWithPassphrase(byPass, 'wrong horse battery staple')).rejects.toBeInstanceOf(
      E2EOpenError,
    )
    await expect(unwrapWithRecoveryCode(byCode, newRecoveryCode())).rejects.toBeInstanceOf(
      E2EOpenError,
    )
    // One wrap never opens as the other kind.
    await expect(unwrapWithPassphrase(byCode, code)).rejects.toBeInstanceOf(E2EOpenError)
    await expect(unwrapWithRecoveryCode(byPass, code)).rejects.toBeInstanceOf(E2EOpenError)
  })

  it('a passphrase is normalized, so the same letters typed on another keyboard open it', async () => {
    const account = await newAccountKey()
    const wrap = await wrapWithPassphrase(account.raw, 'café au lait le matin', CHEAP)
    expect(await unwrapWithPassphrase(wrap, 'café au lait le matin')).toEqual(account.raw)
  })

  it('refuses an altered wrap, its cost and salt included', async () => {
    const account = await newAccountKey()
    const wrap = await wrapWithPassphrase(account.raw, 'correct horse battery staple', CHEAP)
    // The ciphertext, the salt, and the passes it says it took.
    for (const at of [10, wrap.length - 1, wrap.length - 18]) {
      const bad = wrap.slice()
      bad[at]! ^= 1
      await expect(
        unwrapWithPassphrase(bad, 'correct horse battery staple'),
      ).rejects.toBeInstanceOf(E2EOpenError)
    }
    // Too little is refused before any work: a wrap cannot be made cheap to guess. So is too
    // much: Shiro Cloud hands the wrap over, and it must not be able to stall the device.
    const said = (memory: number, passes: number) => {
      const w = wrap.slice()
      new DataView(w.buffer).setUint16(w.length - 20, memory)
      w[w.length - 18] = passes
      return w
    }
    for (const w of [said(8, 3), said(64, 1), said(4096, 3), said(64, 200)]) {
      const started = Date.now()
      await expect(unwrapWithPassphrase(w, 'correct horse battery staple')).rejects.toBeInstanceOf(
        E2EOpenError,
      )
      expect(Date.now() - started).toBeLessThan(40)
    }
  })

  it('makes a wrap with Argon2id, and still opens one made with PBKDF2', async () => {
    const raw = new Uint8Array(32).map((_, i) => i)
    const passphrase = 'tide pools at low water, 1987'
    // Made once and kept: a change to how a wrap is read, or to what Argon2id is given, shows here.
    const argon = e2eFromB64(
      'U0hJUk9LVzE41tgaCl1b18XDzMG+PJSEGjctZ6EdQ5f9csXyUpjvTPrZDpWZQHBJsuFZ0e0zR53Pd4Y99HqHNuU8MuMEAEADAf5AXz10lh97o1BCsAJsc5c=',
    )
    const pbkdf2 = e2eFromB64(
      'U0hJUk9LVzHQmtQZHN2W3t2PIMy05Le3iujfwKYRxGMI0HuafPqXVOqrRfjM2STgOyhMATz7gWpLco0pZvRHosyH9dYBAAGGoPU/DDoh4iN+HnlFXtZgI9k=',
    )
    expect(await unwrapWithPassphrase(argon, passphrase)).toEqual(raw)
    expect(await unwrapWithPassphrase(pbkdf2, passphrase)).toEqual(raw)
    for (const w of [argon, pbkdf2])
      await expect(unwrapWithPassphrase(w, 'tide pools at low water, 1988')).rejects.toBeInstanceOf(
        E2EOpenError,
      )
    // A new wrap is 64 MiB and three passes. An older or cheaper one is to be made again.
    const made = await wrapWithPassphrase(raw, passphrase)
    expect([...made.subarray(made.length - 21, made.length - 16)]).toEqual([4, 0, 64, 3, 1])
    expect(passphraseWrapIsCurrent(made)).toBe(true)
    expect(passphraseWrapIsCurrent(argon)).toBe(true)
    expect(passphraseWrapIsCurrent(pbkdf2)).toBe(false)
    expect(passphraseWrapIsCurrent(await wrapWithPassphrase(raw, passphrase, CHEAP))).toBe(false)
    expect(passphraseWrapIsCurrent(await wrapWithRecoveryCode(raw, newRecoveryCode()))).toBe(false)
  })

  it('the proof is the same on every device that holds the key, and only there', async () => {
    const a = await newAccountKey()
    const again = await accountKeyFrom(a.raw)
    const other = await newAccountKey()
    expect(await accountProof(again)).toEqual(await accountProof(a))
    expect(await accountProof(other)).not.toEqual(await accountProof(a))
    expect(await proofVerifier(await accountProof(a))).toHaveLength(32)
    expect(again.raw).toBeUndefined()
  })

  it('a proof made with a new salt is another proof: one Shiro Cloud saw is spent (EE-23)', async () => {
    const a = await newAccountKey()
    const again = await accountKeyFrom(a.raw)
    const salt = newProofSalt()
    expect(await accountProof(again, salt)).toEqual(await accountProof(a, salt))
    expect(await accountProof(a, salt)).not.toEqual(await accountProof(a, newProofSalt()))
    // No salt is the proof of the first wraps.
    expect(await accountProof(a, new Uint8Array())).toEqual(await accountProof(a))
  })

  it('the account key has an id that names it on every device and says nothing of it', async () => {
    const a = await newAccountKey()
    const id = await accountKeyId(a)
    expect(id).toMatch(/^[0-9a-f]{16}$/)
    expect(await accountKeyId(await accountKeyFrom(a.raw))).toBe(id)
    expect(await accountKeyId(await newAccountKey())).not.toBe(id)
  })

  it('a book key wrapped again by a new account key opens with it, and the same key comes out (EE-18)', async () => {
    const old = await newAccountKey()
    const { keys, wrapped } = await newBookKey(old)
    const next = await newAccountKey()
    const raw = await unwrapBookKey(old, wrapped)
    const again = await wrapBookKey(next, raw)
    const hash = await sha256(text('a file'))
    expect(await storageId(await openBookKey(next, again), hash)).toBe(await storageId(keys, hash))
    await expect(openBookKey(old, again)).rejects.toBeInstanceOf(E2EOpenError)
  })

  it('a book key opens with its account key only', async () => {
    const account = await newAccountKey()
    const { keys, wrapped } = await newBookKey(account)
    const opened = await openBookKey(await accountKeyFrom(account.raw), wrapped)
    const hash = await sha256(text('a file'))
    expect(await storageId(opened, hash)).toBe(await storageId(keys, hash))
    await expect(openBookKey(await newAccountKey(), wrapped)).rejects.toBeInstanceOf(E2EOpenError)
  })
})

describe('End-to-end encryption: the passphrase', () => {
  const ok = (p: string, email = 'jane.doe@example.com') => passphraseStrength(p, email).ok

  it('refuses what a guesser with the wrapped key finds in minutes, which the account meter calls good', () => {
    // One or two words and a number: each is "good" or "strong" by its characters.
    for (const p of [
      'correcthorse',
      'sunflowers12',
      'elizabeth1985',
      'manchester1999',
      'december2024',
      'thequickbrown',
      'MyDogRex2019!',
      'instructions12',
    ]) {
      expect(passwordStrength(p).score, p).toBeGreaterThanOrEqual(3)
      expect(passphraseStrength(p), p).toMatchObject({ ok: false, problem: 'guessable' })
    }
    // Four words are one short; words said twice, a keyboard's rows and runs of digits add little.
    for (const p of [
      'correct horse battery staple',
      'to be or not to be that is',
      'heron heron heron heron heron heron',
      'zxcvbnmasdfghjkl',
      '1234 5678 9012 3456',
      'MyDogRexIsBest',
    ])
      expect(ok(p), p).toBe(false)
    expect(passphraseStrength('short one')).toMatchObject({ ok: false, problem: 'short' })
    expect(passphraseStrength('Passw0rd!!!!!')).toMatchObject({ ok: false, problem: 'common' })
    expect(passphraseStrength('a'.repeat(300))).toMatchObject({ ok: false, problem: 'long' })
  })

  it('takes five unrelated words, in English or French, and what a password manager makes', () => {
    for (const p of [
      'correct horse battery staple tide',
      'tide pools at low water, 1987',
      'nine herons over the salt marsh',
      'le chat gris dort sur le toit',
      'mountain-river-cloud-stone-42',
      'q7Gk2mPz9xLw4RtB',
      'xK9#mP2$vL5@qR8!',
      '7F3A-99C1-B2E4-0D56',
    ])
      expect(passphraseStrength(p), p).toMatchObject({ ok: true, problem: null })
  })

  it('counts the name in the writer’s address for little', () => {
    const with_ = passphraseBits('jane doe walks the grey shore', 'jane.doe@example.com')
    const without = passphraseBits('jane doe walks the grey shore', 'ines@example.com')
    expect(without - with_).toBeGreaterThan(10)
    expect(ok('jane doe walks the grey shore')).toBe(false)
    expect(ok('jane doe walks the grey shore', 'ines@example.com')).toBe(true)
  })
})

describe('End-to-end encryption: updates', () => {
  const book = () => bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))

  it('two devices merge through bytes that say nothing', async () => {
    const keys = await book()
    const a = new Y.Doc()
    const b = new Y.Doc()
    const ca = new DocCipher(keys, 'p1')
    const cb = new DocCipher(keys, 'p1')
    const wire: Uint8Array[] = []
    a.on('update', (u: Uint8Array) => void ca.seal(u).then((s) => wire.push(s)))
    a.getText('t').insert(0, 'The canary sang at dawn.')
    a.getText('t').insert(0, 'Chapter one. ')
    await new Promise((r) => setTimeout(r, 20))
    expect(wire).toHaveLength(2)
    for (const s of wire) {
      expect(looksLikeE2EUpdate(s)).toBe(true)
      expect(contains(s, 'canary')).toBe(false)
      // Padded: the size says the nearest 256 bytes, not the keystroke.
      expect((s.length - 9 - 16 - 8 - 16) % 256).toBe(0)
    }
    // Any order, and twice: the document is the same.
    for (const s of [wire[1]!, wire[0]!, wire[1]!]) Y.applyUpdate(b, await cb.open(s))
    expect(b.getText('t').toString()).toBe('Chapter one. The canary sang at dawn.')
  })

  it('never seals two updates the same way', async () => {
    const keys = await book()
    const c = new DocCipher(keys, 'p1')
    const u = text('same bytes')
    const one = await c.seal(u)
    const two = await c.seal(u)
    expect(one).not.toEqual(two)
    // Another session of the same device starts from another salt.
    const again = await new DocCipher(keys, 'p1').seal(u)
    expect(again.slice(9, 25)).not.toEqual(one.slice(9, 25))
    expect(await c.open(again)).toEqual(u)
  })

  it('refuses another document, another book, and altered or cut bytes', async () => {
    const keys = await book()
    const sealed = await new DocCipher(keys, 'p1').seal(text('private'))
    await expect(new DocCipher(keys, 'p1/private/u1').open(sealed)).rejects.toBeInstanceOf(
      E2EOpenError,
    )
    await expect(new DocCipher(keys, 'p2').open(sealed)).rejects.toBeInstanceOf(E2EOpenError)
    await expect(new DocCipher(await book(), 'p1').open(sealed)).rejects.toBeInstanceOf(
      E2EOpenError,
    )
    for (const at of [3, 12, 30, sealed.length - 1]) {
      const bad = sealed.slice()
      bad[at]! ^= 1
      await expect(new DocCipher(keys, 'p1').open(bad)).rejects.toBeInstanceOf(E2EOpenError)
    }
    await expect(
      new DocCipher(keys, 'p1').open(sealed.slice(0, sealed.length - 5)),
    ).rejects.toBeInstanceOf(E2EOpenError)
    await expect(new DocCipher(keys, 'p1').open(new Uint8Array(4))).rejects.toBeInstanceOf(
      E2EOpenError,
    )
  })

  it('a checkpoint holds the whole document, for this document only', async () => {
    const keys = await book()
    const doc = new Y.Doc()
    doc.getMap('files').set('a.md', 'The canary sang at dawn. '.repeat(200))
    const c = new DocCipher(keys, 'p1')
    const sealed = await c.sealCheckpoint(Y.encodeStateAsUpdate(doc), 41)
    expect(contains(sealed, 'canary')).toBe(false)
    const back = new Y.Doc()
    const opened = await new DocCipher(keys, 'p1').openCheckpoint(sealed)
    Y.applyUpdate(back, opened.state)
    expect(back.getMap('files').get('a.md')).toBe(doc.getMap('files').get('a.md'))
    // The update of the log it reaches is sealed with it: it cannot be said to reach further.
    expect(opened.upto).toBe(41)
    expect(e2eCheckpointUpto(sealed)).toBe(41)
    const further = sealed.slice()
    further[further.length - 1] = 42
    await expect(c.openCheckpoint(further)).rejects.toBeInstanceOf(E2EOpenError)
    await expect(new DocCipher(keys, 'p2').openCheckpoint(sealed)).rejects.toBeInstanceOf(
      E2EOpenError,
    )
    const bad = sealed.slice()
    bad[bad.length - 30]! ^= 1
    await expect(c.openCheckpoint(bad)).rejects.toBeInstanceOf(E2EOpenError)
    // A checkpoint is not an update, and an update is not a checkpoint.
    await expect(c.open(sealed)).rejects.toBeInstanceOf(E2EOpenError)
  })

  it('a checkpoint carries what it says of the sessions, and its size follows the book only roughly (EE-24)', async () => {
    const keys = await book()
    const c = new DocCipher(keys, 'p1')
    const meta = { sessions: [['0123456789abcdef', 7]] as [string, number][], complete: true }
    const doc = new Y.Doc()
    const sizes = new Set<number>()
    const noise = (n: number) =>
      Array.from(crypto.getRandomValues(new Uint8Array(n)), (x) => (x % 36).toString(36)).join('')
    doc.getMap('files').set('a.md', noise(10_000))
    for (let i = 0; i < 6; i++) {
      // Letters gzip cannot shrink: each step adds a few bytes to a 10 kB book.
      doc.getMap('files').set(`f${i}`, noise(4))
      const sealed = await c.sealCheckpoint(Y.encodeStateAsUpdate(doc), 3, meta)
      sizes.add(sealed.length)
      const opened = await c.openCheckpoint(sealed)
      expect(opened.meta).toEqual(meta)
      expect(opened.upto).toBe(3)
    }
    expect(sizes.size).toBeLessThan(3)
  })

  it('frames carry an update with its number', () => {
    const data = new Uint8Array([9, 8, 7])
    expect(readFrame(pushFrame(41, data))).toEqual({ kind: 'push', n: 41, data })
    expect(readFrame(updateFrame(2 ** 40, data))).toEqual({ kind: 'update', seq: 2 ** 40, data })
    expect(readFrame(new Uint8Array([7, 1]))).toBeNull()
  })
})

describe('End-to-end encryption: files', () => {
  const book = () => bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))

  it('a file round-trips in chunks, under an id that is not its hash', async () => {
    const keys = await book()
    const data = new Uint8Array(2500).map((_, i) => i % 251)
    const hash = await sha256(data)
    const { id, body } = await sealFile(keys, hash, data, 1000)
    expect(id).toMatch(/^[0-9a-f]{64}$/)
    expect(id).not.toBe(hash)
    expect(looksLikeE2EFile(body)).toBe(true)
    // The chunk size, a salt, then three chunks, each with its tag, of the file with its length
    // in front, filled to 2560 bytes (padme of 2508).
    expect(body.length).toBe(9 + 4 + 16 + 2560 + 3 * 16)
    expect(body.length).toBe(sealedFileSize(2500, 1000))
    expect(await openFile(keys, hash, body)).toEqual(data)
    // The same file has the same id, so adding it again uploads nothing; sealed again, it has
    // the same size and other bytes, which open too.
    const again = await sealFile(keys, hash, data, 1000)
    expect(again.id).toBe(id)
    expect(again.body.length).toBe(body.length)
    expect(again.body).not.toEqual(body)
    expect(await openFile(keys, hash, again.body)).toEqual(data)
    // Another book knows it under another id.
    expect(await storageId(await book(), hash)).not.toBe(id)
  })

  it('an empty file and a file of exactly one chunk open', async () => {
    const keys = await book()
    for (const data of [new Uint8Array(0), new Uint8Array(1000).fill(7)]) {
      const hash = await sha256(data)
      const { body } = await sealFile(keys, hash, data, 1000)
      expect(await openFile(keys, hash, body)).toEqual(data)
    }
  })

  it('refuses a file cut short, with chunks swapped, altered, or passed as another', async () => {
    const keys = await book()
    const data = new Uint8Array(3000).map((_, i) => i % 13)
    const hash = await sha256(data)
    const { body } = await sealFile(keys, hash, data, 1000)
    const head = 9 + 4 + 16
    const cut = body.slice(0, head + 2 * 1016)
    await expect(openFile(keys, hash, cut)).rejects.toBeInstanceOf(E2EOpenError)
    const swapped = body.slice()
    swapped.set(body.subarray(head + 1016, head + 2032), head)
    swapped.set(body.subarray(head, head + 1016), head + 1016)
    await expect(openFile(keys, hash, swapped)).rejects.toBeInstanceOf(E2EOpenError)
    const bad = body.slice()
    bad[head + 5]! ^= 1
    await expect(openFile(keys, hash, bad)).rejects.toBeInstanceOf(E2EOpenError)
    const other = await sha256(text('another file'))
    await expect(openFile(keys, other, body)).rejects.toBeInstanceOf(E2EOpenError)
    await expect(openFile(await book(), hash, body)).rejects.toBeInstanceOf(E2EOpenError)
    // The chunk size and the salt are part of what is sealed.
    for (const at of [9 + 3, 9 + 4]) {
      const head = body.slice()
      head[at]! ^= 1
      await expect(openFile(keys, hash, head)).rejects.toBeInstanceOf(E2EOpenError)
    }
    const one = new Uint8Array(900).fill(7)
    const whole = await sealFile(keys, await sha256(one), one, 1000)
    new DataView(whole.body.buffer).setUint32(9, 2000)
    await expect(openFile(keys, await sha256(one), whole.body)).rejects.toBeInstanceOf(E2EOpenError)
  })

  it('never seals two different files under one key, whatever it is handed', async () => {
    const keys = await book()
    const xor = (a: Uint8Array, b: Uint8Array) => a.map((x, i) => x ^ b[i]!)
    const first = text('The first picture of the book, as it was drawn. ')
    const second = text('Other bytes handed over under the same file hash')
    expect(second.length).toBe(first.length)
    const hash = await sha256(first)
    // A caller's mistake: other bytes under the same hash. With one key for the id, the two
    // sealed files would differ exactly as the two plain files do, which gives both away.
    const a = await sealFile(keys, hash, first)
    const b = await sealFile(keys, hash, second)
    expect(b.id).toBe(a.id)
    const sealed = (f: { body: Uint8Array }) =>
      f.body.subarray(9 + 4 + 16, 9 + 4 + 16 + first.length)
    expect(xor(sealed(a), sealed(b))).not.toEqual(xor(first, second))
    // And it does not open as the file of that hash.
    await expect(openFile(keys, hash, b.body)).rejects.toBeInstanceOf(E2EOpenError)
    // The same file in chunks of another size: no chunk shares a key and number with another's.
    const data = crypto.getRandomValues(new Uint8Array(64))
    const h = await sha256(data)
    const small = await sealFile(keys, h, data, 16)
    const mid = await sealFile(keys, h, data, 24)
    const at = 9 + 4 + 16
    expect(
      xor(small.body.subarray(at + 32, at + 48), mid.body.subarray(at + 40, at + 56)),
    ).not.toEqual(xor(data.subarray(16, 32), data.subarray(24, 40)))
  })
})

describe('End-to-end encryption: the card', () => {
  it('holds the title for the Home list, readable with the book key only', async () => {
    const keys = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    const sealed = await sealCard(keys, {
      title: 'What My Mother Kept',
      language: 'en',
      words: 18250,
    })
    expect(atob(sealed)).not.toContain('Mother')
    expect(await openCard(keys, sealed)).toEqual({
      title: 'What My Mother Kept',
      language: 'en',
      words: 18250,
    })
    const other = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    await expect(openCard(other, sealed)).rejects.toBeInstanceOf(E2EOpenError)
    await expect(openCard(keys, 'not base64 !!')).rejects.toBeInstanceOf(E2EOpenError)
  })

  it('names its book, so one book cannot be listed with another book’s key and card (EE-22)', async () => {
    const keys = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    const sealed = await sealCard(keys, { title: 'A' }, 'book-a')
    expect((await openCard(keys, sealed, 'book-a')).title).toBe('A')
    await expect(openCard(keys, sealed, 'book-b')).rejects.toBeInstanceOf(E2ECardMismatchError)
    // A card written before cards named their book still opens, for any book.
    const old = await sealCard(keys, { title: 'A' })
    expect((await openCard(keys, old, 'book-b')).project).toBeUndefined()
  })

  it('is the same length whatever the title, the pen name and the word count', async () => {
    const keys = await bookKeysFromRaw(crypto.getRandomValues(new Uint8Array(32)))
    const lengths = new Set<number>()
    for (const card of [
      { title: 'Dune' },
      { title: 'The Remains of the Day After Tomorrow', words: 950, penName: 'I. Marchetti' },
      { title: 'Ce que ma mère a gardé', type: 'novel', language: 'fr' as const, words: 123456 },
    ]) {
      const sealed = await sealCard(keys, card)
      lengths.add(sealed.length)
      expect(await openCard(keys, sealed)).toEqual(card)
    }
    expect(lengths.size).toBe(1)
  })
})
