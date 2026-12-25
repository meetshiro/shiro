<script setup lang="ts">
import { isUntouched, refKey, type ModelRef } from '@shiro/ai'
import { onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSetupName } from '../../composables/useSetups'
import { useAiStore } from '../../stores/ai'
import { useNoticesStore } from '../../stores/notices'

// AI Setups and new models (docs/ai/setups.md, 2026-11-16): when the model a setup leads
// its writing with changes by itself on the same source (a new catalogue pick, a model Shiro Cloud
// announced, a better model downloaded), a notice says so (no Undo, 2026-11-23). A setup the writer edited keeps its models and is offered
// the new one once, with Use. The first time a setup is seen nothing is said. Draws nothing itself.
const { t } = useI18n()
const ai = useAiStore()
const notices = useNoticesStore()
const name = useSetupName()

const keyOf = (r: ModelRef) => `${r.route}:${refKey(r)}`
const routeOf = (k: string) => k.split(':')[0]

function check() {
  if (ai.off || ai.checking) return
  const seen = { ...ai.seenPicks }
  for (const s of ai.setups) {
    const built = ai.builtLead(s.id)
    if (!built) continue
    const now = keyOf(built)
    if (isUntouched(s)) {
      const before = seen[s.id]
      seen[s.id] = now
      if (!before || before === now || routeOf(before) !== built.route) continue
      notices.say({
        text: t('setups.chatPicked', { model: ai.nameOf(built) }),
        eyebrow: name(s),
        icon: 'model',
        colour: 'indigo',
        key: `setup-moved-${s.id}`,
        level: 'moment',
      })
      continue
    }
    const offered = seen[`offer:${s.id}`]
    seen[`offer:${s.id}`] = now
    const lead = ai.categoryChain('write', s.id)[0]
    if (!offered || offered === now || !lead || keyOf(lead) === now) continue
    if (lead.route !== built.route) continue
    notices.say({
      text: t('setups.newPick', { model: ai.nameOf(built), setup: name(s) }),
      key: `setup-offer-${s.id}`,
      level: 'moment',
      action: { label: t('setups.use'), run: () => ai.setMain(built, s.id) },
    })
  }
  ai.seenPicks = seen
}

// The sources settle a moment after the app opens or a key, a download or a plan changes.
let timer: ReturnType<typeof setTimeout> | undefined
const stop = watch(
  () => [
    ai.choices.map((c) => keyOf(c.ref)).join(','),
    ai.setups.length,
    ai.checking,
    ai.lineupVersion,
  ],
  () => {
    clearTimeout(timer)
    timer = setTimeout(check, 3000)
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  stop()
  clearTimeout(timer)
})
</script>

<template>
  <span hidden />
</template>
