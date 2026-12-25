import { structureBeatsOf } from '@shiro/core'
import { useI18n } from 'vue-i18n'
import { useAgentNewsStore } from '../stores/agentNews'
import { useAgentsStore } from '../stores/agents'
import { waitingIn } from './changeOps'
import { useNextScenesStore } from '../stores/nextScenes'
import { peerName, usePresenceStore } from '../stores/presence'
import { useStructuresStore } from '../stores/structures'
import { useWorkspaceStore } from '../stores/workspace'

/**
 * What the manuscript outline marks on a scene, in either of its views (lines or tree): other
 * writers in it, a draft waiting or being written by Shiro, the beats that start there,
 * whether it is left out of the book, and what an outside agent made there that is still new.
 */
export function useOutlineMarks() {
  const { t, n, locale } = useI18n()
  // Other writers in a cloud book: a dot in the colour of the first one in each scene.
  const presence = usePresenceStore()
  const peersIn = (id: string) => presence.inScene(id)
  const withPeers = (id: string) => {
    const here = peersIn(id)
    if (!here.length) return ''
    const names = new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(
      here.map((p) => peerName(p, t)),
    )
    return `, ${t('presence.with', { names })}`
  }
  // Next scenes: a draft waiting in a scene, and the scene being written now.
  const next = useNextScenesStore()
  const draft = (id: string) => !!next.drafts[id]
  const writing = (id: string) => next.busyScenes.includes(id)
  // Where the book's beats start (docs/structures).
  const structures = useStructuresStore()
  const workspace = useWorkspaceStore()
  const beatsOf = (id: string) => {
    void workspace.version
    const node = structures.book ? workspace.vault?.node(id) : null
    return node ? structureBeatsOf(node).join(', ') : ''
  }
  /** A scene left out of the book (`compile: false`): it stays in the outline, set back. */
  const leftOut = (id: string) => {
    void workspace.version
    return workspace.vault?.node(id)?.meta.compile === false
  }
  // What an outside agent made or changed in a scene that the writer has not looked at yet.
  const agentNews = useAgentNewsStore()
  /** Says it in a few words, for the dot's tooltip and the row's name; empty when nothing is new. */
  // Changes an agent or a co-author proposes there, waiting in Comments for someone to apply them.
  const agents = useAgentsStore()
  const proposed = (id: string) => agents.proposals.filter((p) => waitingIn(p.change, [id]) > 0)
  const news = (id: string) => {
    const i = agentNews.of(id)
    const waiting = proposed(id)
    const parts: string[] = []
    if (waiting.length)
      parts.push(
        t('agentNews.dot.suggests', { by: waiting[0]!.client, n: waiting.length }, waiting.length),
      )
    if (!i) return parts.join(' · ')
    const by = i.by || t('alternatives.anAgent')
    if (i.alts.length)
      parts.push(
        i.alts.length === 1
          ? t('agentNews.dot.take', { by, name: i.alts[0]!.name })
          : t('agentNews.dot.takes', { by, n: i.alts.length }),
      )
    if (i.text || i.details.length)
      parts.push(t(i.text ? 'agentNews.dot.changed' : 'agentNews.dot.details', { by }))
    return parts.join(' · ')
  }
  /** Outside agents at work in a scene right now: their faces on its row. */
  const agentsIn = (id: string) => agentNews.working.filter((a) => a.scene === id)
  /** The agent behind what is new in a scene, for the dot's colour. */
  const newsBy = (id: string) => agentNews.of(id)?.by ?? ''
  /** The scenes of a list with something new from an agent: for a folded chapter's dot. */
  const newsIn = (ids: string[]) => ids.some((id) => !!agentNews.of(id) || proposed(id).length > 0)
  /** The name a screen reader hears for a scene's row. */
  const label = (s: { id: string; title: string; words: number }, chapter: string) =>
    t('write.sceneLabel', { title: s.title, chapter, words: n(s.words, 'count') }) +
    (draft(s.id) ? `, ${t('board.draft')}` : '') +
    (beatsOf(s.id) ? `, ${beatsOf(s.id)}` : '') +
    (leftOut(s.id) ? `, ${t('scene.leftOut')}` : '') +
    (news(s.id) ? `, ${news(s.id)}` : '') +
    withPeers(s.id)
  return { peersIn, agentsIn, newsBy, draft, writing, beatsOf, leftOut, label, news, newsIn }
}
