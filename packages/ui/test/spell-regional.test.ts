// @vitest-environment node
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadModule } from 'hunspell-asm'
import { beforeAll, describe, expect, it } from 'vitest'
import { regionalWords } from '../src/spell/regional'

type Hunspell = {
  spell(w: string): boolean
  addWord(w: string): void
  addWordWithAffix(w: string, like: string): void
}

// The French dictionary as the app downloads it (Grammalecte, from the pinned package).
const fr = (f: string) => readFileSync(join(__dirname, '../node_modules/dictionary-fr', f))
let factory: Awaited<ReturnType<typeof loadModule>>
let n = 0
function french(): Hunspell {
  n++
  return factory.create(
    factory.mountBuffer(fr('index.aff'), `fr${n}.aff`),
    factory.mountBuffer(fr('index.dic'), `fr${n}.dic`),
  ) as Hunspell
}
function quebec(): Hunspell {
  const h = french()
  for (const [w, like] of regionalWords('fr-CA')) {
    if (like) h.addWordWithAffix(w, like)
    else h.addWord(w)
  }
  return h
}

beforeAll(async () => {
  factory = await loadModule()
})

describe('Quebec words', () => {
  it('are only words the French dictionary leaves out, each inflected like a word it knows', () => {
    const h = french()
    for (const [w, like] of regionalWords('fr-CA')) {
      expect(h.spell(w), w).toBe(false)
      if (like) expect(h.spell(like), like).toBe(true)
    }
  })

  it('pass in a Quebec project with their plurals, feminines and conjugations', () => {
    const h = quebec()
    for (const [w] of regionalWords('fr-CA')) expect(h.spell(w), w).toBe(true)
    for (const w of [
      'tounes',
      'piasses',
      'bébelles',
      'cossins',
      'cégépienne',
      'niaiseuse',
      'chialeuses',
      'smattes',
      'mautadite',
      'matantes',
      'ostinait',
      'gossait',
      'garrochés',
      'vargeons',
      'tataouinez',
    ])
      expect(h.spell(w), w).toBe(true)
  })

  it('take no forms their model would wrongly lend them', () => {
    const h = quebec()
    for (const w of ['cossine', 'tounez', 'icittes', 'gosserz']) expect(h.spell(w), w).toBe(false)
  })

  it('stay underlined in French from France, Belgium and Switzerland', () => {
    expect(regionalWords('fr-FR')).toEqual([])
    expect(regionalWords('fr-BE')).toEqual([])
    expect(regionalWords('fr-CH')).toEqual([])
    expect(regionalWords('en-CA')).toEqual([])
    const h = french()
    expect(h.spell('toune')).toBe(false)
  })
})
