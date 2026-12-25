import { isLoose } from '@shiro/ai'
import { fieldsOf, keywordsFor, type BinderNode } from '@shiro/core'
import { computed, type InjectionKey } from 'vue'
import { useOutlineDraftStore, type DraftScene } from '../stores/outlineDraft'
import { useWorkspaceStore } from '../stores/workspace'
import { boardScene, type BoardScene } from './useBoard'

/**
 * The scenes of an outline waiting to be kept (With AI's outline step, the Board's dashed
 * columns), as the Board's own cards show them (BoardCard): each one the scene it will be once kept,
 * with what its card or section template, its beat and its point of view write into it, and its
 * synopsis marked as Shiro's. One card for the book, waiting or kept (docs/board, "The card").
 */
export function useWaitingCards() {
  const draft = useOutlineDraftStore()
  const workspace = useWorkspaceStore()
  const defs = computed(() => {
    void workspace.version
    const v = workspace.vault
    return {
      labels: workspace.labels,
      keywords: v ? keywordsFor(v.project) : [],
      // Shiro's proposed properties show on the cards while the strip asks about them.
      fields: [...(v ? fieldsOf(v) : []), ...draft.proposed],
    }
  })
  /**
   * The number each waiting scene takes in the book: after the scenes it has, a new book's empty
   * one left out, since the outline's first scene takes its place.
   */
  const numbers = computed(() => {
    void workspace.version
    const v = workspace.vault
    const all = v?.scenes() ?? []
    // A new book's one empty scene: the outline's first scene takes its place (outlineDraft.keep),
    // unless the first chapter has none (an emptied "No chapter" column is not kept).
    const first = draft.chapters.find((c) => !isLoose(c) || c.scenes.length)
    let n = all.length === 1 && !all[0]!.words && first?.scenes.length ? 0 : all.length
    const out = new Map<string, number>()
    for (const c of draft.chapters) for (const s of c.scenes) out.set(s.key, ++n)
    return out
  })
  /** A waiting scene as a Board card. */
  function sceneOf(s: DraftScene): BoardScene {
    const seed = draft.seedOf(s)
    const synopsis = s.synopsis.trim()
    const node: BinderNode = {
      id: `waiting:${s.key}`,
      kind: 'scene',
      title: s.title,
      path: '',
      words: 0,
      meta: {
        ...seed.meta,
        ...(synopsis ? { synopsis, ai_filled: ['synopsis'] } : {}),
      },
      children: [],
    }
    const d = defs.value
    return boardScene(node, d.labels, d.keywords, d.fields)
  }
  /**
   * What every card is drawn with besides its own scene: changed, each card is drawn again (the
   * outline's editor keeps a card as it is while its scene and this stay the same).
   */
  const look = computed(() => [defs.value, draft.seeds])
  return { sceneOf, look, numberOf: (s: DraftScene) => numbers.value.get(s.key) ?? null }
}

/**
 * The waiting cards of one outline, shared with each card of With AI's editor (OutlineDraftCard):
 * a card reads its number itself, so a card added or moved renumbers the cards after it without
 * drawing their columns again.
 */
export const WAITING_CARDS: InjectionKey<ReturnType<typeof useWaitingCards>> =
  Symbol('waitingCards')
