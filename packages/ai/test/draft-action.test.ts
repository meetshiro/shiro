import { describe, expect, it } from 'vitest'
import {
  draftAction,
  draftPrompt,
  draftText,
  HOSTED_MODELS,
  ScriptedAdapter,
  type ModelHandle,
} from '../src'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({ adapter, id: 'm', name: 'M', profile })

const FILE = `---
id: stronger-verbs
kind: rewrite
title: Stronger verbs
title_fr: Verbes forts
description: Swaps a weak verb and its adverb for one strong verb.
description_fr: Remplace un verbe faible et son adverbe par un verbe fort.
surfaces: [selection, command]
input:
  selection: required
  scope: selection
---

Rewrite the passage. Replace each weak verb and the adverb that props it up with one strong verb. Keep everything else. Write in {{language}}.

<<<
{{selection}}
>>>
`

describe('Describing an action to Shiro', () => {
  it('asks with the writer’s words, the taken ids and Shiro’s own files as examples', () => {
    const p = draftPrompt('Cut adverbs', ['tighter', 'fewer-adverbs'])
    expect(p).toContain('<<<\nCut adverbs\n>>>')
    expect(p).toContain('These ids are taken: tighter, fewer-adverbs')
    expect(p).toContain('id: tighter')
    expect(p).toContain('{{selection}}')
  })

  it('reads the file the model writes as the writer’s own action', async () => {
    const a = new ScriptedAdapter([{ text: '```markdown\n' + FILE + '```' }])
    const d = await draftAction(handle(a), 'Replace weak verbs and their adverbs')
    expect(d.ok).toBe(true)
    if (!d.ok) return
    expect(d.action.id).toBe('stronger-verbs')
    expect(d.action.kind).toBe('rewrite')
    expect(d.action.titleFr).toBe('Verbes forts')
    expect(d.action.surfaces).toEqual(['selection', 'command'])
    expect(d.action.plugin).toBe('library')
    expect(d.text.startsWith('---\nid: stronger-verbs')).toBe(true)
  })

  it('says what is wrong with a file it cannot read', async () => {
    const a = new ScriptedAdapter([{ text: 'Sure! Here it is:\n---\nkind: rewrite\n---\nDo it.' }])
    const d = await draftAction(handle(a), 'Something')
    expect(d.ok).toBe(false)
    if (d.ok) return
    expect(d.problems.map((p) => p.message).join(' ')).toContain('"id" is required')
  })

  it('keeps the file without words around it', () => {
    expect(draftText('Here you go.\n---\nid: x\n---\nBody')).toBe('---\nid: x\n---\nBody\n')
  })
})
