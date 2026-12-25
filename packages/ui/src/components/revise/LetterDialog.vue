<script setup lang="ts">
import { letterTasks, type LetterTask } from '@shiro/ai'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAiStore } from '../../stores/ai'
import { useCommentsStore } from '../../stores/comments'
import { usePassesStore } from '../../stores/passes'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import ModelNote from '../shell/ModelNote.vue'
import SettingsNote from '../shell/SettingsNote.vue'

// An editorial letter turned into tasks (the Worklist's import): Shiro reads the letter and
// proposes one task per point, with the scenes it is about, a pass and a due day. Nothing is
// added until the writer accepts it; each task goes on the first scene it names.
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ added: [n: number] }>()
const { t } = useI18n()
const ai = useAiStore()
const shiro = useShiroStore()
const comments = useCommentsStore()
const passes = usePassesStore()
const workspace = useWorkspaceStore()
const cloud = useBackend().cloud ?? null

const letter = ref('')
const busy = ref(false)
const error = ref('')
/** Why Shiro can't read the letter, when it is something to set up: AI off, or no model. */
const blocked = ref<'off' | 'noModel' | null>(null)
const found = ref<(LetterTask & { skip?: boolean })[] | null>(null)
watch(open, (o) => {
  if (!o) return
  letter.value = ''
  found.value = null
  error.value = ''
  blocked.value = null
})

const titleOf = (id: string) => workspace.vault?.node(id)?.title ?? id
const passOf = (id?: string) => passes.list.find((d) => d.id === id)
const kept = computed(() => found.value?.filter((f) => !f.skip) ?? [])

async function read() {
  const b = shiro.book()
  if (!b || !letter.value.trim() || busy.value) return
  if (ai.toolsOff) return void (blocked.value = 'off')
  const m = await ai.handle('letter')
  if (!m) return void (blocked.value = 'noModel')
  busy.value = true
  error.value = ''
  blocked.value = null
  try {
    found.value = await letterTasks(m, b, letter.value)
  } catch {
    error.value = t('worklist.letter.failed')
  } finally {
    busy.value = false
  }
}

async function addAll() {
  const v = workspace.vault
  if (!v) return
  // A task on the whole book sits on the first scene, quoting nothing.
  const first = v.scenes()[0]?.id
  const rows = kept.value.flatMap((f) => {
    const doc = f.scenes[0] ?? first
    if (!doc) return []
    // The task sits on its first scene and names the others, so the Worklist shows them all.
    const others = f.scenes.slice(1)
    return [
      {
        doc,
        quote: '',
        text: f.text,
        task: {
          from: 'letter' as const,
          ...(f.pass ? { pass: f.pass } : {}),
          ...(f.due ? { due: f.due } : {}),
          ...(others.length ? { scenes: others } : {}),
        },
      },
    ]
  })
  const made = await comments.addTasks(
    rows,
    cloud?.state.account?.name || t('worklist.from.letter'),
  )
  emit('added', made.length)
  open.value = false
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog letter" data-testid="letter-dialog">
        <DialogTitle class="shiro-dialog-title">{{ t('worklist.letter.title') }}</DialogTitle>
        <template v-if="found === null">
          <label class="shiro-field">
            {{ t('worklist.letter.paste') }}
            <textarea
              id="letter-text"
              v-model="letter"
              class="shiro-input pasted"
              rows="10"
              :placeholder="t('worklist.letter.placeholder')"
            />
          </label>
          <!-- AI off for every project is Privacy's switch; off for this one, the book's own. -->
          <SettingsNote
            v-if="blocked === 'off'"
            :text="t('worklist.letter.noAi')"
            :place="{ section: ai.off ? 'privacy' : 'analysis' }"
            :page="ai.off ? undefined : t('publish.sections.ai')"
            role="alert"
            @settings="open = false"
          />
          <ModelNote
            v-else-if="blocked === 'noModel'"
            kind="noModel"
            :text="t('worklist.letter.noModel')"
            @settings="open = false"
          />
          <p v-else-if="error" class="error" role="alert">{{ error }}</p>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('revise.start.cancel')
            }}</DialogClose>
            <button
              type="button"
              class="shiro-button primary"
              :disabled="!letter.trim() || busy"
              @click="read"
            >
              {{ busy ? t('worklist.letter.working') : t('worklist.letter.find') }}
            </button>
          </div>
        </template>
        <template v-else>
          <p class="shiro-dialog-text" role="status">
            {{
              found.length
                ? t('worklist.letter.found', { n: found.length }, found.length)
                : t('worklist.letter.none')
            }}
          </p>
          <ul class="props">
            <li v-for="(f, i) in found" :key="i" class="prop" :class="{ skipped: f.skip }">
              <p class="text">{{ f.text }}</p>
              <p v-if="f.quote" class="quote">
                {{ t('worklist.letter.quote', { quote: f.quote }) }}
              </p>
              <p class="meta">
                <span v-if="passOf(f.pass)" class="chip" :data-rv="passOf(f.pass)!.color">{{
                  passOf(f.pass)!.name
                }}</span>
                <span class="chip">{{
                  f.scenes.length
                    ? f.scenes.map(titleOf).join(', ')
                    : t('worklist.letter.wholeBook')
                }}</span>
                <span v-if="f.due" class="chip due">{{ t('worklist.due', { day: f.due }) }}</span>
              </p>
              <button type="button" class="shiro-button small" @click="f.skip = !f.skip">
                {{ f.skip ? t('worklist.letter.accept') : t('worklist.letter.skip') }}
              </button>
            </li>
          </ul>
          <div class="shiro-dialog-actions">
            <DialogClose class="shiro-button" type="button">{{
              t('worklist.letter.close')
            }}</DialogClose>
            <button
              v-if="kept.length"
              type="button"
              class="shiro-button primary"
              data-testid="letter-add"
              @click="addAll"
            >
              {{ t('worklist.letter.acceptAll', { n: kept.length }, kept.length) }}
            </button>
          </div>
        </template>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.letter {
  width: min(640px, calc(100 * var(--vw) - 32px));
}
/* The box the letter is pasted into. Its own name: each task found is a `.text` too, and took this
   height. */
.pasted {
  resize: vertical;
  min-height: 160px;
  font: var(--type-ui-body);
}
.error {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
.props {
  margin: 0 0 var(--space-4);
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.prop {
  display: grid;
  gap: 6px;
  padding: var(--space-3);
  border: 1px solid transparent;
  border-radius: var(--radius-card);
  background: var(--sheet-sunken);
}
.prop.skipped {
  opacity: 0.55;
}
.prop p {
  margin: 0;
}
.prop .text {
  font: var(--type-ui-body);
  color: var(--ink);
}
.prop .quote {
  font: var(--type-synopsis);
  color: var(--ink-muted);
}
.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.chip {
  --rv: var(--label-slate);
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.chip[data-rv] {
  background: color-mix(in srgb, var(--rv) 14%, var(--sheet));
  color: color-mix(in srgb, var(--rv) 80%, var(--ink));
}
.chip.due {
  color: var(--warning);
}
.prop .shiro-button {
  justify-self: end;
}
[data-rv='vermilion'] {
  --rv: var(--label-vermilion);
}
[data-rv='ochre'] {
  --rv: var(--label-ochre);
}
[data-rv='moss'] {
  --rv: var(--label-moss);
}
[data-rv='indigo'] {
  --rv: var(--label-indigo);
}
[data-rv='plum'] {
  --rv: var(--label-plum);
}
</style>
