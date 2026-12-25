import { MemoryFs, Vault, World } from '@shiro/core'
import { runShiroTool, type Book, type McpHost } from '@shiro/ai'
import { describe, expect, it } from 'vitest'
import { fillSample } from '../src/onboarding/samples'
import { heronVault } from '../src/onboarding/samples/heron'

// What Claude does on "The Light at Heron Point" over Shiro's connector, on the sample itself:
// quotes without the book's italics, an export of the book as an EPUB, a fix to a locked entry.

async function heron() {
  const fs = new MemoryFs()
  await fillSample(heronVault(), fs)
  const vault = await Vault.open(fs)
  const book: Book = {
    vault,
    world: await World.open(fs, 'World'),
    book: 1,
    cast: [],
  }
  const saved: string[] = []
  const host: McpHost = {
    client: 'Claude',
    clientId: 'claude',
    book: async () => book,
    saveExport: async (name) => {
      saved.push(name)
      return `https://api.test/f/short (download link, works for an hour)`
    },
  }
  // As Claude calls them over MCP (the call itself, not a client in between).
  const call = (name: string, args: Record<string, unknown>) => runShiroTool(host, name, args)
  return { book, saved, call }
}

describe('Claude on The Light at Heron Point', () => {
  it('finds the Petrel without its italics, and keeps them', async () => {
    const { book, call } = await heron()
    const scene = book.vault
      .scenes()
      .find((s) => book.vault.bodyOf(s.id).includes('He brought the *Petrel* in'))!
    const r = await call('edit', {
      action: 'replace',
      scene: scene.id,
      old: 'He brought the Petrel in to the old slip',
      new: 'He ran the Petrel in to the old slip',
    })
    expect(r.ok).toBe(true)
    expect(book.vault.bodyOf(scene.id)).toContain('He ran the *Petrel* in to the old slip')
  })

  it('exports the book as one EPUB, with one line to say where', async () => {
    const { saved, call } = await heron()
    const r = await call('export', { action: 'export', edition: 'ebook' })
    expect(r.ok).toBe(true)
    expect(saved).toEqual(['The Light at Heron Point (Ebook).epub'])
    expect(r.text.trim().split('\n')).toHaveLength(1)
    expect(r.text).toMatch(/^Exported The Light at Heron Point \(Ebook\)\.epub: https:/)
  })

  it('tells Claude to suggest a fix to the locked logbook instead of failing', async () => {
    const { book, call } = await heron()
    const input = { action: 'update', name: 'Logbook 1998', notes: 'Kept by Émile Aubry alone.' }
    const r = await call('entries', input)
    expect(r.ok).toBe(true)
    expect(r.text).toContain('Logbook 1998 is locked by the writer')
    expect(r.text).toContain('call suggest with tool "entries"')
    // Left as the writer locked it (the suggestion itself: packages/ai/test/mcp-views.test.ts).
    expect(book.world!.find('Logbook 1998')!.body).not.toContain('Émile Aubry alone')
  })
})
