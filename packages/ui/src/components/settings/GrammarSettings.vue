<script setup lang="ts">
import type { DialogueCheck } from '@shiro/editor'
import type { RuleCategory } from '@shiro/sdk'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useGrammarStore } from '../../stores/grammar'
import { useUiStore } from '../../stores/ui'

// Settings › Grammar and style, for the open project: what is checked in dialogue, and every rule
// of the project's checkers with its switch. Kept in the project, so co-writers share them.
const { t } = useI18n()
const grammar = useGrammarStore()
const ui = useUiStore()
const router = useRouter()

const modes: DialogueCheck[] = ['grammar', 'all', 'none']
const categories: RuleCategory[] = ['grammar', 'typography', 'style']
const groups = computed(() =>
  categories
    .map((c) => ({ category: c, rules: grammar.rules.filter((r) => r.category === c) }))
    .filter((g) => g.rules.length),
)
const ignoredCount = computed(() => grammar.settings.ignored?.length ?? 0)
</script>

<template>
  <p class="intro">{{ t('settings.grammar.intro') }}</p>
  <p v-if="!ui.editor.grammar" class="hint" data-testid="grammar-off">
    {{ t('settings.grammar.offOnDevice') }}
    <button
      type="button"
      class="link"
      @click="router.push({ name: 'settings', params: { section: 'editor' } })"
    >
      {{ t('settings.grammar.openEditor') }}
    </button>
  </p>

  <div class="shiro-islands">
    <section class="shiro-island">
      <div class="row">
        <div>
          <b>{{ t('settings.grammar.project') }}</b>
          <small>{{ t('settings.grammar.projectHint') }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="grammar.enabled"
          :aria-label="t('settings.grammar.project')"
          @click="grammar.setEnabled(!grammar.enabled)"
        />
      </div>

      <div class="row">
        <div>
          <b>{{ t('settings.grammar.dialogue') }}</b>
          <small>{{ t('settings.grammar.dialogueHint') }}</small>
        </div>
        <div class="shiro-segmented" role="radiogroup" :aria-label="t('settings.grammar.dialogue')">
          <button
            v-for="m in modes"
            :key="m"
            type="button"
            role="radio"
            :aria-checked="grammar.dialogue() === m"
            :class="{ on: grammar.dialogue() === m }"
            @click="grammar.setDialogue(m)"
          >
            {{ t(`settings.grammar.dialogueValues.${m}`) }}
          </button>
        </div>
      </div>
    </section>
    <p v-if="!groups.length" class="none">{{ t('settings.grammar.noCheckers') }}</p>
    <section
      v-for="g in groups"
      :key="g.category"
      class="shiro-island"
      :aria-label="t(`grammar.categories.${g.category}`)"
    >
      <h3 class="t-section-title">{{ t(`grammar.categories.${g.category}`) }}</h3>
      <div v-for="r in g.rules" :key="r.key" class="row" data-testid="grammar-rule">
        <div>
          <b>{{ r.title }}</b>
          <small>{{ r.description }}</small>
        </div>
        <button
          type="button"
          role="switch"
          class="switch"
          :aria-checked="r.on"
          :aria-label="r.title"
          @click="grammar.setRule(r.key, !r.on)"
        />
      </div>
    </section>

    <section v-if="ignoredCount" class="shiro-island">
      <div class="row">
        <div>
          <b>{{ t('settings.grammar.ignored', { n: ignoredCount }, ignoredCount) }}</b>
          <small>{{ t('settings.grammar.ignoredHint') }}</small>
        </div>
        <button type="button" class="shiro-button" @click="grammar.clearIgnored()">
          {{ t('settings.grammar.clearIgnored') }}
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.intro,
.hint,
.none {
  margin: 0 0 12px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
