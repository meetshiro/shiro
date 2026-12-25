import { describe, expect, it } from 'vitest'
import { done, failed, json, needsConfirmation } from '../src/mcp/registry'

// Claude reads structuredContent alone when a result has it: a text-only answer must be there too.
describe('MCP results for clients that read structured content alone', () => {
  it('carries the text beside the status', () => {
    expect(done('Chapter 1: 3,345 words').structuredContent).toEqual({
      status: 'done',
      text: 'Chapter 1: 3,345 words',
    })
    expect(failed('No scene "x".').structuredContent).toMatchObject({
      status: 'error',
      text: 'No scene "x".',
    })
    expect(needsConfirmation('Delete it?', 'trash').structuredContent).toMatchObject({
      status: 'needs_confirmation',
      question: 'Delete it?',
    })
    expect(needsConfirmation('Delete it?', 'trash').structuredContent?.text).toContain(
      'Ask the writer',
    )
  })

  it('does not repeat the text when the result carries its own data', () => {
    const r = json({ projects: 2 })
    expect(r.structuredContent).toEqual({ status: 'done', result: { projects: 2 } })
    expect(r.content[0]).toMatchObject({ type: 'text' })
  })
})
