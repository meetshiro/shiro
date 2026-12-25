import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Never lose a file (docs/files/never-lose-a-file.md): a writer's file leaves its place through the
 * trash (`trashAside`, `vault.trash`), never `fs.remove`. These are the outright removals that
 * exist, each reviewed: caches made again, files the code itself wrote moments before, the trash's
 * own emptying, entries moved elsewhere first. A new one fails here: use `trashAside`, or add it
 * with the reason it cannot lose anything the writer made.
 */
const ALLOWED: Record<string, number> = {
  'ai/src/agent/conversation.ts': 1,
  'ai/src/agent/skills.ts': 2,
  // A settled proposal: Shiro's own record of an agent's request, kept in the settled log.
  'ai/src/mcp/proposals.ts': 1,
  'core/src/alternatives.ts': 7,
  'core/src/authorship.ts': 2,
  'core/src/compile/editions.ts': 1,
  'core/src/compile/styles.ts': 1,
  'core/src/history.ts': 2,
  // Filed items, plus a link card's picture: Shiro fetched it from the page and can fetch it again.
  'core/src/inbox.ts': 4,
  'core/src/revisions.ts': 2,
  // What With AI's steps waited with (.shiro/setting-up.json), once Make the book has written it
  // into the book: characters, synopsis, the braindump as a note (docs/start-with-ai).
  'core/src/setting-up.ts': 1,
  'core/src/story/ledger.ts': 1,
  'core/src/structures/book.ts': 1,
  'core/src/sync/keyed.ts': 1,
  'core/src/sync/private.ts': 1,
  'core/src/sync/roles.ts': 2,
  'core/src/translations.ts': 1,
  'core/src/vault/trash.ts': 3,
  'core/src/vault/vault.ts': 3,
  'core/src/world/customkinds.ts': 2,
  // A book's World leaving it for its cloud series: copied (liftWorld) or merged (joinSeries)
  // into the series' document first, as the desktop's series_join drops it after the merge.
  'core/src/world/cloud-series.ts': 2,
  'core/src/world/merge.ts': 4,
  'core/src/world/world.ts': 6,
  'ui/src/components/write/ShiroInline.vue': 1,
  'ui/src/stores/actions.ts': 1,
  'ui/src/stores/meaning.ts': 1,
  'ui/src/stores/nextScenes.ts': 1,
  // With AI's outline while the writer looks at it (.shiro/outline-draft.json), Shiro's own copy
  // of what the sheet shows: gone once Keep has written it into the book as chapters and scenes,
  // or the writer has left the outline step (docs/start-with-ai).
  'ui/src/stores/outlineDraft.ts': 1,
  'ui/src/stores/plugins.ts': 2,
}

const ROOT = join(__dirname, '..', '..')
const CALL = /(\bfs|\.fs|\bshared|\binto|\bto|\bfrom)\.remove\(/g

function sources(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) out.push(...sources(p))
    else if (/\.(ts|vue)$/.test(name) && !/\.test\.ts$/.test(name)) out.push(p)
  }
  return out
}

describe('outright removals', () => {
  it('only where each was reviewed', () => {
    const found: Record<string, number> = {}
    for (const pkg of ['core/src', 'ui/src', 'ai/src'])
      for (const f of sources(join(ROOT, pkg))) {
        const n = readFileSync(f, 'utf8').match(CALL)?.length ?? 0
        if (n) found[relative(ROOT, f).split('\\').join('/')] = n
      }
    for (const [file, n] of Object.entries(found))
      expect(
        n,
        `${file}: ${n} outright removals, ${ALLOWED[file] ?? 0} reviewed`,
      ).toBeLessThanOrEqual(ALLOWED[file] ?? 0)
  })
})
