import { describe, expect, it } from 'vitest'
import {
  LinkIndex,
  linkTargets,
  MemoryFs,
  parseWikiLinks,
  relink,
  renameLinks,
  Vault,
} from '../src'

const scene = (id: string, fields = '') => `---\nid: ${id}\ntype: scene\n${fields}---\n\nText.\n`
const project = JSON.stringify({ title: 'Salt', type: 'novel', language: 'en' })

describe('renaming to a title a link cannot spell', () => {
  it('writes links that still lead to it, and show its title', async () => {
    const out = renameLinks(
      'See [[Draft]] and [[Draft|it]] and [[Draft#Part]].',
      ['Draft'],
      'Draft #2',
    )
    expect(out.body).toBe(
      'See [[Draft 2|Draft #2]] and [[Draft 2|it]] and [[Draft 2#Part|Draft #2]].',
    )
    const fs = new MemoryFs({
      '.shiro/project.json': project,
      'Manuscript/01 A/01 Draft.md': scene('S1'),
      'Manuscript/01 A/02 Other.md': '---\nid: S2\ntype: scene\n---\n\nSee [[Draft]].\n',
    })
    const v = await Vault.open(fs)
    await v.rename('S1', 'Draft #2')
    await relink(v, null, ['Draft', '01 Draft'], 'Draft #2')
    const body = (await v.readScene('S2')).body
    const [link] = parseWikiLinks(body)
    expect(new LinkIndex(linkTargets(v, [])).resolve(link!.target)?.id).toBe('S1')
    expect(body).toContain('Draft #2')
  })

  it('writes an ordinary title as before', () => {
    expect(renameLinks('See [[Draft]] and [[Draft|it]].', ['Draft'], 'Final').body).toBe(
      'See [[Final]] and [[Final|it]].',
    )
  })
})
