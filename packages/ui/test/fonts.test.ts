import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(__dirname, '..')
const require = createRequire(resolve(root, 'package.json'))
const fontsCss = readFileSync(resolve(root, 'src/styles/fonts.css'), 'utf8')
const imports = [...fontsCss.matchAll(/@import\s+'([^']+)'/g)].map((m) => m[1]!)

/** Every @font-face of the imported files, with the descriptors a browser matches on. */
function faces() {
  return imports.flatMap((spec) =>
    [...readFileSync(require.resolve(spec), 'utf8').matchAll(/@font-face\s*{([^}]*)}/g)].map(
      (m) => {
        const get = (k: string) => new RegExp(`${k}:\\s*([^;]+);`).exec(m[1]!)?.[1]?.trim()
        return {
          spec,
          key: `${get('font-family')} ${get('font-style')} ${get('font-weight')}`,
          range: get('unicode-range'),
        }
      },
    ),
  )
}

describe('bundled fonts', () => {
  it('imports some fonts', () => {
    expect(imports.length).toBeGreaterThan(10)
  })

  // Two faces with the same family, style and weight and no unicode-range both claim every
  // character. Chromium then shapes À from the Latin Extended subset, which has A and a combining
  // grave but no À, and draws "A`".
  it('gives every face that shares its family, style and weight a unicode-range', () => {
    const all = faces()
    const shared = all.filter((f) => all.filter((g) => g.key === f.key).length > 1)
    expect(shared.filter((f) => !f.range).map((f) => `${f.key} (${f.spec})`)).toEqual([])
  })
})
