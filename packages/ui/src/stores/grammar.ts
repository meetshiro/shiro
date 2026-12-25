import { spellingOf } from '@shiro/core'
import {
  ignoreKey,
  type DialogueCheck,
  type GrammarChecker,
  type GrammarIssue,
} from '@shiro/editor'
import type { CheckerRule, PluginManifest, RuleCategory } from '@shiro/sdk'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { detectLocale } from '../i18n/locale'
import { usePluginsStore } from './plugins'
import { useUiStore } from './ui'
import { useWorkspaceStore } from './workspace'

/** What the writer decided about grammar in one project, kept in its `project.json`. */
export interface GrammarSettings {
  /** Rules turned on or off, by `<plugin>/<checker>/<rule>`, when not as the rule ships. */
  rules?: Record<string, boolean>
  /** Places the writer ignored (`ignoreKey`). */
  ignored?: string[]
  dialogue?: DialogueCheck
  /** Grammar off for this project only (a draft in a dialect, poetry), whatever the device says. */
  off?: boolean
}

/** An ignore key's parts: rule, text before, the words, text after (`ignoreKey`). */
const SIDES = /^([^|]*)\|(.*)\[(.*)\](.*)$/s

/** Places remembered per project; the oldest go first. */
const MAX_IGNORED = 2000

export interface RuleRow {
  key: string
  plugin: PluginManifest
  rule: CheckerRule
  title: string
  description: string
  category: RuleCategory
  on: boolean
}

/**
 * Grammar and style as the writer types (plugins spec section 6.5): the checkers of the plugins
 * on in the open project, for its language, with the writer's choices applied. Nothing here
 * reaches the network; checkers run in their plugin's worker.
 */
export const useGrammarStore = defineStore('grammar', () => {
  const workspace = useWorkspaceStore()
  const plugins = usePluginsStore()
  const ui = useUiStore()

  const settings = ref<GrammarSettings>({})
  watch(
    () => workspace.vault,
    (v) => (settings.value = { ...((v?.project.grammar as GrammarSettings | undefined) ?? {}) }),
    { immediate: true },
  )
  const language = computed(() => workspace.vault?.project.language ?? 'en')
  /** The project's spelling, for rules that follow a region (Quebec's spacing). */
  const spelling = computed(() => {
    void workspace.version
    return spellingOf({ language: language.value, spelling: workspace.vault?.project.spelling })
  })
  const locale = computed(() => ui.locale ?? detectLocale())
  const fr = computed(() => locale.value === 'fr')

  const checkers = computed(() =>
    plugins.checkers.filter((c) => c.checker.languages.includes(language.value)),
  )
  /** Every rule that can run on this project, in the checkers' order. */
  const rules = computed<RuleRow[]>(() =>
    checkers.value.flatMap(({ plugin, checker }) =>
      checker.rules
        .filter((r) => !r.languages || r.languages.includes(language.value))
        .map((rule) => {
          const key = `${plugin.id}/${checker.id}/${rule.id}`
          return {
            key,
            plugin,
            rule,
            title: (fr.value && rule.titleFr) || rule.title,
            description: (fr.value && rule.descriptionFr) || rule.description || '',
            category: rule.category,
            on: settings.value.rules?.[key] ?? !rule.off,
          }
        }),
    ),
  )
  const byKey = computed(() => new Map(rules.value.map((r) => [r.key, r])))
  const ignored = computed(() => new Set(settings.value.ignored ?? []))
  /**
   * The places ignored, by rule and words, with the text on each side: an edit on one side of an
   * ignored issue leaves it ignored; only a change on both sides (or to the words) brings it back.
   */
  const ignoredSides = computed(() => {
    const out = new Map<string, { left: string; right: string }[]>()
    for (const k of settings.value.ignored ?? []) {
      const m = SIDES.exec(k)
      if (!m) continue
      const id = `${m[1]}|${m[3]}`
      out.set(id, [...(out.get(id) ?? []), { left: m[2]!, right: m[4]! }])
    }
    return out
  })
  /** Words and phrases of the style sheet: kept as the writer wrote them. */
  const styleWords = computed(() => {
    void workspace.worldVersion
    return new Set((workspace.world?.style ?? []).map((r) => r.word.toLowerCase()))
  })

  /** Changes when answers must be asked for again: another language, checker or locale. */
  const generation = computed(
    () =>
      `${spelling.value}|${locale.value}|${checkers.value.map((c) => `${c.plugin.id}@${c.plugin.version}/${c.checker.id}`).join(',')}`,
  )
  /** Changes when what is underlined changes but the answers do not. */
  const version = computed(
    () =>
      `${JSON.stringify(settings.value)}|${[...styleWords.value].length}|${workspace.worldVersion}`,
  )

  const checker: GrammarChecker = {
    async check(paragraphs) {
      const out = paragraphs.map((): GrammarIssue[] => [])
      const request = {
        language: language.value,
        spelling: spelling.value,
        locale: locale.value,
        paragraphs,
      }
      for (const { plugin, checker: c } of checkers.value) {
        const host = await plugins.hostOf(plugin.id)
        if (!host) continue
        let found
        try {
          found = await host.runChecker(c.id, request)
        } catch {
          continue
        }
        for (const i of found) {
          const rule = c.rules.find((r) => r.id === i.rule)!
          const list = out[i.paragraph]!
          // Two checkers on the same words: the first one speaks.
          if (list.some((x) => x.start === i.start && x.end === i.end)) continue
          list.push({
            start: i.start,
            end: i.end,
            rule: `${plugin.id}/${c.id}/${i.rule}`,
            category: rule.category,
            message: i.message,
            title: (fr.value && rule.titleFr) || rule.title,
            explanation: (fr.value && rule.descriptionFr) || rule.description || '',
            ...(i.replacements ? { replacements: i.replacements } : {}),
          })
        }
      }
      return out
    },
  }

  /** Whether to underline an issue, given the rules, the places ignored and the style sheet. */
  function keep(issue: GrammarIssue, text: string) {
    const rule = byKey.value.get(issue.rule)
    if (!rule?.on) return false
    const key = ignoreKey(issue, text)
    if (ignored.value.has(key)) return false
    const m = SIDES.exec(key)
    const near = m ? ignoredSides.value.get(`${m[1]}|${m[3]}`) : undefined
    if (near?.some((x) => x.left === m![2] || x.right === m![4])) return false
    const words = text.slice(issue.start, issue.end).trim().toLowerCase()
    return !(words && styleWords.value.has(words))
  }
  const dialogue = () => settings.value.dialogue ?? 'grammar'

  async function save(patch: Partial<GrammarSettings>) {
    settings.value = { ...settings.value, ...patch }
    await workspace.vault?.saveProject({ grammar: settings.value })
  }
  const ignore = (issue: GrammarIssue, text: string) =>
    save({
      ignored: [...(settings.value.ignored ?? []), ignoreKey(issue, text)].slice(-MAX_IGNORED),
    })
  function setRule(key: string, on: boolean) {
    const rules = { ...settings.value.rules }
    const row = byKey.value.get(key)
    if (row && on === !row.rule.off) delete rules[key]
    else rules[key] = on
    return save({ rules })
  }
  const setDialogue = (mode: DialogueCheck) => save({ dialogue: mode })
  /** Whether grammar runs in this project. */
  const enabled = computed(() => !settings.value.off)
  const setEnabled = (on: boolean) => save({ off: !on })
  /** Forgets every place ignored in this project. */
  const clearIgnored = () => save({ ignored: [] })
  /** Keeps a word or phrase as the writer has it: the style sheet, read by every rule. */
  async function addToStyleSheet(words: string, note?: string) {
    const world = workspace.world
    const w = words.trim()
    if (!world || !w) return
    await world.saveStyle([
      ...world.style.filter((r) => r.word !== w),
      { word: w, kind: 'spelling', ...(note ? { note } : {}) },
    ])
    workspace.touchWorld()
  }

  return {
    settings,
    rules,
    checker,
    keep,
    dialogue,
    generation,
    version,
    ignore,
    setRule,
    setDialogue,
    enabled,
    setEnabled,
    clearIgnored,
    addToStyleSheet,
  }
})
