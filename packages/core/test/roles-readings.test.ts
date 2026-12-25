import { describe, expect, it } from 'vitest'
import {
  addReadings,
  applyRun,
  emptyLedger,
  FOLDER_ID_FILE,
  keepReading,
  keyedWriteAllowed,
  ledgerPath,
  LedgerStore,
  liveReadings,
  MemoryBlobStore,
  MemoryFs,
  ReadOnlyError,
  RoleFs,
  serializeLedger,
  updateAllowed,
  updateReading,
  Y,
  YDocFs,
  type ProjectAccess,
} from '../src'

/** A cloud book with two chapters, one scene each, and a ledger for each scene. */
async function book() {
  const doc = new Y.Doc()
  const fs = new YDocFs(doc, new MemoryBlobStore())
  await fs.write(`Manuscript/01 One/${FOLDER_ID_FILE}`, '{"id":"one"}')
  await fs.write(`Manuscript/02 Two/${FOLDER_ID_FILE}`, '{"id":"two"}')
  await fs.write(
    'Manuscript/01 One/01 A.md',
    '---\nid: SA\ntype: scene\n---\n\nShe folded the letter twice.\n',
  )
  await fs.write('Manuscript/02 Two/01 B.md', '---\nid: SB\ntype: scene\n---\n\nThe door gave.\n')
  const store = new LedgerStore(fs)
  for (const s of ['SA', 'SB'])
    await store.update(
      s,
      (f) =>
        applyRun(f, {
          by: 'synopsis',
          readings: [{ subject: 'scene', key: 'synopsis', value: 'x', quote: 'twice' }],
          run: { text: 't', def: 'd', inputs: '', when: '1', ok: true },
        }).file,
    )
  return { doc, fs }
}

/** What the writer's device would send for a change, tried on the server's copy. */
async function tryAs(doc: Y.Doc, a: ProjectAccess, change: (fs: YDocFs) => Promise<void>) {
  const copy = new Y.Doc()
  Y.applyUpdate(copy, Y.encodeStateAsUpdate(doc))
  const before = Y.encodeStateVector(copy)
  await change(new YDocFs(copy, new MemoryBlobStore()))
  return updateAllowed(doc, Y.encodeStateAsUpdate(copy, before), a)
}

const keepFirst = (fs: YDocFs, scope: string) =>
  new LedgerStore(fs)
    .update(scope, (f) => updateReading(f, liveReadings(f)[0]!.id, (r) => keepReading(r))!.file)
    .then(() => {})
const mark = (fs: YDocFs, scope: string, by: string) =>
  new LedgerStore(fs)
    .update(
      scope,
      (f) =>
        addReadings(f, [{ by, subject: 'passage', key: 'clue', quote: 'twice', state: 'kept' }])
          .file,
    )
    .then(() => {})

describe('roles per reading', () => {
  it('editors and co-authors of a scene may keep its readings; others may not', async () => {
    const { doc } = await book()
    expect(await tryAs(doc, { role: 'editor' }, (fs) => keepFirst(fs, 'SA'))).toBe(true)
    expect(
      await tryAs(doc, { role: 'viewer', chapters: { one: 'coauthor' } }, (fs) =>
        keepFirst(fs, 'SA'),
      ),
    ).toBe(true)
    expect(
      await tryAs(doc, { role: 'viewer', chapters: { one: 'coauthor' } }, (fs) =>
        keepFirst(fs, 'SB'),
      ),
    ).toBe(false)
    expect(await tryAs(doc, { role: 'commenter', name: 'Ana' }, (fs) => keepFirst(fs, 'SA'))).toBe(
      false,
    )
    expect(await tryAs(doc, { role: 'viewer' }, (fs) => keepFirst(fs, 'SA'))).toBe(false)
  })

  it('a commenter adds and removes their own marks only', async () => {
    const { doc } = await book()
    const ana: ProjectAccess = { role: 'commenter', name: 'Ana' }
    expect(await tryAs(doc, ana, (fs) => mark(fs, 'SA', 'writer:Ana'))).toBe(true)
    expect(await tryAs(doc, ana, (fs) => mark(fs, 'SA', 'writer:Ben'))).toBe(false)
    // A ledger that does not exist yet can be started for a mark.
    expect(await tryAs(doc, ana, (fs) => mark(fs, 'NEW1', 'writer:Ana'))).toBe(true)
  })

  it('the device refuses what the role does not allow, before it reaches the document', async () => {
    const { fs } = await book()
    const role = new RoleFs(fs, () => ({ role: 'commenter', name: 'Ana' }), null)
    await mark(role as unknown as YDocFs, 'SA', 'writer:Ana')
    await expect(keepFirst(role as unknown as YDocFs, 'SA')).rejects.toBeInstanceOf(ReadOnlyError)
    expect(liveReadings(await new LedgerStore(fs).read('SA')).map((r) => r.by)).toEqual([
      'synopsis',
      'writer:Ana',
    ])
  })

  it('checks a change of text entry by entry', () => {
    const before = serializeLedger(emptyLedger('SA'))
    const after = serializeLedger(
      addReadings(emptyLedger('SA'), [
        { by: 'writer:Ana', subject: 'passage', key: 'lie', quote: 'q', state: 'kept' },
      ]).file,
    )
    const scenes = new Map([['SA', 'Manuscript/01 One/01 A.md']])
    expect(
      keyedWriteAllowed(
        { role: 'commenter', name: 'Ana' },
        ledgerPath('SA'),
        before,
        after,
        scenes,
      ),
    ).toBe(true)
    expect(keyedWriteAllowed({ role: 'commenter' }, ledgerPath('SA'), before, after, scenes)).toBe(
      false,
    )
    expect(
      keyedWriteAllowed({ role: 'commenter' }, 'Manuscript/x.md', before, after, scenes),
    ).toBeNull()
    void MemoryFs
  })
})
