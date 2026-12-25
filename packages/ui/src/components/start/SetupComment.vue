<script setup lang="ts">
import { ArrowUp, Check, Undo2 } from 'lucide-vue-next'
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCommentAuthor } from '../../composables/useCommentAuthor'
import { useReplyAfterShiro } from '../../composables/replyAfterShiro'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useSetupCommentsStore, type SetupThread } from '../../stores/setupComments'
import AccountFace from '../base/AccountFace.vue'
import AiMark from '../base/AiMark.vue'
import MarkdownText from '../base/MarkdownText.vue'
import RichField from '../base/RichField.vue'

/**
 * A comment in With AI's margin (2026-12-04): drawn as Write's comments are, the writer's
 * face, name and when, @Shiro already in the words, a round arrow; then Shiro's answer under it,
 * coming as it is written, its change made at once with Undo (4A), and a line to reply to Shiro.
 * With no `thread`, it is the comment being written on `comments.draft`. `about` names what it is
 * on, shown when the card does not sit beside it (a phone).
 */
const props = defineProps<{ thread?: SetupThread; about?: string; chips?: string[] }>()
const { t } = useI18n()
const comments = useSetupCommentsStore()
const { me } = useCommentAuthor()
const ago = useRelativeTime()
const started = new Date().toISOString()

const text = ref(props.thread ? '' : '@Shiro ')
const field = ref<InstanceType<typeof RichField>>()
/** What the writer says besides the tag: in With AI every comment is for Shiro. */
const said = computed(() =>
  text.value
    // The tag the box starts with, even when the first word was typed right against it.
    .replace(/^\s*@shiro\s*/i, '')
    .replace(/(^|\s)@shiro\b/gi, ' ')
    .trim(),
)
const live = computed(() => props.thread?.live ?? null)
const lastShiro = computed(() =>
  props.thread?.turns.at(-1)?.shiro ? props.thread.turns.at(-1) : null,
)
const replying = ref(false)
/** A comment on the outline waits while Shiro answers another one there: one at a time. */
const waits = computed(
  () => (props.thread?.target ?? comments.draft)?.kind === 'outline' && comments.outlineBusy,
)

async function focus() {
  await nextTick()
  field.value?.focus()
}
onMounted(() => {
  if (!props.thread) void focus()
})
function send() {
  if (!said.value || waits.value) return
  const words = said.value
  text.value = props.thread ? '' : '@Shiro '
  if (props.thread) {
    replying.value = false
    void comments.reply(props.thread.id, words, me.value)
  } else void comments.send(words, me.value)
}
function leave() {
  if (props.thread) {
    replying.value = false
    text.value = ''
  } else comments.cancel()
}
async function openReply() {
  replying.value = true
  text.value = ''
  await focus()
}

const card = ref<HTMLElement>()
// Shiro's answer is in: the reply box opens with the caret in it, unless the writer typed elsewhere.
useReplyAfterShiro(
  () => live.value !== null,
  () => card.value,
  () => (replying.value ? focus() : openReply()),
)

/**
 * A long thread scrolls inside its card, which stays in the window with its reply box in sight
 * (2026-12-04): the newest words are shown as they come, unless the writer scrolled up
 * to read.
 */
const turnsEl = ref<HTMLElement>()
let atEnd = true
function onScroll() {
  const el = turnsEl.value
  if (el) atEnd = el.scrollHeight - el.scrollTop - el.clientHeight < 24
}
watch(
  () => [props.thread?.turns.length, live.value, replying.value],
  async (now, before) => {
    // A new turn (the writer's or Shiro's) always brings the end into view.
    if (now[0] !== before?.[0]) atEnd = true
    if (!atEnd) return
    await nextTick()
    const el = turnsEl.value
    if (el) el.scrollTop = el.scrollHeight
  },
)
onMounted(() => {
  const el = turnsEl.value
  if (el) el.scrollTop = el.scrollHeight
})
/** A chip fills the box with its words, ready to send or finish. */
async function chip(c: string) {
  text.value = `@Shiro ${c}`
  await focus()
}
</script>

<template>
  <article
    ref="card"
    class="setup-comment"
    :class="{ active: !thread || comments.active === thread.id }"
    :data-testid="thread ? 'setup-comment' : 'setup-comment-draft'"
    @pointerdown="thread && (comments.active = thread.id)"
  >
    <p v-if="about" class="about">{{ about }}</p>
    <div v-if="thread" ref="turnsEl" class="turns" @scroll.passive="onScroll">
      <template v-for="(r, i) in thread.turns" :key="i">
        <div v-if="r.shiro" class="reply shiro" :class="{ error: r.error }">
          <p class="who who-shiro">
            <AiMark :size="16" /><b>Shiro</b> · {{ ago(r.at) }}
            <span v-if="r.model" class="model"> · {{ r.model }}</span>
          </p>
          <MarkdownText class="text" :text="r.text" compact data-testid="setup-comment-answer" />
        </div>
        <template v-else>
          <p class="who" :class="{ later: i > 0 }">
            <span class="face" aria-hidden="true"><AccountFace :icon="12" /></span>
            <b>{{ r.author }}</b>
            <span class="when">{{ ago(r.at) }}</span>
            <span class="spacer" />
            <button
              v-if="i === 0"
              type="button"
              class="resolve"
              :aria-label="t('comments.resolve')"
              :title="t('comments.resolve')"
              data-testid="setup-comment-resolve"
              @click.stop="comments.resolve(thread.id)"
            >
              <Check :size="15" :stroke-width="1.9" aria-hidden="true" />
            </button>
          </p>
          <p class="text mine"><span class="tag-shiro">@Shiro</span> {{ r.text }}</p>
        </template>
      </template>
      <div
        v-if="live !== null"
        class="reply shiro answering"
        role="status"
        :aria-label="t('comments.thinking')"
        data-testid="setup-comment-answering"
      >
        <p class="who who-shiro">
          <AiMark :size="16" busy /><b>Shiro</b>
          <span class="spacer" />
          <button
            type="button"
            class="stop"
            data-testid="setup-comment-stop"
            @click="comments.stop(thread.id)"
          >
            {{ t('comments.stop') }}
          </button>
        </p>
        <MarkdownText v-if="live.trim()" class="text" :text="live" compact />
        <span v-else class="dots" aria-hidden="true"><i /><i /><i /></span>
      </div>
      <div v-if="lastShiro && (comments.canUndo(thread) || thread.undone)" class="undo-row">
        <span v-if="thread.undone" class="undone">{{ t('shiro.changes.undone') }}</span>
        <button
          v-else
          type="button"
          class="shiro-button small quiet"
          data-testid="setup-comment-undo"
          @click="comments.undo(thread.id)"
        >
          <Undo2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('shiro.changes.undo') }}
        </button>
      </div>
    </div>
    <p v-else class="who">
      <span class="face" aria-hidden="true"><AccountFace :icon="12" /></span>
      <b>{{ me }}</b>
      <span class="when">{{ ago(started) }}</span>
    </p>

    <form
      v-if="!thread || replying"
      class="box-form"
      :class="{ reply: !!thread }"
      @submit.prevent="send"
      @keydown.esc.stop.prevent="leave"
    >
      <RichField
        ref="field"
        v-model="text"
        class="box"
        :label="thread ? t('comments.replyShiro') : t('comments.yours')"
        :placeholder="thread ? t('comments.replyShiro') : t('start.comments.placeholder')"
        :testid="thread ? 'setup-comment-reply' : 'setup-comment-text'"
        enter-sends
        @send="send"
      />
      <div v-if="!thread && chips?.length" class="chips">
        <button
          v-for="c in chips"
          :key="c"
          type="button"
          class="chip"
          @mousedown.prevent
          @click="chip(c)"
        >
          {{ c }}
        </button>
      </div>
      <div class="foot">
        <span class="hint">{{ t('comments.sendHint') }}</span>
        <button
          type="submit"
          class="send"
          :aria-label="t('comments.send')"
          data-testid="setup-comment-send"
          :disabled="!said || waits"
        >
          <ArrowUp :size="15" :stroke-width="2.2" aria-hidden="true" />
        </button>
      </div>
    </form>
    <button
      v-else-if="live === null"
      type="button"
      class="reply-open"
      data-testid="setup-comment-reply-open"
      @click="openReply"
    >
      {{ t('comments.replyShiro') }}
    </button>
  </article>
</template>

<style scoped>
.setup-comment {
  display: flex;
  flex-direction: column;
  gap: 4px;
  max-height: var(--setup-room, none);
  padding: 10px 10px 8px 12px;
  border: 1px solid transparent;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
  transition:
    background var(--dur-fast, 0.15s) var(--ease, ease),
    box-shadow var(--dur-fast, 0.15s) var(--ease, ease);
}
.turns {
  display: flex;
  flex: 0 1 auto;
  flex-direction: column;
  gap: 4px;
  min-height: 0;
  margin-right: -6px;
  padding-right: 6px;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}
.box-form,
.reply-open {
  flex: none;
}
.setup-comment.active {
  border-color: var(--line-control);
  background: var(--sheet);
  box-shadow: var(--shadow-card);
}
.about {
  margin: 0 0 2px;
  padding-left: 9px;
  border-left: 2px solid var(--label-ochre);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.who {
  display: flex;
  align-items: center;
  gap: 7px;
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.who.later {
  margin-top: 6px;
}
.who b {
  font-weight: 500;
  color: var(--ink);
}
.who .spacer {
  flex: 1;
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
.text {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.tag-shiro {
  padding: 0 4px;
  border-radius: var(--radius-sm);
  background: var(--ai-soft);
  color: var(--ai);
  font-weight: 500;
}
.reply {
  margin: 6px 0 0 10px;
  padding-left: 10px;
  border-left: 1px solid var(--ai);
}
.reply.error .text {
  color: var(--ink-muted);
}
.who-shiro {
  gap: 5px;
}
.who-shiro b {
  color: var(--ai);
}
.model {
  color: var(--ink-faint);
}
.resolve,
.stop {
  display: grid;
  place-items: center;
  height: 24px;
  min-width: 24px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.resolve:hover,
.stop:hover {
  background: var(--hover);
  color: var(--ink);
}
.dots {
  display: inline-flex;
  gap: 3px;
  padding: 4px 0 6px;
  color: var(--ai);
}
.dots i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
  animation: dot-bounce 1.2s ease-in-out infinite;
}
.dots i:nth-child(2) {
  animation-delay: 0.15s;
}
.dots i:nth-child(3) {
  animation-delay: 0.3s;
}
@keyframes dot-bounce {
  0%,
  60%,
  100% {
    opacity: 0.35;
  }
  30% {
    opacity: 1;
  }
}
.undo-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 4px 0 0 20px;
}
.undone {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.box-form {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.box-form.reply {
  margin-top: 8px;
  padding: 6px 9px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--sheet);
}
.box {
  width: 100%;
  max-height: calc(40 * var(--vh));
  overflow-y: auto;
  color: var(--ink);
  font: var(--type-ui-body);
}
.box.rich-field :deep(.field-text) {
  min-height: 1lh;
  outline: none;
}
.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 2px;
}
.chip {
  padding: 2px 9px;
  border: 1px solid var(--line);
  border-radius: var(--radius-pill);
  background: var(--sheet);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.chip:hover {
  background: var(--hover);
  color: var(--ink);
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
}
.send:disabled {
  background: var(--sheet-sunken);
  color: var(--ink-faint);
  cursor: default;
}
.send:focus-visible,
.resolve:focus-visible,
.reply-open:focus-visible,
.chip:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.reply-open {
  display: block;
  width: 100%;
  margin-top: 8px;
  padding: 5px 9px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-md);
  background: var(--sheet);
  text-align: left;
  font: var(--type-ui-body);
  color: var(--ink-faint);
  cursor: text;
}
</style>
