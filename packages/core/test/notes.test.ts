import { describe, expect, it } from 'vitest'
import { linkNote, MemoryFs, noteFolders, noteLinks, notesLinkedTo, Vault } from '../src'

function sample() {
  return new MemoryFs({
    'Manuscript/01 Arrival/01 The Harbour.md': '---\nid: S1\ntype: scene\n---\n\nRain.\n',
    'Notes/01 Sources.md': '---\nid: N1\ntype: note\nlinks: [S1]\n---\n\nEkirch.\n',
    'Notes/02 Research/01 Tides.md': '---\nid: N2\ntype: note\n---\n\nLow tide at six.\n',
  })
}

describe('notes', () => {
  it('finds the notes linked to a scene', async () => {
    const v = await Vault.open(sample())
    expect(notesLinkedTo(v, 'S1').map((n) => n.id)).toEqual(['N1'])
    expect(noteLinks(v.node('N2')!)).toEqual([])
  })

  it('links and unlinks a note, keeping its text', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    await linkNote(v, 'N2', 'S1')
    await linkNote(v, 'N2', 'mara')
    expect(noteLinks(v.node('N2')!)).toEqual(['S1', 'mara'])
    await linkNote(v, 'N1', 'S1', false)
    expect(notesLinkedTo(v, 'S1').map((n) => n.id)).toEqual(['N2'])
    expect(await fs.read('Notes/02 Research/01 Tides.md')).toContain('Low tide at six.')
  })

  it('lists the folders notes can move to', async () => {
    const v = await Vault.open(sample())
    expect(noteFolders(v.notes).map((f) => [f.node.title, f.depth])).toEqual([
      ['Notes', 0],
      ['Research', 1],
    ])
  })

  it('creates, moves, renames and trashes notes and folders', async () => {
    const fs = sample()
    const v = await Vault.open(fs)
    const folder = await v.createFolder(v.notes.id, 'Ideas')
    const note = await v.createScene(folder.id, 'A thought', undefined, 'Maybe a storm.')
    expect(note.kind).toBe('note')
    await v.move(note.id, v.notes.id, 0)
    expect(v.notes.children[0]!.id).toBe(note.id)
    await v.rename(note.id, 'A better thought')
    expect(v.node(note.id)!.path).toBe('Notes/01 A better thought.md')
    await v.trash(folder.id)
    expect(v.node(folder.id)).toBeUndefined()
    expect((await fs.list('.trash/Notes')).map((e) => e.name)).toEqual(['04 Ideas'])
  })
})
