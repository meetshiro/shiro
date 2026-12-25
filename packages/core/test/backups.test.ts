import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  backupSkips,
  backupStamp,
  backupsToRemove,
  backupStored,
  parseBackupStamp,
  safeFolderName,
} from '../src'

// The same cases the desktop shell's Rust checks itself against.
const fixture = JSON.parse(
  readFileSync(new URL('./fixtures/backups.json', import.meta.url), 'utf8'),
) as {
  rotation: { stamps: string[]; cases: { keep: number; daily: number; remove: number[] }[] }[]
  stamps: { name: string; stamp: string | null }[]
  folderNames: { title: string; folder: string }[]
  skipped: { path: string; skip: boolean }[]
}

describe('backup rules', () => {
  it('keep the newest copies and one a day before them', () => {
    for (const r of fixture.rotation)
      for (const c of r.cases)
        expect(backupsToRemove(r.stamps, c.keep, c.daily), JSON.stringify(c)).toEqual(c.remove)
  })

  it('read only Shiro’s own stamps', () => {
    for (const s of fixture.stamps) expect(parseBackupStamp(s.name), s.name).toBe(s.stamp)
  })

  it('stamp in local time, in a form they read back', () => {
    const at = new Date(2026, 9, 30, 14, 5, 12)
    expect(backupStamp(at)).toBe('2026-10-30 14.05.12')
    expect(parseBackupStamp(`The Tide ${backupStamp(at)}.zip`)).toBe('2026-10-30 14.05.12')
  })

  it('name folders and skip files as the desktop app does', () => {
    for (const f of fixture.folderNames) expect(safeFolderName(f.title), f.title).toBe(f.folder)
    for (const s of fixture.skipped) expect(backupSkips(s.path), s.path).toBe(s.skip)
    expect(backupStored('Media/map.PNG')).toBe(true)
    expect(backupStored('Manuscript/01 A.md')).toBe(false)
  })
})
