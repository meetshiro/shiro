import { describe, expect, it } from 'vitest'
import { MemoryFs, Vault } from '../src'

const scene = (id: string, body: string) => `---\nid: ${id}\ntype: scene\n---\n\n${body}\n`

function book() {
  return new MemoryFs({
    'Manuscript/01 Arrival/01 The Harbour.md': scene('A1', 'Mara reached the harbour.'),
    'Manuscript/01 Arrival/02 The Storm.md': scene('A2', 'Rain came in sideways.'),
    'Manuscript/01 Arrival/03 The Ferry.md': scene('A3', 'The ferry was late.'),
    'Manuscript/02 Departure/01 Low Tide.md': scene('B1', 'The tide was out.'),
  })
}

/** Makes the `n`th rename from now fail once, as a file another program holds would. */
function failRename(fs: MemoryFs, n: number) {
  const real = fs.rename.bind(fs)
  let count = 0
  fs.rename = async (from, to) => {
    if (++count === n) throw new Error('EBUSY: resource busy or locked')
    return real(from, to)
  }
  return () => {
    fs.rename = real
  }
}

const hidden = (fs: MemoryFs) =>
  [...fs.files.keys(), ...fs.dirs].filter((p) => p.split('/').some((x) => x.startsWith('.moving-')))
const ids = (v: Vault) =>
  v
    .scenes()
    .map((s) => s.id)
    .sort()

describe('a move that stops half-way', () => {
  // Renumbering three scenes takes six renames: three to temporary names, three to their new ones.
  for (const n of [1, 2, 3, 4, 5, 6])
    it(`leaves no scene hidden when rename ${n} of a reorder fails`, async () => {
      const fs = book()
      const v = await Vault.open(fs)
      const restore = failRename(fs, n)
      await expect(v.move('A3', 'Manuscript/01 Arrival', 0)).rejects.toThrow('EBUSY')
      restore()
      expect(hidden(fs)).toEqual([])
      await v.scan()
      expect(ids(v)).toEqual(['A1', 'A2', 'A3', 'B1'])
      expect(ids(await Vault.open(fs))).toEqual(['A1', 'A2', 'A3', 'B1'])
      // Every word is still there.
      expect(v.words).toBe(16)
    })

  for (const n of [2, 3, 4, 5])
    it(`leaves no scene hidden when rename ${n} of a move to another chapter fails`, async () => {
      const fs = book()
      const v = await Vault.open(fs)
      const restore = failRename(fs, n)
      await expect(v.move('A1', 'Manuscript/02 Departure', 0)).rejects.toThrow('EBUSY')
      restore()
      expect(hidden(fs)).toEqual([])
      expect(ids(await Vault.open(fs))).toEqual(['A1', 'A2', 'A3', 'B1'])
    })

  it('leaves no chapter hidden when renaming the chapters Shiro numbers fails', async () => {
    const fs = new MemoryFs({
      'Manuscript/01 Chapter 1/01 One.md': scene('A', 'One.'),
      'Manuscript/02 Chapter 2/01 Two.md': scene('B', 'Two.'),
      'Manuscript/03 Chapter 3/01 Three.md': scene('C', 'Three.'),
    })
    const v = await Vault.open(fs)
    // Chapter 3 goes first: the files are renumbered (six renames), then the chapters renamed.
    const restore = failRename(fs, 9)
    await expect(v.move('Manuscript/03 Chapter 3', 'Manuscript', 0)).rejects.toThrow('EBUSY')
    restore()
    expect(hidden(fs)).toEqual([])
    expect(ids(await Vault.open(fs))).toEqual(['A', 'B', 'C'])
  })
})

describe('what a closed app left under temporary names', () => {
  it('gets its name back when the project opens', async () => {
    const fs = new MemoryFs({
      'Manuscript/01 Arrival/01 The Harbour.md': scene('A1', 'Mara reached the harbour.'),
      // On its way to "02 The Storm.md" when the app was closed.
      'Manuscript/01 Arrival/.moving-01M717PQZYMZ6XYQBHWH61ZZ1B~02 The Storm.md': scene(
        'A2',
        'Rain came in sideways.',
      ),
      // A chapter on its way to "02 Departure".
      'Manuscript/.moving-01M717PQZY54MGN1RCYEZ6DDR8~02 Departure/01 Low Tide.md': scene(
        'B1',
        'The tide was out.',
      ),
    })
    const v = await Vault.open(fs)
    expect(v.scenes().map((s) => s.path)).toEqual([
      'Manuscript/01 Arrival/01 The Harbour.md',
      'Manuscript/01 Arrival/02 The Storm.md',
      'Manuscript/02 Departure/01 Low Tide.md',
    ])
    expect(v.bodyOf('A2')).toBe('Rain came in sideways.\n')
  })

  it('never writes over the file that has the name, and names what earlier versions left', async () => {
    const fs = new MemoryFs({
      'Manuscript/01 The Harbour.md': scene('A1', 'Mara reached the harbour.'),
      'Manuscript/.moving-01M717PQZYMZ6XYQBHWH61ZZ1B~01 The Harbour.md': scene('A2', 'Another.'),
      // Earlier versions gave no name to go by: a file with or without `.md`, or a folder.
      'Manuscript/.moving-01M717PQZY54MGN1RCYEZ6DDR8': scene('A3', 'A scene with no name left.'),
      'Manuscript/.moving-01M717PQZY54MGN1RCYEZ6DDR9.md': scene('A4', 'One more.'),
      'Manuscript/.moving-01M717PQZY54MGN1RCYEZ6DDRA/01 Inside.md': scene('A5', 'In a chapter.'),
    })
    const v = await Vault.open(fs)
    const paths = Object.fromEntries(v.scenes().map((s) => [s.id, s.path]))
    expect(paths).toEqual({
      A1: 'Manuscript/01 The Harbour.md',
      A2: 'Manuscript/01 The Harbour (2).md',
      A3: 'Manuscript/Recovered.md',
      A4: 'Manuscript/Recovered (2).md',
      A5: 'Manuscript/Recovered/01 Inside.md',
    })
    expect(hidden(fs)).toEqual([])
  })

  it('names them in the book’s language', async () => {
    const fs = new MemoryFs({
      '.shiro/project.json': JSON.stringify({ id: 'p', title: 'Marée', language: 'fr', schema: 1 }),
      'Manuscript/.moving-01M717PQZY54MGN1RCYEZ6DDR8': scene('A', 'Une scène.'),
    })
    const v = await Vault.open(fs)
    expect(v.scenes().map((s) => s.title)).toEqual(['Retrouvé'])
  })

  it.each([
    ['hi', 'वापस मिला'],
    ['ja', '復元'],
  ])('names them in %s', async (language, name) => {
    const fs = new MemoryFs({
      '.shiro/project.json': JSON.stringify({ id: 'p', title: 'T', language, schema: 1 }),
      'Manuscript/.moving-01M717PQZY54MGN1RCYEZ6DDR8': scene('A', 'Text.'),
    })
    const v = await Vault.open(fs)
    expect(v.scenes().map((s) => s.title)).toEqual([name])
  })

  it('leaves a project that cannot be changed as it is', async () => {
    const fs = new MemoryFs({
      'Manuscript/01 One.md': scene('A', 'One.'),
      'Manuscript/.moving-01M717PQZY54MGN1RCYEZ6DDR8~02 Two.md': scene('B', 'Two.'),
    })
    fs.rename = async () => {
      throw new Error('Read only')
    }
    const v = await Vault.open(fs)
    expect(ids(v)).toEqual(['A'])
  })

  it('does not touch them on a scan while the project is open: a move may be under way', async () => {
    const fs = book()
    const v = await Vault.open(fs)
    await fs.rename(
      'Manuscript/01 Arrival/02 The Storm.md',
      'Manuscript/01 Arrival/.moving-01M717PQZYMZ6XYQBHWH61ZZ1B~02 The Storm.md',
    )
    await v.scan()
    expect(hidden(fs)).toHaveLength(1)
  })
})
