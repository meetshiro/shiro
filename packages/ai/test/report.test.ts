import { describe, expect, it } from 'vitest'
import { aiUseReport, applyAll, newChangeSet, PROVENANCE_FILE, type ChangeSet } from '../src'
import { makeBook, sceneId } from './helpers'

function textOp(
  cs: ChangeSet,
  scene: string,
  old: string,
  next: string,
  origin: 'generated' | 'assisted',
) {
  cs.ops.push({ kind: 'text', scene, title: 't', old, new: next, origin })
  cs.opState.push('waiting')
}

describe('AI use report', () => {
  it('is empty with no AI text', async () => {
    const b = await makeBook()
    const r = await aiUseReport(b.vault)
    expect(r.aiUse).toBe('none')
    expect(r.kdp).toEqual({ extent: 'none', editing: null })
    expect(r.words).toBeGreaterThan(0)
  })

  it('counts generated and assisted text still in the book', async () => {
    const b = await makeBook()
    const harbour = sceneId(b, 'The Harbour')
    const cs = newChangeSet('Draft', 'Claude', ['Your voice'])
    textOp(
      cs,
      harbour,
      '“You’re late,” Joss said.',
      '“You’re late,” Joss said. The rain came sideways off the sea. Nobody moved to help her.',
      'generated',
    )
    textOp(cs, harbour, 'as the storm broke', 'as the first storm broke', 'assisted')
    await applyAll(b, cs)
    const r = await aiUseReport(b.vault)
    expect(r.generated.kept).toBe(12)
    expect(r.assisted.kept).toBeGreaterThan(0)
    expect(r.aiUse).toBe('generated')
    expect(r.kdp).toEqual({ extent: 'some', editing: 'minimal' })
    expect(r.models[0]!.name).toBe('Claude')
    expect(r.skills).toEqual(['Your voice'])
    expect(r.scenes.map((s) => s.title)).toEqual(['The Harbour'])
  })

  it('keeps edited text generated and drops text the writer removed', async () => {
    const b = await makeBook()
    const harbour = sceneId(b, 'The Harbour')
    const cs = newChangeSet('Draft', 'Claude')
    textOp(
      cs,
      harbour,
      '“You’re late,” Joss said.',
      '“You’re late,” Joss said. The rain came sideways off the cold grey sea that night. Nobody moved to help her at all.',
      'generated',
    )
    await applyAll(b, cs)
    const body = (await b.vault.readScene(harbour)).body
    await b.vault.saveScene(
      harbour,
      body
        .replace('cold grey sea that night', 'cold grey sea all that night')
        .replace(' Nobody moved to help her at all.', ''),
    )
    const r = await aiUseReport(b.vault)
    expect(r.generated.kept).toBe(0)
    expect(r.generated.edited).toBe(11)
    expect(r.kdp.editing).toBe('extensive')
  })

  it('skips a torn line in the log', async () => {
    const b = await makeBook()
    await b.vault.fs.write(PROVENANCE_FILE, '{"scene":"x"\n')
    expect((await aiUseReport(b.vault)).aiUse).toBe('none')
  })
})
