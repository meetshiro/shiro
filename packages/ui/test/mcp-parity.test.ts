import { PARITY, TOOL_META } from '@shiro/ai'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

// Parity with a writer (docs/agents/mcp.md section 9): every command of the command palette, every
// page of Settings and every Publish tab names the MCP tools that reach it, or the sentence that
// keeps it with the writer. A new command, page or tab fails here until its author answers.
const src = resolve(__dirname, '../src')
const read = (path: string) => readFileSync(resolve(src, path), 'utf8')
const quoted = (s: string) => [...s.matchAll(/'([\w-]+)'/g)].map((m) => m[1]!)

/** The palette's commands: each literal id, and each family made from one template (`go-*`). */
function paletteIds(): string[] {
  const text = read('components/shell/CommandPalette.vue')
  const literal = [...text.matchAll(/\bid: '([^']+)'/g)].map((m) => m[1]!)
  const families = [...text.matchAll(/\bid: `([a-z][\w-]*-)\$\{/g)].map((m) => `${m[1]}*`)
  return [...new Set([...literal, ...families])]
}

/** Settings pages (You's groups, and pages reached from them) and the book's own settings (BOOK_SETTINGS in the router). */
function settingsIds(): string[] {
  const view = read('views/UserView.vue')
  const device = /const device = \[([^\]]*)\]/.exec(view)?.[1] ?? ''
  const reached = /const reached = \[([^\]]*)\]/.exec(view)?.[1] ?? ''
  const groups = /const groups = \{([\s\S]*?)\n\} as const/.exec(view)?.[1] ?? ''
  const pages = [...groups.matchAll(/\[([^\]]*)\]/g)].flatMap((m) => quoted(m[1]!))
  const book = /BOOK_SETTINGS = \[([^\]]*)\]/.exec(read('router.ts'))?.[1] ?? ''
  return [...new Set([...quoted(device), ...quoted(reached), ...pages, ...quoted(book)])]
}

/** Publish's tabs: the lists PublishLens draws, and Series, which a book in a series adds. */
function publishIds(): string[] {
  const lens = read('views/lenses/PublishLens.vue')
  const lists = [...lens.matchAll(/const ([A-Z]+) = \[([^\]]*)\] as const/g)].flatMap((m) =>
    quoted(m[2]!),
  )
  const added = [...lens.matchAll(/\(\[('[\w-]+'(?:, '[\w-]+')*)\] as const\)/g)].flatMap((m) =>
    quoted(m[1]!),
  )
  return [...new Set([...lists, ...added])]
}

const capabilities = () => [
  ...paletteIds().map((id) => `palette:${id}`),
  ...settingsIds().map((id) => `settings:${id}`),
  ...publishIds().map((id) => `publish:${id}`),
]

describe('MCP parity manifest', () => {
  it('reads the app’s commands, pages and tabs', () => {
    // A guard on the parsing itself: an empty list would pass every check below.
    expect(paletteIds()).toEqual(expect.arrayContaining(['new-scene', 'snapshot', 'go-*']))
    expect(settingsIds()).toEqual(expect.arrayContaining(['agents', 'appearance', 'labels']))
    expect(publishIds()).toEqual(expect.arrayContaining(['details', 'series', 'trash']))
  })

  it('has an entry for every command, settings page and Publish tab', () => {
    const missing = capabilities().filter((k) => !(k in PARITY))
    expect(missing, 'Add these to packages/ai/src/mcp/parity.ts').toEqual([])
  })

  it('has no entry for something the app no longer has', () => {
    const known = new Set(capabilities())
    expect(Object.keys(PARITY).filter((k) => !known.has(k))).toEqual([])
  })

  it('names only tools that exist, or one sentence for the writer', () => {
    for (const [key, p] of Object.entries(PARITY)) {
      if ('tools' in p) {
        expect(p.tools.length, key).toBeGreaterThan(0)
        for (const tool of p.tools) expect(TOOL_META, `${key}: ${tool}`).toHaveProperty(tool)
      } else {
        expect(p.writer.trim(), key).toMatch(/^[A-Z][^\n]*\.$/)
      }
    }
  })
})
