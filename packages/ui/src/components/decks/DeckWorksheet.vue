<script setup lang="ts">
import { worksheetNote, type DeckCard } from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useDecksStore } from '../../stores/decks'
import { useInboxStore } from '../../stores/inbox'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'
import { savePlaces } from './savePlaces'

// A worksheet (docs/decks.md, "What's wrong"): one field a question about the writer's own book.
// The answers are kept on this device as they are typed; "Save to my book" puts them, with
// tonight's change and the cards, in the Inbox of the book the writer picks, as one note.

const props = defineProps<{
  deck: string
  /** The worksheet's key: a recipe's id, or `card:<id>` for a template card. */
  sheet: string
  title: string
  rows: string[]
  tonight?: string
  cards: DeckCard[]
}>()

const { t } = useI18n()
const decks = useDecksStore()
const inbox = useInboxStore()
const workspace = useWorkspaceStore()

const answers = ref<string[]>([])
watch(
  () => [props.deck, props.sheet] as const,
  ([d, s]) => {
    const kept = decks.answers(d, s)
    answers.value = props.rows.map((_, i) => kept[i] ?? '')
  },
  { immediate: true },
)
function type(i: number, value: string) {
  answers.value[i] = value
  decks.setAnswers(props.deck, props.sheet, [...answers.value])
  state.value = 'idle'
}

/** Where it can go: the open book first, the other books, then Unsorted when there is one. */
const places = computed(() =>
  savePlaces(
    workspace.projects,
    workspace.current?.id ?? null,
    inbox.personalFs ? t('decks.sheet.unsorted') : null,
  ),
)
const to = ref('')
watch(
  places,
  (list) => {
    if (!list.some((p) => p.id === to.value)) to.value = list[0]?.id ?? ''
  },
  { immediate: true },
)

const state = ref<'idle' | 'busy' | 'saved' | 'failed'>('idle')
const savedTo = ref('')
const empty = computed(() => answers.value.every((a) => !a.trim()))
async function save() {
  if (!to.value || state.value === 'busy') return
  state.value = 'busy'
  const note = worksheetNote({
    deck: props.deck,
    title: props.title,
    rows: props.rows,
    answers: answers.value,
    tonight: props.tonight,
    cards: props.cards,
    labels: { tonight: t('decks.sheet.tonight'), cards: t('decks.sheet.cards') },
  })
  const item = await inbox.addTo(to.value, note).catch(() => null)
  savedTo.value = places.value.find((p) => p.id === to.value)?.name ?? ''
  state.value = item ? 'saved' : 'failed'
}
/** The Inbox sheet shows the open book's Inbox and Unsorted. */
const canOpen = computed(() => to.value === 'unsorted' || to.value === workspace.current?.id)
</script>

<template>
  <div class="deck-worksheet" data-testid="deck-worksheet">
    <ol class="rows">
      <li v-for="(row, i) in rows" :key="i">
        <label :for="`sheet-${sheet}-${i}`">{{ row }}</label>
        <textarea
          :id="`sheet-${sheet}-${i}`"
          :value="answers[i]"
          rows="2"
          @input="type(i, ($event.target as HTMLTextAreaElement).value)"
        />
      </li>
    </ol>
    <div v-if="places.length" class="save">
      <label class="to">
        <span>{{ t('decks.sheet.saveTo') }}</span>
        <ShiroSelect v-model="to" data-testid="sheet-to" :aria-label="t('decks.sheet.saveTo')">
          <option v-for="p in places" :key="p.id" :value="p.id">{{ p.name }}</option>
        </ShiroSelect>
      </label>
      <button
        type="button"
        data-testid="sheet-save"
        :disabled="empty || state === 'busy'"
        @click="save"
      >
        {{ t('decks.sheet.save') }}
      </button>
    </div>
    <p v-else class="quiet">{{ t('decks.sheet.nowhere') }}</p>
    <p v-if="state === 'saved'" class="done" role="status" data-testid="sheet-saved">
      {{ t('decks.sheet.saved', { book: savedTo }) }}
      <button v-if="canOpen" type="button" class="link" @click="inbox.open = true">
        {{ t('decks.sheet.openInbox') }}
      </button>
    </p>
    <p v-else-if="state === 'failed'" class="failed" role="alert">
      {{ t('decks.sheet.failed') }}
    </p>
  </div>
</template>

<style scoped>
.deck-worksheet {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.rows {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.rows li {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}
.rows label {
  font: var(--type-ui-body-strong);
  color: inherit;
}
textarea {
  font: var(--type-ui-body);
  padding: 8px 10px;
  border: 1px solid color-mix(in srgb, var(--focus-dusk-ink) 14%, transparent);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--focus-dusk-ink) 9%, var(--deck-night));
  color: inherit;
  resize: vertical;
  min-height: 3.2em;
}
.save {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.to {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  font: var(--type-ui-body);
  color: color-mix(in srgb, var(--focus-dusk-ink) 65%, transparent);
}
.save > button {
  border: 0;
  border-radius: var(--radius-md);
  padding: 8px 14px;
  font: var(--type-ui-body-strong);
  background: var(--focus-dusk-ink);
  color: var(--focus-dusk-on-ink);
  cursor: pointer;
}
.save > button:disabled {
  opacity: 0.4;
  cursor: default;
}
.quiet,
.done,
.failed {
  margin: 0;
  font: var(--type-ui-meta);
  color: color-mix(in srgb, var(--focus-dusk-ink) 65%, transparent);
}
.failed {
  color: var(--danger);
}
.link {
  border: 0;
  background: none;
  padding: 0;
  font: inherit;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}
</style>
