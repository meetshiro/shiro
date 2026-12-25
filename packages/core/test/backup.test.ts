import { describe, expect, it } from 'vitest'
import {
  BackupKeyError,
  BackupKeys,
  backupKey,
  openBackup,
  openLabel,
  sealBackup,
  sealLabel,
} from '../src'

// Few rounds keep the tests quick; the format carries the count.
const ROUNDS = 100_000

describe('Encrypted cloud backups', () => {
  it('seals and opens with the passphrase only', async () => {
    const zip = new TextEncoder().encode('PK the whole vault')
    const k = await backupKey('correct horse battery', undefined, ROUNDS)
    const sealed = await sealBackup(zip, k)
    expect(new TextDecoder().decode(sealed.slice(0, 8))).toBe('SHIROBK1')
    expect(new TextDecoder().decode(sealed)).not.toContain('whole vault')
    expect(await openBackup(sealed, 'correct horse battery')).toEqual(zip)
    await expect(openBackup(sealed, 'wrong horse battery')).rejects.toBeInstanceOf(BackupKeyError)
  })

  it('refuses altered bytes, header included', async () => {
    const k = await backupKey('correct horse battery', undefined, ROUNDS)
    const sealed = await sealBackup(new Uint8Array([1, 2, 3]), k)
    const body = sealed.slice()
    body[body.length - 1]! ^= 1
    await expect(openBackup(body, 'correct horse battery')).rejects.toBeInstanceOf(BackupKeyError)
    const header = sealed.slice()
    header[30]! ^= 1
    await expect(openBackup(header, 'correct horse battery')).rejects.toThrow()
    await expect(openBackup(new Uint8Array(10), 'x')).rejects.toThrow('Not a Shiro backup')
  })

  it('seals titles as labels, opened with one derivation per salt', async () => {
    const k = await backupKey('correct horse battery', undefined, ROUNDS)
    const a = await sealLabel('La Marée', k)
    const b = await sealLabel('Low Water', k)
    expect(a).toMatch(/^[\w-]+$/)
    const keys = new BackupKeys('correct horse battery')
    expect(await openLabel(a, keys)).toBe('La Marée')
    expect(await openLabel(b, keys)).toBe('Low Water')
    expect((keys as unknown as { keys: Map<string, unknown> }).keys.size).toBe(1)
  })
})
