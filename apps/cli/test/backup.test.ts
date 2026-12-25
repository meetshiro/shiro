import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, unzipSync, zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { backupProject, listBackups, restoreBackup } from '../src/backup'
import { run } from '../src/run'

let dir = ''
let project = ''
let folder = ''

function capture() {
  const out: string[] = []
  const err: string[] = []
  return { io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) }, out, err }
}

const at = (h: number, m = 0, s = 0) => new Date(2026, 9, 30, h, m, s)

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shiro-backup-'))
  project = join(dir, 'The Tide')
  folder = join(dir, 'Backups')
  await mkdir(join(project, 'Manuscript'), { recursive: true })
  await mkdir(join(project, '.shiro', 'cache'), { recursive: true })
  await mkdir(join(project, 'Media'), { recursive: true })
  await mkdir(folder)
  await writeFile(join(project, '.shiro', 'project.json'), '{"id":"p1","title":"The Tide"}')
  await writeFile(join(project, '.shiro', 'cache', 'summary.json'), '{}')
  await writeFile(join(project, 'Manuscript', '01 Arrival.md'), 'It rained.')
  await writeFile(join(project, 'Media', 'map.png'), new Uint8Array([0x89, 0x50, 0x4e, 0x47]))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('shiro backup', () => {
  it('zips a project in the desktop app’s layout, leaving out the cache', async () => {
    const r = await backupProject(project, folder, 20, at(9))
    expect(r.made).toBe(true)
    expect(r.file).toBe(join(folder, 'The Tide', 'The Tide 2026-10-30 09.00.00.zip'))
    const marker = JSON.parse(
      await readFile(join(folder, 'The Tide', '.shiro-backup.json'), 'utf8'),
    )
    expect(marker).toEqual({ project: 'p1', title: 'The Tide', vault: project })
    const zip = unzipSync(new Uint8Array(await readFile(r.file)))
    expect(Object.keys(zip).sort()).toEqual([
      'The Tide/.shiro/project.json',
      'The Tide/Manuscript/01 Arrival.md',
      'The Tide/Media/map.png',
    ])
  })

  it('copies a book in a series with the series’ World and Research', async () => {
    // The series keeps what its books share one folder up from each book.
    const series = join(dir, 'The Saga')
    const book = join(series, 'The Tide')
    await mkdir(join(series, '.shiro', 'kinds'), { recursive: true })
    await mkdir(join(series, 'World', 'Characters'), { recursive: true })
    await mkdir(join(series, 'Research'))
    await writeFile(join(series, '.shiro', 'series.json'), '{"name":"The Saga"}')
    await writeFile(join(series, '.shiro', 'kinds', 'ship.json'), '{}')
    await writeFile(join(series, 'World', 'Characters', 'Mara.md'), 'A keeper of the light.')
    await writeFile(join(series, 'Research', 'Tides.md'), 'Twice a day.')
    await mkdir(join(book, 'Manuscript'), { recursive: true })
    await mkdir(join(book, '.shiro'))
    await writeFile(join(book, '.shiro', 'project.json'), '{"id":"p2","title":"The Tide"}')
    await writeFile(join(book, 'Manuscript', '01 Arrival.md'), 'It rained.')

    const r = await backupProject(book, folder, 20, at(9))
    const zip = unzipSync(new Uint8Array(await readFile(r.file)))
    expect(Object.keys(zip).sort()).toEqual([
      'The Tide/.shiro/kinds/ship.json',
      'The Tide/.shiro/project.json',
      'The Tide/Manuscript/01 Arrival.md',
      'The Tide/Research/Tides.md',
      'The Tide/World/Characters/Mara.md',
    ])
    // Nothing changed: no new copy. A character changed in the series: a new copy.
    expect((await backupProject(book, folder, 20, at(9, 15))).made).toBe(false)
    await writeFile(join(series, 'World', 'Characters', 'Mara.md'), 'She never sleeps.')
    expect((await backupProject(book, folder, 20, at(9, 30))).made).toBe(true)
  })

  it('makes no copy when nothing changed, and keeps the newest', async () => {
    await backupProject(project, folder, 2, at(9))
    expect((await backupProject(project, folder, 2, at(9, 15))).made).toBe(false)
    for (const h of [10, 11, 12]) {
      await writeFile(join(project, 'Manuscript', '01 Arrival.md'), `Draft ${h}`)
      expect((await backupProject(project, folder, 2, at(h))).made).toBe(true)
    }
    const [set] = await listBackups(folder)
    expect(set!.copies.map((c) => c.stamp)).toEqual(['2026-10-30 12.00.00', '2026-10-30 11.00.00'])
  })

  it('gives a copy in the same second the next free second', async () => {
    await backupProject(project, folder, 20, at(9))
    await writeFile(join(project, 'Manuscript', '01 Arrival.md'), 'Again')
    const r = await backupProject(project, folder, 20, at(9))
    expect(r.file.endsWith('The Tide 2026-10-30 09.00.01.zip')).toBe(true)
  })

  it('never creates a missing folder, and never backs up into itself', async () => {
    const gone = join(dir, 'Unplugged drive')
    const c = capture()
    expect(await run(['backup', project, '--to', gone], c.io)).toBe(1)
    expect(c.err[0]).toMatch(/cannot be reached/)
    await expect(stat(gone)).rejects.toThrow()

    const inside = join(project, 'Backups')
    await mkdir(inside)
    const r = await backupProject(project, inside, 20, at(9))
    expect(Object.keys(unzipSync(new Uint8Array(await readFile(r.file))))).toHaveLength(3)
  })

  it('runs from the command line, with a listing', async () => {
    const c = capture()
    expect(await run(['backup', project, '--to', folder, '--keep', '5'], c.io)).toBe(0)
    expect(c.out[0]).toMatch(/^Backed up to .*The Tide \d{4}-\d{2}-\d{2} \d{2}\.\d{2}\.\d{2}\.zip$/)
    expect(await run(['backup', project, '--to', folder], c.io)).toBe(0)
    expect(c.out[1]).toMatch(/^Unchanged since /)
    expect(await run(['backup', project, '--to', folder, '--keep', '0'], c.io)).toBe(2)
    expect(await run(['backup', project], c.io)).toBe(2)

    const l = capture()
    expect(await run(['backup', '--list', folder], l.io)).toBe(0)
    expect(l.out[0]).toBe('The Tide: 1 copy')
    expect(await run(['backup', '--list', folder, '--json'], l.io)).toBe(0)
    expect(JSON.parse(l.out.at(-1)!)[0]).toMatchObject({ project: 'p1', title: 'The Tide' })
  })
})

describe('shiro restore', () => {
  it('unpacks a copy as a new project, never over another', async () => {
    const { file } = await backupProject(project, folder, 20, at(9))
    const into = join(dir, 'Restored')
    await mkdir(into)
    const c = capture()
    expect(await run(['restore', file, '--into', into], c.io)).toBe(0)
    const back = c.out[0]!
    expect(back).toMatch(/The Tide restored \d{4}-\d{2}-\d{2} \d{2}\.\d{2}$/)
    expect(await readFile(join(back, 'Manuscript', '01 Arrival.md'), 'utf8')).toBe('It rained.')
    expect([...(await readFile(join(back, 'Media', 'map.png')))]).toEqual([0x89, 0x50, 0x4e, 0x47])
    const again = await restoreBackup(file, into)
    expect(again).not.toBe(back)
    expect(await readdir(into)).toHaveLength(2)
  })

  it('refuses a zip that would leave the folder, leaving nothing behind', async () => {
    const evil = join(dir, 'evil.zip')
    await writeFile(evil, zipSync({ '../evil.md': strToU8('x') }))
    const into = join(dir, 'Restored')
    await mkdir(into)
    await expect(restoreBackup(evil, into)).rejects.toThrow(/Unsafe path/)
    expect(await readdir(into)).toEqual([])
    await expect(stat(join(dir, 'evil.md'))).rejects.toThrow()
  })

  it('restores a zip without a top folder, named after the file', async () => {
    const loose = join(dir, 'Loose 2026-10-30 09.00.00.zip')
    await writeFile(
      loose,
      zipSync({ 'notes.md': strToU8('two'), 'Manuscript/01.md': strToU8('one') }),
    )
    const back = await restoreBackup(loose, dir)
    expect(back).toMatch(/Loose restored /)
    expect(await readFile(join(back, 'notes.md'), 'utf8')).toBe('two')
  })
})
