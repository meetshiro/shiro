import { describe, expect, it } from 'vitest'
import {
  authorsOf,
  commentMembers,
  docToVault,
  guardAuthors,
  MemoryBlobStore,
  MemoryFs,
  recordAuthorship,
  recordAuthors,
  readAuthorship,
  textMembers,
  vaultToDoc,
  verifyChain,
  setText,
  writeComments,
  writesAsAnother,
  readAuthorLog,
  Y,
  YDocFs,
  type Comment,
} from '../src'

/** A server document and members' devices, each update named for its member as the server does. */
function book() {
  const server = new Y.Doc()
  guardAuthors(server)
  server.getMap<Y.Text>('files').set('s.md', new Y.Text('Start.\n'))
  const devices = new Map<string, Y.Doc>()
  const device = (member: string) => {
    const d = new Y.Doc()
    Y.applyUpdate(d, Y.encodeStateAsUpdate(server))
    d.on('update', (u: Uint8Array, origin: unknown) => {
      if (origin === 'server') return
      Y.applyUpdate(server, u, member)
      recordAuthors(server, u, member, 1000)
    })
    devices.set(member, d)
    return d
  }
  // Whatever the server holds goes back to every device.
  server.on('update', (u: Uint8Array, origin: unknown) => {
    for (const [m, d] of devices) if (origin !== m) Y.applyUpdate(d, u, 'server')
  })
  const text = (d: Y.Doc) => d.getMap<Y.Text>('files').get('s.md')!
  return { server, device, text }
}

describe('who wrote what', () => {
  it('names each member’s inserts, and deleting one’s words leaves the other’s', () => {
    const b = book()
    const ines = b.device('ines')
    const marc = b.device('marc')
    b.text(ines).insert(6, ' Ines wrote this.')
    b.text(marc).insert(b.text(marc).length - 1, ' Marc added that.')
    const t = b.text(b.server)
    const runs = textMembers(t)
    const said = (by: string) =>
      runs
        .filter((r) => r.by === by)
        .map((r) => t.toString().slice(r.from, r.to))
        .join('')
    expect(said('ines')).toBe(' Ines wrote this.')
    expect(said('marc')).toBe(' Marc added that.')
    // The text the server's own document started with has no member: it is left out.
    expect(runs.every((r) => r.by === 'ines' || r.by === 'marc')).toBe(true)

    // Ines deletes Marc's words: hers stay hers, and nobody else's appear.
    const mt = b.text(ines)
    const at = mt.toString().indexOf(' Marc')
    mt.delete(at, ' Marc added that.'.length)
    const after = textMembers(b.text(b.server))
    expect(after.map((r) => [r.by, b.text(b.server).toString().slice(r.from, r.to)])).toEqual([
      ['ines', ' Ines wrote this.'],
    ])
    // Each session is named once, with when it first wrote.
    expect([...authorsOf(b.server).values()].map((e) => e.m).sort()).toEqual(['ines', 'marc'])
    expect([...authorsOf(b.server).values()].every((e) => e.t === 1000)).toBe(true)
  })

  it('keeps the authors map to the server: a device cannot sign for someone else', () => {
    const b = book()
    const ines = b.device('ines')
    b.text(ines).insert(0, 'Hers. ')
    const marc = b.device('marc')
    // Marc's device claims Ines' session, and a new one, as his.
    marc.transact(() => {
      const m = marc.getMap('authors')
      m.set(String(ines.clientID), { m: 'marc', t: 1 })
      m.set('42', { m: 'marc', t: 1 })
    })
    expect(authorsOf(b.server).get(ines.clientID)?.m).toBe('ines')
    expect(authorsOf(b.server).has(42)).toBe(false)
  })

  it('keeps the entries the server reads back from its database', () => {
    // Another copy of the service wrote the entry and stored it (a hand-over): read back into a
    // document that is guarded, it is the server's word, not a device's claim.
    const other = new Y.Doc()
    other.getMap('authors').set('42', { m: 'ines', t: 7 })
    const stored = Y.encodeStateAsUpdate(other)
    const server = new Y.Doc()
    guardAuthors(server, (tr) => tr.origin !== 'stored')
    Y.applyUpdate(server, stored, 'stored')
    expect(authorsOf(server).get(42)).toEqual({ m: 'ines', t: 7 })
    // The same bytes from a device are put back.
    const plain = new Y.Doc()
    guardAuthors(plain, (tr) => tr.origin !== 'stored')
    Y.applyUpdate(plain, stored, 'a device')
    expect(authorsOf(plain).has(42)).toBe(false)
  })

  it('sees an update that writes under another member’s session', () => {
    const b = book()
    const ines = b.device('ines')
    b.text(ines).insert(0, 'Hers. ')
    const marc = b.device('marc')
    b.text(marc).insert(0, 'His. ')
    // Marc's own writing, and what a second session of his writes, are his.
    const own = Y.encodeStateAsUpdate(marc, Y.encodeStateVector(b.server))
    expect(writesAsAnother(b.server, own, 'marc')).toBe(false)
    // Text made on a copy of the book under Ines' session id, sent from Marc's connection: new
    // clocks of her session. The server would take them for hers, and skip her own when they come.
    const fake = new Y.Doc()
    Y.applyUpdate(fake, Y.encodeStateAsUpdate(b.server))
    const before = Y.encodeStateVector(fake)
    fake.clientID = ines.clientID
    fake.getMap<Y.Text>('files').get('s.md')!.insert(0, 'I, Ines, wrote this. ')
    const forged = Y.encodeStateAsUpdate(fake, before)
    expect(writesAsAnother(b.server, forged, 'marc')).toBe(true)
    expect(writesAsAnother(b.server, forged, 'ines')).toBe(false)
    // What the server already holds of her session is not new: sending it again is no claim.
    expect(writesAsAnother(b.server, Y.encodeStateAsUpdate(b.server), 'marc')).toBe(false)
    expect(writesAsAnother(b.server, new Uint8Array([1, 2, 3]), 'marc')).toBe(false)
  })

  it('marks what a move to the cloud brought in, and a download leaves who wrote what behind', async () => {
    const local = new MemoryFs()
    await local.write('Manuscript/01 One/01 Arrival.md', 'From the vault.\n')
    const server = new Y.Doc()
    const device = new Y.Doc()
    device.on('update', (u: Uint8Array) => {
      Y.applyUpdate(server, u)
      recordAuthors(server, u, 'ines', 5)
    })
    await vaultToDoc(local, new YDocFs(device, new MemoryBlobStore()))
    expect(authorsOf(server).get(device.clientID)).toEqual({ m: 'ines', t: 5, imp: true })

    // A cloud scene's record says who wrote what; the vault it is downloaded as does not.
    const fs = new YDocFs(server, new MemoryBlobStore())
    await recordAuthorship(fs, 's1', {
      text: 'From the vault.',
      runs: [{ from: 0, to: 15, o: 'typed' }],
      events: {},
      people: [{ from: 0, to: 15, by: 'ines' }],
    })
    expect((await readAuthorship(fs, 's1'))?.people).toEqual([{ from: 0, to: 15, by: 'ines' }])
    const out = new MemoryFs()
    await docToVault(fs, out)
    const rec = await readAuthorship(out, 's1')
    expect(rec?.runs).toEqual([{ from: 0, to: 15, o: 'typed' }])
    expect(rec && 'people' in rec).toBe(false)
    // The log and its chain are as a local vault's.
    expect((await verifyChain(await readAuthorLog(out, 's1'))).ok).toBe(true)
  })

  it('records who wrote what beside how it arrived, outside the hash chain', async () => {
    const fs = new MemoryFs()
    const state = {
      text: 'Hers. His.',
      runs: [{ from: 0, to: 10, o: 'typed' as const }],
      events: {},
    }
    await recordAuthorship(fs, 's1', state)
    const before = await readAuthorLog(fs, 's1')
    await recordAuthorship(fs, 's1', {
      ...state,
      people: [
        { from: 0, to: 5, by: 'ines' },
        { from: 5, to: 10, by: 'marc' },
      ],
    })
    // Only who wrote it changed: the record, not the log.
    expect(await readAuthorLog(fs, 's1')).toEqual(before)
    expect((await readAuthorship(fs, 's1'))?.people?.map((p) => p.by)).toEqual(['ines', 'marc'])
  })

  it('says which member wrote each comment and reply, whatever name they sign with', () => {
    const b = book()
    const ines = b.device('ines')
    const marc = b.device('marc')
    b.text(ines).delete(0, b.text(ines).length)
    const note = (id: string, author: string, replies?: Comment['replies']): Comment => ({
      id,
      doc: 's1',
      quote: '',
      // The words cannot pass for a field of the file.
      text: 'Look:\n    "id": "fake"',
      author,
      source: 'writer',
      at: '2026-12-28T10:00:00.100Z',
      ...(replies ? { replies } : {}),
    })
    const save = (d: Y.Doc, list: Comment[]) => setText(b.text(d), writeComments(list))
    const reply = (author: string, at: string) => ({ author, text: 'Yes.', at })
    save(ines, [note('c1', 'Ines')])
    save(marc, [note('c1', 'Ines'), note('c22', 'Marc')])
    const his = [reply('Marc', '2026-12-28T10:05:00.123Z')]
    save(marc, [note('c1', 'Ines', his), note('c22', 'Marc')])
    // He signs with another name now; the text still says it is him.
    const both = [...his, reply('Somebody Else', '2026-12-28T10:06:00.123Z')]
    save(marc, [note('c1', 'Ines', both), note('c22', 'Marc')])
    const all = [...both, reply('Ines', '2026-12-28T10:07:00.123Z')]
    save(ines, [note('c1', 'Ines', all), note('c22', 'Marc')])
    expect(Object.fromEntries(commentMembers(b.text(b.server)))).toEqual({
      c1: 'ines',
      'c1@2026-12-28T10:05:00.123Z': 'marc',
      'c1@2026-12-28T10:06:00.123Z': 'marc',
      'c1@2026-12-28T10:07:00.123Z': 'ines',
      c22: 'marc',
    })
  })
})
