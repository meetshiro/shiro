<script setup lang="ts">
import { Check, Clock, X } from 'lucide-vue-next'
import { DialogContent, DialogPortal, DialogRoot, DialogTitle } from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useWaitingReview } from '../../composables/useWaitingReview'
import { stillMotion } from '../../motion'
import { haptic } from '../../native/haptics'
import { useCommentsStore } from '../../stores/comments'
import { useShiroStore } from '../../stores/shiro'
import AgentFace from '../write/AgentFace.vue'

// What waits for the writer, as a stack of cards, one at a time (a phone): a change in its passage
// or a comment on one, who made it and where. To the right it is kept or settled, to the left it is
// turned down; the two buttons under the card do the same for whoever does not swipe. The last
// choice can be undone until the next one.
const emit = defineEmits<{ close: [] }>()
const { t, n } = useI18n()
const ago = useRelativeTime()
const shiro = useShiroStore()
const comments = useCommentsStore()
const review = useWaitingReview()
const { cards, current, held, failed, verdictOf } = review

const right = computed(() => (current.value ? verdictOf(current.value, true) : 'keep'))
const left = computed(() => (current.value ? verdictOf(current.value, false) : 'reject'))

// ------------------------------------------------------------------- the card under the finger

/** How far it has to go to count, in pixels, or how fast it is thrown, in pixels a millisecond. */
const FAR = 96
const FAST = 0.5
const dx = ref(0)
const dragging = ref(false)
const leaving = ref<-1 | 0 | 1>(0)
let closed = false
onBeforeUnmount(() => (closed = true))
let start: { x: number; y: number; at: number } | null = null

function down(e: PointerEvent) {
  if (leaving.value || (e.target as HTMLElement).closest('button, textarea')) return
  start = { x: e.clientX, y: e.clientY, at: e.timeStamp }
}
function move(e: PointerEvent) {
  if (!start) return
  const x = e.clientX - start.x
  if (!dragging.value) {
    if (Math.abs(x) < 8 || Math.abs(x) < Math.abs(e.clientY - start.y)) return
    dragging.value = true
    ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  }
  dx.value = x
}
function up(e: PointerEvent) {
  if (!start) return
  const speed = dx.value / Math.max(1, e.timeStamp - start.at)
  const thrown = Math.abs(dx.value) > FAR || (Math.abs(speed) > FAST && Math.abs(dx.value) > 32)
  const way = dx.value > 0
  const was = dragging.value
  cancel()
  if (was && thrown) void go(way)
}
function cancel() {
  start = null
  dragging.value = false
  if (!leaving.value) dx.value = 0
}
async function go(way: boolean) {
  if (leaving.value || !current.value) return
  haptic('tick')
  if (!stillMotion()) {
    leaving.value = way ? 1 : -1
    await new Promise((r) => setTimeout(r, 180))
  }
  await review.choose(way)
  // Closed while the card was still on its way out: the choice counts all the same.
  if (closed) return void review.settle()
  leaving.value = 0
  dx.value = 0
}
const moved = computed(() =>
  leaving.value
    ? {
        transform: `translateX(${leaving.value * 120}%) rotate(${leaving.value * 8}deg)`,
        opacity: 0,
      }
    : dx.value
      ? { transform: `translateX(${dx.value}px) rotate(${dx.value / 40}deg)` }
      : {},
)
const stamp = computed(() =>
  dx.value > 24
    ? t(`waitingReview.${right.value}`)
    : dx.value < -24
      ? t(`waitingReview.${left.value}`)
      : '',
)

// ------------------------------------------------------------------- answering, and opening it

const replying = ref(false)
const words = ref('')
const field = ref<HTMLTextAreaElement>()
watch(
  () => current.value?.key,
  () => {
    replying.value = false
    words.value = ''
  },
)
async function startReply() {
  replying.value = true
  await nextTick()
  field.value?.focus()
}
async function send() {
  const text = words.value
  if (!text.trim()) return
  haptic('light')
  await review.reply(text)
}
async function open() {
  const c = current.value
  if (!c?.doc) return
  await review.settle()
  const find =
    c.kind === 'comment' ? c.quote : (c.pieces.find((p) => p.kind === 'del')?.text ?? undefined)
  emit('close')
  await nextTick()
  if (c.kind === 'comment') comments.active = c.comment.id
  shiro.goToScene(c.doc, find || undefined)
}
</script>

<template>
  <DialogRoot :open="true" @update:open="(o) => !o && emit('close')">
    <DialogPortal>
      <DialogContent
        class="waiting-review"
        data-testid="waiting-review"
        :aria-describedby="undefined"
        @open-auto-focus.prevent
      >
        <header class="bar">
          <DialogTitle class="title">{{ t('waitingReview.title') }}</DialogTitle>
          <span v-if="cards.length" class="count" data-testid="waiting-left">{{
            t('waitingReview.left', { n: n(cards.length) }, cards.length)
          }}</span>
          <button
            type="button"
            class="close"
            :aria-label="t('waitingReview.close')"
            @click="emit('close')"
          >
            <X :size="20" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </header>

        <div class="stack">
          <span v-if="cards.length > 1" class="under" aria-hidden="true" />
          <article
            v-if="current"
            :key="current.key"
            class="card"
            :class="{ dragging }"
            :style="moved"
            :data-kind="current.kind"
            data-testid="waiting-card"
            @pointerdown="down"
            @pointermove="move"
            @pointerup="up"
            @pointercancel="cancel"
          >
            <p class="who">
              <template v-if="current.by">
                <AgentFace :name="current.by" :size="22" />
                <b>{{ current.by }}</b>
                <span v-if="current.at">{{ ago(current.at) }}</span>
              </template>
              <b v-else>{{ t('waitingReview.suggestion') }}</b>
            </p>
            <p v-if="current.title" class="where">{{ current.title }}</p>
            <div class="read">
              <template v-if="current.kind === 'comment'">
                <blockquote v-if="current.quote" class="passage">{{ current.quote }}</blockquote>
                <p v-for="(s, i) in current.said" :key="i" class="said">{{ s }}</p>
              </template>
              <template v-else>
                <p v-if="current.pieces.length" class="passage change">
                  <template v-for="(p, i) in current.pieces" :key="i"
                    ><del v-if="p.kind === 'del'">{{ p.text }}</del
                    ><ins v-else-if="p.kind === 'add'">{{ p.text }}</ins
                    ><span v-else>{{ p.text }}</span></template
                  >
                </p>
                <p v-else-if="current.kind === 'proposal'" class="said">{{ current.label }}</p>
                <p v-if="current.why" class="said why">{{ current.why }}</p>
              </template>
            </div>
            <form
              v-if="replying && current.kind === 'comment'"
              class="reply"
              @submit.prevent="send"
            >
              <textarea
                ref="field"
                v-model="words"
                rows="2"
                :aria-label="t('waitingReview.replyTo', { name: current.by })"
                :placeholder="t('waitingReview.replyTo', { name: current.by })"
              />
              <button type="submit" class="shiro-button primary" :disabled="!words.trim()">
                {{ t('waitingReview.send') }}
              </button>
            </form>
            <div v-else class="links">
              <button v-if="current.kind === 'comment'" type="button" @click="startReply">
                {{ t('waitingReview.reply') }}
              </button>
              <button v-if="current.doc" type="button" @click="open">
                {{ t('waitingReview.open') }}
              </button>
            </div>
            <span v-if="stamp" class="stamp" :class="{ left: dx < 0 }" aria-hidden="true">{{
              stamp
            }}</span>
          </article>
          <div v-else class="empty" data-testid="waiting-empty">
            <b>{{ t('waitingReview.done') }}</b>
            <span>{{ t('waitingReview.doneHint') }}</span>
          </div>
        </div>

        <p class="line" role="status">
          <template v-if="failed">{{ t('waitingReview.failed') }}</template>
          <template v-else-if="held">
            {{ t(`waitingReview.made.${held.verdict}`) }}
            <button type="button" data-testid="waiting-undo" @click="review.undo()">
              {{ t('waitingReview.undo') }}
            </button>
          </template>
          <template v-else-if="current && current.kind !== 'comment'">{{
            t('waitingReview.hint')
          }}</template>
        </p>
        <footer v-if="current" class="acts">
          <button
            type="button"
            class="shiro-button"
            data-testid="waiting-left-act"
            @click="go(false)"
          >
            <Clock v-if="left === 'later'" :size="18" :stroke-width="1.8" aria-hidden="true" />
            <X v-else :size="18" :stroke-width="1.8" aria-hidden="true" />
            {{ t(`waitingReview.${left}`) }}
          </button>
          <button
            type="button"
            class="shiro-button primary"
            data-testid="waiting-right-act"
            @click="go(true)"
          >
            <Check :size="18" :stroke-width="2" aria-hidden="true" />
            {{ t(`waitingReview.${right}`) }}
          </button>
        </footer>
        <footer v-else class="acts">
          <button type="button" class="shiro-button primary" @click="emit('close')">
            {{ t('waitingReview.close') }}
          </button>
        </footer>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.waiting-review {
  position: fixed;
  inset: 0;
  z-index: 60;
  display: flex;
  flex-direction: column;
  padding: env(safe-area-inset-top) 0 max(12px, env(safe-area-inset-bottom));
  background: var(--desk);
  overflow: hidden;
  outline: none;
}
.bar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 52px;
  padding: 0 8px 0 20px;
}
.title {
  margin: 0;
  font: var(--type-ui-body-strong);
}
.count {
  color: var(--ink-muted);
  font: var(--type-ui-body);
}
.close {
  display: grid;
  place-items: center;
  width: var(--touch-target);
  height: var(--touch-target);
  margin-left: auto;
  border: 0;
  background: none;
  color: var(--ink-muted);
}
.stack {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  padding: 8px 16px 18px;
}
.under {
  position: absolute;
  inset: 24px 28px 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sheet);
  background: var(--sheet);
}
.card {
  position: relative;
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px 20px 8px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sheet);
  background: var(--sheet);
  box-shadow: var(--shadow-float);
  /* Up and down scrolls the passage; sideways is the card's. */
  touch-action: pan-y;
  user-select: none;
  -webkit-user-select: none;
  transition:
    transform 180ms ease-out,
    opacity 180ms ease-out;
}
.card.dragging {
  transition: none;
}
@media (prefers-reduced-motion: reduce) {
  .card {
    transition: none;
  }
}
.who {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.who b {
  color: var(--ink);
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.where {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.read {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  overflow-wrap: anywhere;
}
.passage {
  margin: 0 0 14px;
  font-family: var(--font-serif);
  font-size: 18px;
  line-height: 1.55;
  white-space: pre-line;
}
blockquote.passage {
  padding-left: 12px;
  border-left: 2px solid var(--line-control);
  color: var(--ink-muted);
}
.change ins {
  background: var(--ai-soft);
  color: var(--ink);
  text-decoration: none;
  border-radius: 3px;
}
.change del + ins {
  margin-left: 3px;
}
.change del {
  color: var(--ink-faint);
  text-decoration-color: var(--vermilion);
}
.said {
  margin: 0 0 10px;
  font: var(--type-ui-body);
  font-size: 16px;
  line-height: 1.5;
  white-space: pre-line;
}
.why {
  color: var(--ink-muted);
}
.links {
  display: flex;
  gap: 20px;
}
.links button,
.line button {
  min-height: var(--touch-target);
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  text-decoration: underline;
  text-decoration-color: var(--line-control);
  text-underline-offset: 3px;
}
.reply {
  display: flex;
  align-items: flex-end;
  gap: 8px;
  padding-bottom: 8px;
}
.reply textarea {
  flex: 1;
  min-width: 0;
  padding: 10px 12px;
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  /* iOS zooms the page into a smaller one. */
  font-size: 16px;
  resize: none;
}
.reply .shiro-button {
  min-height: var(--touch-target);
}
.stamp {
  position: absolute;
  top: 16px;
  left: 16px;
  padding: 4px 12px;
  border-radius: var(--radius-pill);
  background: var(--ink);
  color: var(--on-ink);
  font: var(--type-ui-body-strong);
}
.stamp.left {
  left: auto;
  right: 16px;
  background: var(--ink-muted);
}
.line {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: var(--touch-target);
  margin: 0;
  padding: 0 20px;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  text-align: center;
}
.acts {
  flex: none;
  display: flex;
  gap: 10px;
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  padding: 0 16px;
}
.acts .shiro-button {
  flex: 1;
  min-height: 48px;
  justify-content: center;
}
.empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 0 24px;
  text-align: center;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.empty b {
  color: var(--ink);
  font-weight: 500;
}
</style>
