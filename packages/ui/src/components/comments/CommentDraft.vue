<script setup lang="ts">
import { proposeFrom, proposeOps } from '@shiro/ai'
import { ArrowUp, PenLine } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useCommentAuthor } from '../../composables/useCommentAuthor'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useReferences } from '../../composables/useReferences'
import { useAgentsStore } from '../../stores/agents'
import { useAiStore } from '../../stores/ai'
import { useCommentsStore } from '../../stores/comments'
import { usePassesStore } from '../../stores/passes'
import { useShiroStore } from '../../stores/shiro'
import AccountFace from '../base/AccountFace.vue'
import MentionMenu from '../base/MentionMenu.vue'
import RichField from '../base/RichField.vue'

// A new comment on a passage, started from the selection toolbar, its menu or its shortcut. It is
// drawn as the comment it becomes (pick 1A): the writer's face, name and "now", then the caret on a
// bare line, a round arrow and the keys that send or leave (2C). Where Shiro answers, it starts with
// @Shiro, as the writer last left it: taken out once (one Backspace), the next comments start
// without it until it is put back (3C). The caret goes straight into it. With `suggest`, the writer types new words for the passage instead;
// they wait as a proposal for anyone in the project to apply. A comment is written in a RichField and
// kept as Markdown, so it shows with its bold and its lists; a suggestion is the passage's new
// wording, put in the text as it is: it stays a plain text box.
withDefaults(defineProps<{ quote?: boolean }>(), { quote: true })
/** `done`, with whether Shiro was asked: its answer is then shown coming, under the comment. */
const emit = defineEmits<{ done: [asked?: boolean] }>()
const { t } = useI18n()
const comments = useCommentsStore()
const shiro = useShiroStore()
const agents = useAgentsStore()
const ai = useAiStore()
const { me } = useCommentAuthor()
const ago = useRelativeTime()
const started = ref(new Date().toISOString())

/** Whether new comments start with @Shiro: the writer's last choice, on until they take it out. */
const ASK_KEY = 'shiro.comments.askShiro'
function asksShiro(): boolean {
  try {
    return localStorage.getItem(ASK_KEY) !== '0'
  } catch {
    return true
  }
}
function keepAsking(on: boolean) {
  try {
    localStorage.setItem(ASK_KEY, on ? '1' : '0')
  } catch {
    // No storage (a private window): the next comment starts with @Shiro again.
  }
}
/** What the comment says besides the tag: a bare @Shiro asks nothing yet. */
const said = computed(() => text.value.replace(/(^|\s)@shiro\b/gi, ' ').trim())

const text = ref('')
const box = ref<HTMLTextAreaElement>()
const field = ref<InstanceType<typeof RichField>>()
/** [[Links]] in a comment read as links, as in the scene it is about. */
const references = useReferences(() => comments.draft?.doc ?? null)
/**
 * While a pass reads (Write in Read, a pass running), a new comment is a task in it by default:
 * what reading marks to fix is what the pass revises.
 */
const passes = usePassesStore()
const fixIn = computed(() => {
  const p = passes.active
  return p && passes.mode === 'read' ? p : null
})
const fixIt = ref(true)
/** A suggestion went in: says so where the form was. */
const suggested = ref(false)
async function focus() {
  await nextTick()
  if (comments.draft?.suggest) return box.value?.focus({ preventScroll: true })
  field.value?.focus()
  // The field keeps no space at the end of its text: the one after @Shiro is typed in, so the
  // writer's words start clear of the tag.
  const m = field.value?.mention
  if (m && !(m instanceof HTMLElement) && /(^|\s)@shiro$/i.test(m.before())) m.insert(0, ' ')
}
watch(
  () => comments.draft,
  (d) => {
    if (!d) return
    suggested.value = false
    fixIt.value = true
    started.value = new Date().toISOString()
    text.value = d.suggest ? d.quote : !ai.toolsOff && asksShiro() ? '@Shiro ' : ''
    void focus()
  },
  { immediate: true },
)
onMounted(focus)

function cancel() {
  comments.draft = null
  text.value = ''
  emit('done')
}
async function add() {
  const d = comments.draft
  if (!d || !(d.suggest ? text.value.trim() : said.value)) return
  if (d.suggest) {
    // A co-author's suggestion waits as a proposal, like an agent's, for anyone to apply.
    const b = shiro.book()
    if (!b || text.value === d.quote) return
    const page = b.vault.node(d.doc) ? undefined : b.world?.get(d.doc)
    if (page) {
      // A Carnet's page: the passage's new words, as a change to the page that waits.
      const body = await b.world!.readPage(page.id)
      const at = body.indexOf(d.quote)
      if (at < 0) return
      const next = body.slice(0, at) + text.value + body.slice(at + d.quote.length)
      await proposeOps(
        b,
        me.value,
        [
          {
            kind: 'entry',
            entry: page.id,
            name: page.name,
            before: { data: {}, body },
            after: { data: {}, body: next },
          },
        ],
        `${me.value}: ${page.name}`,
        'plugin',
      )
    } else await proposeFrom(b, me.value, [{ scene: d.doc, find: d.quote, replace: text.value }])
    await agents.refresh()
    suggested.value = true
  } else {
    if (!ai.toolsOff) keepAsking(comments.mentionsShiro(text.value))
    const made = await comments.add(d.doc, d.quote, text.value, me.value, d.pos)
    if (fixIn.value && fixIt.value) await comments.setTask(made.id, { pass: fixIn.value.id })
    if (!ai.toolsOff && comments.mentionsShiro(text.value)) {
      comments.draft = null
      text.value = ''
      comments.active = made.id
      emit('done', true)
      await shiro.runThread(made, made.text)
      return
    }
  }
  comments.draft = null
  text.value = ''
  emit('done')
}

/**
 * On iPad, a margin note written with Apple Pencil: what could be read of it joins the comment,
 * for the writer to check and send.
 */
const native = useBackend().native
const writing = ref(false)
async function handwrite() {
  if (!native || writing.value) return
  writing.value = true
  try {
    const r = await native.handwrite()
    const words = r?.text.trim()
    if (words) text.value = [text.value.trim(), words].filter(Boolean).join(' ')
    await nextTick()
    focus()
  } finally {
    writing.value = false
  }
}
defineExpose({ focus })
</script>

<template>
  <form
    v-if="comments.draft"
    class="comment-draft"
    :aria-label="comments.draft.suggest ? t('comments.suggestNew') : t('comments.new')"
    data-testid="comment-draft"
    @submit.prevent="add"
  >
    <blockquote v-if="quote">{{ comments.draft.quote }}</blockquote>
    <p class="who">
      <span class="face" aria-hidden="true"><AccountFace :icon="12" /></span>
      <b>{{ me }}</b>
      <span class="when">{{
        comments.draft.suggest ? t('comments.suggestNew') : ago(started)
      }}</span>
    </p>
    <textarea
      v-if="comments.draft.suggest"
      ref="box"
      v-model="text"
      class="box plain"
      rows="3"
      name="comment"
      :aria-label="t('comments.suggestText')"
      :placeholder="t('comments.suggestText')"
      @keydown.enter.exact.prevent="add"
      @keydown.esc.stop.prevent="cancel"
    />
    <div v-else class="box-wrap" @keydown.esc.stop.prevent="cancel">
      <RichField
        ref="field"
        v-model="text"
        class="box"
        :label="t('comments.yours')"
        :placeholder="ai.toolsOff ? t('comments.yours') : t('comments.askOrComment')"
        :references="references"
        testid="comment-text"
        enter-sends
        @send="add"
      />
      <MentionMenu v-model="text" :field="field?.mention" :shiro="!ai.toolsOff" />
    </div>
    <label v-if="fixIn && !comments.draft.suggest" class="fix-in" data-testid="comment-fix-in-pass">
      <input v-model="fixIt" type="checkbox" />
      {{ t('comments.fixInPass', { name: fixIn.name }) }}
    </label>
    <div class="foot">
      <span class="hint">{{ t('comments.sendHint') }}</span>
      <button
        v-if="native?.device === 'tablet' && !comments.draft.suggest"
        type="button"
        class="pencil"
        :aria-label="t('comments.handwrite')"
        :title="t('comments.handwrite')"
        :disabled="writing"
        data-testid="comment-handwrite"
        @click="handwrite"
      >
        <PenLine :size="15" :stroke-width="1.8" aria-hidden="true" />
      </button>
      <button
        type="submit"
        class="send"
        :aria-label="comments.draft.suggest ? t('comments.suggest') : t('comments.add')"
        data-testid="comment-send"
        :disabled="comments.draft.suggest ? !text.trim() || text === comments.draft.quote : !said"
      >
        <ArrowUp :size="15" :stroke-width="2.2" aria-hidden="true" />
      </button>
    </div>
  </form>
  <p v-else-if="suggested" class="note" role="status">{{ t('comments.suggested') }}</p>
</template>

<style scoped>
.pencil {
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  margin-left: auto;
  border: 0;
  border-radius: 50%;
  background: none;
  color: var(--ink-muted);
  cursor: pointer;
}
.pencil:hover {
  background: var(--hover);
  color: var(--ink);
}
.comment-draft {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 10px 10px 8px 12px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-lg);
  background: var(--sheet);
  box-shadow: var(--shadow-card);
}
blockquote {
  display: -webkit-box;
  margin: 0 0 4px;
  padding: 0 0 0 9px;
  border-left: 2px solid var(--label-ochre);
  font: var(--type-ui-body);
  font-family: var(--font-serif);
  color: var(--ink-muted);
  overflow: hidden;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
}
/* As the comment will read once sent: face, name, when. */
.who {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.who b {
  font-weight: 500;
  color: var(--ink);
}
.face {
  display: grid;
  flex: none;
  place-items: center;
  width: 20px;
  height: 20px;
  overflow: hidden;
  border-radius: 50%;
  background: color-mix(in srgb, var(--ink) 12%, var(--sheet));
  color: var(--ink);
  font-size: 9.5px;
  font-weight: 600;
}
/* The words go straight on the card: no field drawn inside it. */
.box {
  width: 100%;
  max-height: calc(50 * var(--vh));
  overflow-y: auto;
  color: var(--ink);
  font: var(--type-ui-body);
}
.box.rich-field :deep(.field-text) {
  min-height: 1lh;
  outline: none;
}
.box.plain {
  padding: 0;
  border: 0;
  background: none;
  resize: none;
  outline: none;
}
.fix-in {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-top: var(--space-1, 4px);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.fix-in input {
  accent-color: var(--ink);
}
.foot {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 26px;
}
.hint {
  flex: 1;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.send {
  display: grid;
  flex: none;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: var(--ink);
  color: var(--sheet);
  cursor: pointer;
  transition:
    background var(--dur-fast, 0.15s) var(--ease, ease),
    color var(--dur-fast, 0.15s) var(--ease, ease);
}
.send:disabled {
  background: var(--sheet-sunken);
  color: var(--ink-faint);
  cursor: default;
}
.send:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
