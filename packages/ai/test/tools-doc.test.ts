import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const doc = () => readFileSync(new URL('../../../docs/agents/tools.md', import.meta.url), 'utf8')

describe('the agent tool reference (docs/agents/tools.md)', () => {
  it('is generated from the MCP server: the file is up to date', () => {
    expect(() =>
      execFileSync('node', ['scripts/tools-doc.mjs', '--check'], {
        cwd: new URL('..', import.meta.url),
        stdio: 'pipe',
      }),
    ).not.toThrow()
  }, 120_000)

  it('lists the tools only Shiro’s view calls, apart and marked as such', () => {
    const text = doc()
    const section = text.indexOf('\n## Called only by Shiro’s view\n')
    expect(section).toBeGreaterThan(0)
    const after = text.slice(section)
    for (const name of ['review_apply', 'review_reject']) {
      expect(after).toContain(`\n### ${name} (view only)\n`)
      // Nowhere among the tools the model calls.
      expect(text.slice(0, section)).not.toContain(`## ${name}`)
    }
    expect(after).toContain('never the model')
    // The view's own reading tools stay among the others: the model calls them.
    expect(text.slice(0, section)).toContain('\n## review (read only)\n')
  })
})
