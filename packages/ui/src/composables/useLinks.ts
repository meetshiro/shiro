import {
  backlinks,
  fold,
  LinkIndex,
  linkMentions,
  linkSources,
  linkTargets,
  unlinkedMentions,
  type Backlink,
  type LinkTarget,
  type UnlinkedMention,
} from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useWorkspaceStore } from '../stores/workspace'

/** A row of the `[[` menu. */
export interface LinkOption {
  target: LinkTarget
  /** Scenes, Notes, then the World's or Research's kinds. */
  group: 'scene' | 'note' | 'entry' | 'source'
  detail: string
}

/**
 * Wikilinks between scenes, notes and entries (core `links.ts`): what a link points to, the `[[`
 * menu's choices, "Linked from" and unlinked mentions, and turning mentions into links.
 */
export function useLinks() {
  const workspace = useWorkspaceStore()
  const router = useRouter()
  const { t } = useI18n()

  // Every page, mind maps, whiteboards, diagrams and pictures included: each one can be linked to
  // (docs/specs/2026-12-06-carnet.md, "Links and search").
  const entries = () => workspace.world?.list(undefined, { pages: true }) ?? []
  const index = computed(() => {
    void workspace.version
    void workspace.worldVersion
    return new LinkIndex(linkTargets(workspace.vault, entries()))
  })
  /** Changes when a title or name does, for editors to draw their links again. */
  const signature = computed(() =>
    index.value.targets.map((x) => `${x.id}:${x.title}:${x.aliases.join(',')}`).join('\n'),
  )

  function detail(x: LinkTarget): string {
    const v = workspace.vault
    if (x.kind === 'entry') return t(`world.kind.${x.entryKind}`)
    if (x.kind === 'note') return t('links.note')
    const parent = v?.parentOf(x.id)
    return parent && parent !== v?.manuscript ? parent.title : t('links.scene')
  }
  const groupOf = (x: LinkTarget): LinkOption['group'] =>
    x.kind === 'entry' ? (x.entryKind === 'source' ? 'source' : 'entry') : x.kind

  /** The menu's choices for the words typed, best first; `self` (the open document) left out. */
  function options(query: string, self: string | null, limit = 40): LinkOption[] {
    const q = fold(query.trim())
    const ranked: { o: LinkOption; rank: number }[] = []
    for (const x of index.value.targets) {
      if (x.id === self) continue
      const names = [x.title, ...x.aliases].map(fold)
      let rank = q ? Infinity : 2
      for (const n of names) {
        if (n === q) rank = Math.min(rank, 0)
        else if (n.startsWith(q)) rank = Math.min(rank, 1)
        else if (n.split(/[\s'-]+/).some((w) => w.startsWith(q))) rank = Math.min(rank, 2)
        else if (n.includes(q)) rank = Math.min(rank, 3)
      }
      if (rank === Infinity) continue
      ranked.push({ o: { target: x, group: groupOf(x), detail: detail(x) }, rank })
    }
    // Stable within a rank: entries, notes, then scenes in reading order.
    return ranked
      .sort((a, b) => a.rank - b.rank)
      .slice(0, limit)
      .map((r) => r.o)
  }

  const sources = () => linkSources(workspace.vault, entries())
  const graph = computed(() => {
    void workspace.version
    void workspace.worldVersion
    void workspace.textChange
    return backlinks(sources(), index.value)
  })

  /** What links to a scene, note or entry. */
  function linkedFrom(id: string): Backlink[] {
    return graph.value.get(id) ?? []
  }
  /** Its name written elsewhere without a link. */
  function unlinked(id: string): UnlinkedMention[] {
    void graph.value
    const x = index.value.get(id)
    return x ? unlinkedMentions(x, sources()) : []
  }

  /**
   * Turns mentions of `id` into links, in the documents they are in. `flush` saves what an open
   * editor holds first. Returns how many links were made.
   */
  async function link(id: string, spans: UnlinkedMention[]): Promise<number> {
    const x = index.value.get(id)
    const v = workspace.vault
    const w = workspace.world
    if (!x || !spans.length) return 0
    let total = 0
    const byDoc = new Map<string, UnlinkedMention[]>()
    for (const s of spans) byDoc.set(s.id, [...(byDoc.get(s.id) ?? []), s])
    for (const [doc, list] of byDoc) {
      const entry = w?.get(doc)
      const body = entry ? entry.body : (v?.bodyOf(doc) ?? '')
      const r = linkMentions(body, list, x, index.value)
      if (!r.count) continue
      if (entry) await w!.update(doc, {}, r.body)
      else if (v?.node(doc)) await v.saveScene(doc, r.body, {}, { record: false })
      total += r.count
    }
    if (total) {
      workspace.touch()
      workspace.touchWorld()
      workspace.textChange++
    }
    return total
  }

  /** Opens a scene or note in Write, an entry in World or Research. */
  function open(id: string) {
    const pid = workspace.currentId
    if (!pid) return
    if (workspace.vault?.node(id)) {
      void router.push({
        name: 'lens',
        params: { projectId: pid, lens: 'write' },
        query: { scene: id },
      })
      return
    }
    const lens = workspace.world?.root === 'Research' ? 'research' : 'world'
    void router.push({ name: 'lens', params: { projectId: pid, lens }, query: { entry: id } })
  }

  return { index, signature, options, linkedFrom, unlinked, link, open, detail }
}
