<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useDecksStore } from '../../stores/decks'

// Adds a deck with the code printed in its box (docs/decks.md). Shown in You › Plan and on the
// page a box's link opens; a signed-out writer is asked to sign in first.
const props = defineProps<{ initial?: string }>()
const { t } = useI18n()
const decks = useDecksStore()
const router = useRouter()

const code = ref(props.initial ?? '')
const busy = ref(false)
const error = ref<string | null>(null)
const ready = computed(() => code.value.replace(/[\s-]/g, '').length >= 8 && !busy.value)

async function add() {
  if (!ready.value) return
  busy.value = true
  error.value = null
  const r = await decks.redeem(code.value.trim())
  busy.value = false
  if ('error' in r) return void (error.value = r.error)
  void router.push({ name: 'deck', params: { deckId: r.deck.id } })
}
</script>

<template>
  <form class="deck-redeem" data-testid="deck-redeem" @submit.prevent="add">
    <label for="deck-code">{{ t('decks.redeem.label') }}</label>
    <div class="row">
      <input
        id="deck-code"
        v-model="code"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        :placeholder="t('decks.redeem.placeholder')"
        :aria-invalid="!!error"
        :aria-describedby="error ? 'deck-code-error' : undefined"
      />
      <button type="submit" :disabled="!ready || !decks.signedIn">
        {{ busy ? t('decks.redeem.busy') : t('decks.redeem.add') }}
      </button>
    </div>
    <p v-if="!decks.signedIn" class="hint">{{ t('decks.redeem.signIn') }}</p>
    <p v-else-if="error" id="deck-code-error" class="error" role="alert">
      {{
        t(
          `decks.redeem.errors.${error === 'not_live' ? 'notLive' : error === 'too_many' ? 'tooMany' : error}`,
        )
      }}
    </p>
    <p v-else class="hint">{{ t('decks.redeem.hint') }}</p>
  </form>
</template>

<style scoped>
.deck-redeem {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
label {
  font: var(--type-ui-body-strong);
}
.row {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}
input {
  flex: 1 1 200px;
  min-width: 0;
  font: var(--type-ui-body);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 8px 10px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
}
button {
  border: 0;
  border-radius: var(--radius-md);
  padding: 8px 14px;
  font: var(--type-ui-body-strong);
  background: var(--ink);
  color: var(--on-ink);
  cursor: pointer;
}
button:disabled {
  opacity: 0.4;
  cursor: default;
}
.hint,
.error {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.error {
  color: var(--danger);
}
</style>
