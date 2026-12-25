import { langOf } from '@shiro/core'
import {
  displayValue,
  factsOf,
  KNOWLEDGE_TYPES,
  knowledgeAt,
  lookups,
  sceneInfo,
  type Fact,
} from '@shiro/core'
import { computed, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStoryStore } from '../stores/story'
import { useWorkspaceStore } from '../stores/workspace'

export interface Known {
  label: string
  stance: string
  /** The scene they learned it in, by title; empty when it is not known. */
  from: string
  here: boolean
  /** Shiro found it, not confirmed by the writer. */
  found: boolean
}

// What the story says as of one scene (docs/analysis 21.2): for each person in it (point of view
// and cast), what they know by then and where they learned it, and the facts that change in it.
// Shown on the scene's details: a person's knowledge on their name, the changes as a row.
export function useSceneKnowledge(scene: Ref<string | null>) {
  const { t, te, locale } = useI18n()
  const story = useStoryStore()
  const workspace = useWorkspaceStore()
  const lang = computed(() => langOf(locale.value))

  const node = computed(() => {
    void workspace.version
    return scene.value ? (workspace.vault?.node(scene.value) ?? null) : null
  })

  /** By name (as the details hold it): the entry and what they know as of here. */
  const people = computed(() => {
    const out = new Map<string, { id: string; name: string; knows: Known[] }>()
    const d = story.data
    const n = node.value
    if (!d || !n || !scene.value) return out
    const info = sceneInfo(n)
    const l = lookups(d)
    const names = [info.pov, ...info.cast, ...info.mentioned].filter((x): x is string => !!x)
    const list = names
      .map((x) => [x, l.byName(x)] as const)
      .filter((x): x is readonly [string, NonNullable<ReturnType<typeof l.byName>>] => !!x[1])
    const known = knowledgeAt(d, scene.value, { subjects: list.map(([, e]) => e.id) })
    for (const [name, e] of list)
      out.set(name.toLowerCase(), {
        id: e.id,
        name: e.name,
        knows: (known.get(e.id) ?? []).map((k) => ({
          label: displayValue(d, k.value),
          stance: k.stance,
          from: k.from ? (l.scene.get(k.from)?.title ?? '') : '',
          here: k.from === scene.value,
          found: k.state === 'found',
        })),
      })
    return out
  })
  const of = (name: string) => people.value.get(name.toLowerCase()) ?? null

  const typeLabel = (id: string) => {
    const ft = story.types.find((x) => x.id === id)
    if (ft) return (lang.value === 'fr' && ft.nameFr) || ft.name
    return te(`world.fields.${id}`) ? t(`world.fields.${id}`) : id
  }
  /** Facts that change in this scene, knowledge aside (it is on each person). */
  const changes = computed(() => {
    const d = story.data
    if (!d || !scene.value) return []
    const l = lookups(d)
    return factsOf(d)
      .filter((f: Fact) => f.scene === scene.value && !f.derived && !KNOWLEDGE_TYPES.has(f.type))
      .map((f) => {
        const value = displayValue(d, f.value)
        const what = typeLabel(f.type)
        return {
          key: `${f.subject}:${f.type}:${JSON.stringify(f.value)}:${f.until ?? ''}`,
          entry: f.subject,
          who:
            f.subject === 'reader' ? t('here.reader') : (l.entry.get(f.subject)?.name ?? f.subject),
          line: f.until
            ? t('here.ends', { fact: what, value })
            : t('here.starts', { fact: what, value }),
          found: f.state === 'found',
          quote: f.quote,
        }
      })
  })
  const stance = (s: string) => (s === 'knows' ? '' : t(`here.stances.${s}`))
  return { people, of, changes, stance }
}
