import type { Finding } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  builtinAction,
  checkedRules,
  checkWorldRules,
  entryText,
  HOSTED_MODELS,
  ScriptedAdapter,
  type Book,
  type ModelHandle,
} from '../src'
import { makeBook, sceneId } from './helpers'

const profile = HOSTED_MODELS.find((m) => m.id === 'claude-sonnet-5-5')!.profile
const handle = (adapter: ScriptedAdapter): ModelHandle => ({
  adapter,
  id: 'scripted',
  name: 'Scripted',
  profile,
  route: 'key',
})
const job = () => ({ action: builtinAction('world-rules'), settings: {} })
const none = { text: JSON.stringify({ findings: [] }) }
const says = (message: string, quote: string) => ({
  text: JSON.stringify({ findings: [{ message, quote }] }),
})
const promptOf = (a: ScriptedAdapter, i = 0) => JSON.stringify(a.requests[i]!.messages[0]!.content)

const BROKEN = 'She lit the lamp with salt-craft at noon.'

/** The helper's book, with the rule named in The Harbour and not in The Wheelhouse. */
async function ruleBook(language: 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' = 'en') {
  const b = await makeBook(language)
  const harbour = sceneId(b, 'The Harbour')
  await b.vault.saveScene(harbour, `${BROKEN} Mara paid nothing for it.`)
  const rule = await b.world!.create('lore', 'Salt magic', {
    aliases: ['salt-craft'],
    rule: 'Salt magic works only after dark.',
    limits: 'Three workings a night.',
    costs: 'A year of memory for each working.',
    examples: 'The lighthouse of Vey.',
    check: true,
  })
  return { b, harbour, rule }
}

describe('checkedRules', () => {
  it('holds lore entries the writer switched on and left visible to Shiro', async () => {
    const { b, rule } = await ruleBook()
    await b.world!.create('lore', 'Off', { rule: 'Ignored while off.' })
    await b.world!.create('lore', 'Secret rule', {
      rule: 'Hidden from Shiro.',
      check: true,
      include: 'never',
    })
    await b.world!.create('lore', 'Later rule', {
      rule: 'From book 3.',
      check: true,
      first_book: 3,
    })
    await b.world!.create('lore', 'No words yet', { check: true })
    await b.world!.create('place', 'A checked place', { rule: 'Not lore.', check: true })
    expect(checkedRules(b).map((e) => e.id)).toEqual([rule.id])
  })
})

describe('checkWorldRules', () => {
  it('sends the rule, its limits and costs with only the scenes that name it', async () => {
    const { b } = await ruleBook()
    const a = new ScriptedAdapter([none])
    const r = await checkWorldRules(handle(a), b, job(), [])
    expect(r.ok).toBe(true)
    expect(a.requests).toHaveLength(1)
    const p = promptOf(a)
    expect(p).toContain('Salt magic works only after dark.')
    expect(p).toContain('Three workings a night.')
    expect(p).toContain('A year of memory for each working.')
    expect(p).toContain(BROKEN)
    expect(p).not.toContain('Rousse kept his eyes')
  })

  it('finds a scene by the rule’s alias as well as its name', async () => {
    const { b } = await ruleBook()
    const wheelhouse = sceneId(b, 'The Wheelhouse')
    await b.vault.saveScene(wheelhouse, 'Rousse spoke of Salt magic.')
    const a = new ScriptedAdapter([none])
    await checkWorldRules(handle(a), b, job(), [])
    // The Harbour says only `salt-craft`, The Wheelhouse only the name.
    expect(promptOf(a)).toContain(BROKEN)
    expect(promptOf(a)).toContain('Rousse spoke of Salt magic.')
  })

  it('finds a scene that names the rule mid-sentence, in lower case', async () => {
    const b = await makeBook()
    await b.vault.saveScene(sceneId(b, 'The Harbour'), 'At noon she worked salt magic again.')
    await b.world!.create('lore', 'Salt magic', { rule: 'Only after dark.', check: true })
    const a = new ScriptedAdapter([none])
    await checkWorldRules(handle(a), b, job(), [])
    expect(a.requests).toHaveLength(1)
    expect(promptOf(a)).toContain('At noon she worked salt magic again.')
  })

  it('does not take a word that only contains the rule’s name for the rule', async () => {
    const b = await makeBook()
    await b.vault.saveScene(sceneId(b, 'The Harbour'), 'She saw the saltmarsh and the seawall.')
    await b.world!.create('lore', 'Salt', { rule: 'Only after dark.', check: true })
    const a = new ScriptedAdapter([])
    await checkWorldRules(handle(a), b, job(), [])
    expect(a.requests).toHaveLength(0)
  })

  it('makes no call when no scene names the rule', async () => {
    const b = await makeBook()
    await b.world!.create('lore', 'Salt magic', { rule: 'Only after dark.', check: true })
    const a = new ScriptedAdapter([])
    const r = await checkWorldRules(handle(a), b, job(), [])
    expect(a.requests).toHaveLength(0)
    expect(r).toMatchObject({ ok: true, findings: [] })
  })

  it('never sends a scene hidden from Shiro', async () => {
    const { b, harbour } = await ruleBook()
    await b.vault.saveScene(harbour, BROKEN, { ai: 'never' })
    const a = new ScriptedAdapter([])
    await checkWorldRules(handle(a), b, job(), [])
    expect(a.requests).toHaveLength(0)
  })

  it('reads each chapter in its own call', async () => {
    const { b } = await ruleBook()
    const two = await b.vault.createFolder(b.vault.manuscript.id, 'Chapter 2')
    const s = await b.vault.createScene(two.id, 'The Tower')
    await b.vault.saveScene(s.id, 'In the tower, salt-craft failed her.')
    const a = new ScriptedAdapter([none, none])
    await checkWorldRules(handle(a), b, job(), [])
    expect(a.requests).toHaveLength(2)
    expect(promptOf(a, 0)).not.toContain('In the tower')
    expect(promptOf(a, 1)).toContain('In the tower')
    expect(promptOf(a, 1)).not.toContain(BROKEN)
  })

  it('reports a finding about the rule, at the passage it quotes', async () => {
    const { b, harbour, rule } = await ruleBook()
    const a = new ScriptedAdapter([says('Salt magic is worked at noon.', BROKEN)])
    const { findings } = await checkWorldRules(handle(a), b, job(), [])
    expect(findings).toHaveLength(1)
    expect(findings[0]).toMatchObject({
      check: 'world-rules',
      severity: 'warning',
      message: 'Salt magic is worked at noon.',
      passages: [{ scene: harbour, title: 'The Harbour', quote: BROKEN }],
      subjects: [rule.id],
      by: 'ai',
    })
  })

  it('drops a finding whose quote is not in the scenes it read', async () => {
    const { b } = await ruleBook()
    const a = new ScriptedAdapter([says('Made up.', 'Words that are nowhere.')])
    const r = await checkWorldRules(handle(a), b, job(), [])
    expect(r.findings).toEqual([])
    expect(r.dropped).toBe(1)
  })

  it('gives two rules broken by one passage a finding each', async () => {
    const { b } = await ruleBook()
    await b.world!.create('lore', 'The lamp law', {
      aliases: ['the lamp'],
      rule: 'No lamp is lit at noon.',
      check: true,
    })
    const a = new ScriptedAdapter([says('First.', BROKEN), says('Second.', BROKEN)])
    const { findings } = await checkWorldRules(handle(a), b, job(), [])
    expect(new Set(findings.map((f) => f.id)).size).toBe(2)
  })

  it('keeps a rule’s last findings when its call fails, and says so', async () => {
    const { b, rule } = await ruleBook()
    const before: Finding = {
      id: 'old',
      check: 'world-rules',
      severity: 'warning',
      message: 'Earlier finding.',
      passages: [],
      subjects: [rule.id],
      by: 'ai',
    }
    const failing = new ScriptedAdapter([
      () => {
        throw new Error('down')
      },
    ])
    const r = await checkWorldRules(handle(failing), b, job(), [before])
    expect(r.ok).toBe(false)
    expect(r.findings.map((f) => f.id)).toEqual(['old'])
  })

  it('replaces a rule’s findings when it reads again, and forgets a rule switched off', async () => {
    const { b, rule } = await ruleBook()
    const of = (id: string, subject: string): Finding => ({
      id,
      check: 'world-rules',
      severity: 'warning',
      message: id,
      passages: [],
      subjects: [subject],
      by: 'ai',
    })
    const r = await checkWorldRules(handle(new ScriptedAdapter([none])), b, job(), [
      of('stale', rule.id),
      of('switched-off', 'some-other-entry'),
    ])
    expect(r).toMatchObject({ ok: true, findings: [] })
  })

  it('uses the French prompt in a French book', async () => {
    const { b } = await ruleBook('fr')
    const a = new ScriptedAdapter([none])
    await checkWorldRules(handle(a), b, job(), [])
    expect(promptOf(a)).toContain('La règle')
    expect(promptOf(a)).not.toContain('The rule')
  })
})

describe('what Shiro reads of a rule', () => {
  it('does not see the switch or the tracker link as facts of the world', async () => {
    const b: Book = await makeBook()
    const e = await b.world!.create('lore', 'Salt magic', {
      rule: 'Only after dark.',
      check: true,
      tracker: 'resources',
    })
    const text = entryText(b, e)
    expect(text).toContain('rule: Only after dark.')
    expect(text).not.toContain('check:')
    expect(text).not.toContain('tracker:')
  })
})
