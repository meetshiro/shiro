import {
  citationStyleOf,
  findMentions,
  isNoteStyle,
  parseCitations,
  renderInText,
  renderNote,
  renderReference,
  sourceItem,
  sourceKey,
  type CslItem,
} from '@shiro/core'
import type { CitationView, ReferencesOptions } from '@shiro/editor'
import { useI18n } from 'vue-i18n'
import { formatKeys, usePlatform } from '../platform'
import { useWorkspaceStore } from '../stores/workspace'
import { useLinks } from './useLinks'

/**
 * What the editor needs to show mentions, wikilinks and citations for one scene. The functions read the
 * workspace each time they run, so a refresh picks up World and source changes.
 */
export function useReferences(sceneId: () => string | null): Partial<ReferencesOptions> {
  const workspace = useWorkspaceStore()
  const { t } = useI18n()
  const platform = usePlatform()
  const links = useLinks()

  const sources = () => {
    const map = new Map<string, CslItem>()
    for (const e of workspace.world?.list('source') ?? []) {
      const k = sourceKey(e)
      if (k) map.set(k, sourceItem(e))
    }
    return map
  }

  /** Citations in the scenes of this chapter before this one, for note numbers per chapter. */
  function notesBefore(): { count: number; previous: string | null; seen: Set<string> } {
    const v = workspace.vault
    const id = sceneId()
    const out = { count: 0, previous: null as string | null, seen: new Set<string>() }
    if (!v || !id) return out
    const parent = v.parentOf(id)
    for (const n of parent?.children ?? []) {
      if (n.id === id) break
      if (n.kind !== 'scene') continue
      for (const c of parseCitations(v.bodyOf(n.id))) {
        out.count++
        c.items.forEach((i) => out.seen.add(i.key))
        out.previous = c.items.length === 1 ? c.items[0]!.key : null
      }
    }
    return out
  }

  return {
    mentions: (text) => findMentions(text, workspace.matcher),
    describe: (id) => {
      const e = workspace.world?.get(id)
      return e
        ? t('world.mention', {
            name: e.name,
            kind: t(`world.kind.${e.kind}`),
            keys: formatKeys('mod', platform.mac),
          })
        : ''
    },
    citations: (blocks) => {
      const v = workspace.vault
      if (!v || !workspace.world || workspace.world.root !== 'Research') return []
      const style = citationStyleOf(v.project)
      const lang = v.project.language
      const lookup = sources()
      const get = (k: string) => lookup.get(k)
      const note = isNoteStyle(style)
      const before = note ? notesBefore() : { count: 0, previous: null, seen: new Set<string>() }
      let n = before.count
      let previous = before.previous
      const out: CitationView[] = []
      for (const b of blocks)
        for (const c of parseCitations(b.text)) {
          const missing = c.items.filter((i) => !lookup.has(i.key)).map((i) => i.key)
          const full = c.items
            .map((i) =>
              lookup.has(i.key)
                ? renderReference(lookup.get(i.key)!, style, lang).replace(/\*/g, '')
                : t('research.cite.missing', { key: i.key }),
            )
            .join('\n')
          let label: string
          if (note) {
            n++
            label = String(n)
            const text = renderNote(c, get, before.seen, previous, lang).replace(/\*/g, '')
            previous = c.items.length === 1 ? c.items[0]!.key : null
            out.push({
              from: b.pos + c.from,
              to: b.pos + c.to,
              label,
              title: `${n}. ${text}`,
              note: true,
              missing: missing.length > 0,
            })
          } else {
            label = renderInText(c, style, get, lang)
            out.push({
              from: b.pos + c.from,
              to: b.pos + c.to,
              label,
              title: full,
              note: false,
              missing: missing.length > 0,
            })
          }
        }
      return out
    },
    link: (target) => {
      const hit = links.index.value.resolve(target)
      return hit
        ? {
            id: hit.id,
            title: t('links.tooltip', {
              title: hit.title,
              kind: links.detail(hit),
              keys: formatKeys('mod', platform.mac),
            }),
          }
        : null
    },
    missingLink: (target) => t('links.missing', { target }),
    onOpen: (id) => links.open(id),
  }
}
