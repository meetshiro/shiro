import {
  activePass,
  scenePass,
  scenesInPass,
  SCENE_STEPS,
  type SceneStep,
  LABEL_COLORS,
  RATING_MAX,
  fieldValue,
  parseShift,
  sceneInfo,
  sceneTension,
  shiftField,
  tensionField,
  turnOf,
  type BinderNode,
  type SceneFieldDef,
} from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBoardStore } from '../stores/board'
import { useWorkspaceStore } from '../stores/workspace'
import { useBoard } from './useBoard'

/**
 * Colour by (docs/board, "Colour by"): cards and tiles take a colour from one of a scene's details,
 * so the card wall reads as a map of the book. A value with a set of choices (status, label, point
 * of view, a list) takes the label colours in turn; one that runs from low to high (tension, a
 * rating, a number) deepens with it; last edited warms as a scene is left alone; the pass under
 * way gives each scene in it its step (front matter `passes:`), as the pips on cards do.
 */

export interface Tone {
  /** A CSS colour, from the design tokens. */
  color: string
  name: string
}
export interface ColorOption {
  id: string
  name: string
}

const DAY = 86_400_000
const palette = (i: number) => `var(--label-${LABEL_COLORS[i % LABEL_COLORS.length]})`
/** Low to high, as one hue deepening over the sheet. */
const ramp = (x: number) =>
  `color-mix(in srgb, var(--label-vermilion) ${Math.round(12 + 80 * Math.max(0, Math.min(1, x)))}%, var(--sheet))`

export function useCardColor() {
  const { t } = useI18n()
  const workspace = useWorkspaceStore()
  const store = useBoardStore()
  const board = useBoard()

  const fields = board.fields
  const tensionDef = computed(() => tensionField(fields.value))
  const shiftDef = computed(() => shiftField(fields.value))
  /** Fields that colour well: a set of choices, a checkbox, or a value from low to high. */
  const colorFields = computed(() =>
    fields.value.filter(
      (f) =>
        f !== tensionDef.value &&
        f !== shiftDef.value &&
        ['list', 'checkbox', 'rating', 'number'].includes(f.type),
    ),
  )

  /** The pass under way, if any: the only pass a card can be coloured by. */
  const pass = computed(() => {
    void workspace.version
    const v = workspace.vault
    return v ? activePass(v.project) : null
  })
  const inPass = computed(() => {
    const v = workspace.vault
    const p = pass.value
    return new Set(v && p ? scenesInPass(v, p).map((n) => n.id) : [])
  })
  const STEP_TONES: Record<SceneStep, string> = {
    todo: 'color-mix(in srgb, var(--label-slate) 35%, var(--sheet))',
    doing: 'var(--label-ochre)',
    done: 'var(--label-moss)',
    skip: 'color-mix(in srgb, var(--label-slate) 70%, var(--sheet))',
  }

  const options = computed<ColorOption[]>(() => [
    { id: 'status', name: t('board.status') },
    { id: 'label', name: t('board.labels') },
    { id: 'pov', name: t('board.pov') },
    ...(tensionDef.value ? [{ id: 'tension', name: tensionDef.value.name }] : []),
    ...(shiftDef.value ? [{ id: 'shift', name: shiftDef.value.name }] : []),
    { id: 'edited', name: t('board.color.edited') },
    ...(pass.value ? [{ id: 'pass', name: t('board.color.pass', { name: pass.value.name }) }] : []),
    ...colorFields.value.map((f) => ({ id: `field:${f.key}`, name: f.name })),
  ])
  const active = computed(() => options.value.find((o) => o.id === store.colorBy) ?? null)

  /** Every scene of the book, for the values a field takes and the range of a number. */
  const scenes = computed(() => {
    void workspace.version
    return workspace.vault?.scenes() ?? []
  })
  const povs = computed(() => board.values.value.pov)
  const defOf = (id: string): SceneFieldDef | undefined =>
    id.startsWith('field:') ? colorFields.value.find((f) => `field:${f.key}` === id) : undefined
  const range = computed(() => {
    const d = defOf(store.colorBy)
    if (!d || d.type !== 'number') return null
    const vals = scenes.value
      .map((s) => fieldValue(s, d))
      .filter((v): v is number => typeof v === 'number')
    return vals.length ? { min: Math.min(...vals), max: Math.max(...vals) } : null
  })

  const AGES = computed(() => [
    {
      color: 'color-mix(in srgb, var(--label-moss) 70%, var(--sheet))',
      name: t('board.color.week'),
    },
    {
      color: 'color-mix(in srgb, var(--label-ochre) 60%, var(--sheet))',
      name: t('board.color.month'),
    },
    {
      color: 'color-mix(in srgb, var(--label-vermilion) 60%, var(--sheet))',
      name: t('board.color.older'),
    },
  ])
  const TURNS = computed(() => ({
    up: { color: 'var(--label-moss)', name: t('board.shift.up') },
    down: { color: 'var(--label-vermilion)', name: t('board.shift.down') },
    flat: { color: 'var(--label-slate)', name: t('board.shift.flat') },
  }))

  function toneOf(n: BinderNode): Tone | null {
    const by = active.value?.id
    if (!by) return null
    const info = sceneInfo(n)
    switch (by) {
      case 'status': {
        const i = info.status ? board.statuses.value.indexOf(info.status) : -1
        return info.status ? { color: palette(Math.max(0, i)), name: info.status } : null
      }
      case 'label': {
        const l = board.labels.value.find((x) => x.name === info.label)
        return l ? { color: `var(--label-${l.color})`, name: l.name } : null
      }
      case 'pov': {
        const i = info.pov ? povs.value.indexOf(info.pov) : -1
        return info.pov ? { color: palette(Math.max(0, i)), name: info.pov } : null
      }
      case 'tension': {
        const v = sceneTension(n, fields.value)
        return v === null ? null : { color: ramp((v - 1) / (RATING_MAX - 1)), name: String(v) }
      }
      case 'shift': {
        const s = shiftDef.value ? parseShift(n.meta[shiftDef.value.key]) : null
        return s ? TURNS.value[turnOf(s)] : null
      }
      case 'pass': {
        const p = pass.value
        if (!p || !inPass.value.has(n.id)) return null
        const step = scenePass(n, p.id).step
        return { color: STEP_TONES[step], name: t(`revise.steps.${step}`) }
      }
      case 'edited': {
        const at = workspace.vault?.editedAt(n.id)
        if (!at) return null
        const age = Date.now() - at
        return AGES.value[age < 7 * DAY ? 0 : age < 30 * DAY ? 1 : 2]!
      }
    }
    const d = defOf(by)
    if (!d) return null
    const v = fieldValue(n, d)
    if (v === null || v === false) return null
    if (d.type === 'checkbox') return { color: 'var(--label-indigo)', name: d.name }
    if (d.type === 'rating')
      return { color: ramp((Number(v) - 1) / (RATING_MAX - 1)), name: String(v) }
    if (d.type === 'number') {
      const r = range.value
      const x = r && r.max > r.min ? (Number(v) - r.min) / (r.max - r.min) : 1
      return { color: ramp(x), name: String(v) }
    }
    const i = (d.options ?? []).indexOf(String(v))
    return { color: palette(Math.max(0, i)), name: String(v) }
  }

  /** What the colours mean, under the Board's header. */
  const legend = computed<Tone[]>(() => {
    const by = active.value?.id
    if (!by) return []
    const low = t('board.color.low')
    const high = t('board.color.high')
    switch (by) {
      case 'status':
        return board.statuses.value.map((s, i) => ({ color: palette(i), name: s }))
      case 'label':
        return board.labels.value.map((l) => ({ color: `var(--label-${l.color})`, name: l.name }))
      case 'pov':
        return povs.value.map((p, i) => ({ color: palette(i), name: p }))
      case 'tension':
        return [
          { color: ramp(0), name: low },
          { color: ramp(0.5), name: '' },
          { color: ramp(1), name: high },
        ]
      case 'shift':
        return Object.values(TURNS.value)
      case 'edited':
        return AGES.value
      case 'pass':
        return SCENE_STEPS.map((s) => ({ color: STEP_TONES[s], name: t(`revise.steps.${s}`) }))
    }
    const d = defOf(by)
    if (!d) return []
    if (d.type === 'checkbox') return [{ color: 'var(--label-indigo)', name: d.name }]
    if (d.type === 'rating' || d.type === 'number')
      return [
        {
          color: ramp(0),
          name: d.type === 'number' && range.value ? String(range.value.min) : low,
        },
        { color: ramp(0.5), name: '' },
        {
          color: ramp(1),
          name: d.type === 'number' && range.value ? String(range.value.max) : high,
        },
      ]
    return (d.options ?? []).map((o, i) => ({ color: palette(i), name: o }))
  })

  return { options, active, toneOf, legend }
}
