<script setup lang="ts">
import type { Comment, CommentReply } from '@shiro/core'
import {
  ArrowUp,
  ArrowUpRight,
  Ban,
  Check,
  CircleAlert,
  Clock,
  ListTodo,
  MessageSquare,
  MessagesSquare,
  MoreHorizontal,
  RotateCcw,
  Trash2,
  Undo2,
  Users,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCommentAuthor } from '../../composables/useCommentAuthor'
import { useProjectRole } from '../../composables/useProjectRole'
import { useReferences } from '../../composables/useReferences'
import { useReplyAfterShiro } from '../../composables/replyAfterShiro'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useBackend } from '../../backend/types'
import { useAiStore } from '../../stores/ai'
import { useBlocksStore } from '../../stores/blocks'
import { useCommentWritersStore } from '../../stores/commentWriters'
import { useCommentsStore } from '../../stores/comments'
import { usePassesStore } from '../../stores/passes'
import { peerName, usePresenceStore } from '../../stores/presence'
import { useNextScenesStore } from '../../stores/nextScenes'
import { useNoticesStore } from '../../stores/notices'
import { useSettingUpStore } from '../../stores/settingUp'
import { useShiroStore } from '../../stores/shiro'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import AiMark from '../base/AiMark.vue'
import MarkdownText from '../base/MarkdownText.vue'
import { trackedShown, useOpText } from '../../composables/changeOps'
import MentionMenu from '../base/MentionMenu.vue'
import RichField from '../base/RichField.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import IconButton from '../base/IconButton.vue'
import MenuRow from '../menu/MenuRow.vue'

// One comment's thread: who wrote it, the text, its replies, and what can be done with it. Used in
// the panel's list and beside the text in Write. The actions stay on one line in any language and
// any width: Resolve is a check, everything else is in the ⋯ menu, and Reply is a field to click.
// A comment and a reply are written in a RichField and kept as Markdown, so they show with their
// bold and their lists.
const props = withDefaults(
  defineProps<{
    comment: Comment
    /** Shows the passage it is about (the panel); beside the text the passage is right there. */
    quote?: boolean
    /** Names its scene, when the list holds more than one. */
    scene?: boolean
    active?: boolean
    /** Keys (the comment's id, or `id#n` for a reply) that just arrived and glow. */
    fresh?: Set<string>
  }>(),
  { quote: true, scene: false, active: false, fresh: () => new Set() },
)
const emit = defineEmits<{ reveal: [c: Comment] }>()
const { t, locale } = useI18n()
const comments = useCommentsStore()
const shiro = useShiroStore()
const ai = useAiStore()
const ui = useUiStore()
const workspace = useWorkspaceStore()
const passes = usePassesStore()
const presence = usePresenceStore()
const ago = useRelativeTime()
const role = useProjectRole()
const { me, isCloud } = useCommentAuthor()

const c = computed(() => props.comment)

// Someone the writer blocked, in a project they are both in: what they wrote is folded, with a way
// to read it, since the thread is about the writer's text too.
const blocks = useBlocksStore()
const writers = useCommentWritersStore()
/** What the writer chose to read all the same: the comment's id, or `id#n` for a reply. */
const read = ref(new Set<string>())
const show = (key: string) => (read.value = new Set(read.value).add(key))
const folded = computed(() => !read.value.has(c.value.id) && writers.hides(c.value))
const foldedReply = (r: CommentReply, i: number) =>
  !read.value.has(`${c.value.id}#${i}`) && writers.hides(c.value, r)
/** The people who may be blocked from this thread: co-authors, and the reader of a review link. */
const cloud = useBackend().cloud ?? null
const blockable = computed(() => writers.blockable(c.value))
function block(member: string, name: string) {
  const project = presence.project
  if (project) blocks.ask({ name, who: { project, member } })
}
/** A reader is known by their address, which their invitation holds, if they gave one. */
async function blockReader() {
  const { link, reader } = c.value.review ?? {}
  const list = link && cloud ? await cloud.api.reviewReaders(link).catch(() => []) : []
  const email = list.find((r) => r.id === reader)?.email
  if (email) blocks.ask({ name: c.value.author, who: { email, name: c.value.author } })
  else notices.say({ text: t('blocking.noAddress', { name: c.value.author }) })
}
/** This writer's role on the comment's scene: viewers only read the thread. */
/** A Carnet's page a comment is on, when it is not on a scene. */
const page = computed(() => {
  void workspace.worldVersion
  return workspace.vault?.node(c.value.doc) ? undefined : workspace.world?.get(c.value.doc)
})
const can = computed(() => role.can(workspace.vault?.node(c.value.doc)?.path ?? page.value?.path))
const sceneTitle = computed(
  () => workspace.vault?.node(c.value.doc)?.title ?? page.value?.name ?? t('comments.removedScene'),
)
const passName = (id?: string) => passes.list.find((p) => p.id === id)?.name ?? ''

// Replying: others typing a reply show under the thread, and this writer's typing is shared too.
const replying = ref(false)
const replyText = ref('')
const replyField = ref<InstanceType<typeof RichField>>()
/** [[Links]] in a reply read as links, as in the scene it is about. */
const references = useReferences(() => c.value.doc)
let sharing = false
watch([replyText, replying], ([text, on]) => {
  if (on && text.trim()) {
    presence.replying(c.value.id)
    sharing = true
  } else if (sharing) {
    presence.replying(null)
    sharing = false
  }
})
onBeforeUnmount(() => {
  if (sharing) presence.replying(null)
})
async function startReply() {
  replying.value = true
  await nextTick()
  replyField.value?.focus()
}
/** The reply box goes; the caret stays in the thread, on its Reply field. */
const replyOpen = ref<HTMLButtonElement>()
async function stopReply() {
  replying.value = false
  await nextTick()
  replyOpen.value?.focus()
}
const replyingLine = computed(() => {
  const who = presence.replyingIn(c.value.id)
  if (!who.length) return ''
  return t(
    'comments.replying',
    {
      names: new Intl.ListFormat(locale.value, { type: 'conjunction' }).format(
        who.map((p) => peerName(p, t)),
      ),
    },
    who.length,
  )
})
/** Shiro is the one being answered: its comment, or the thread's last word is Shiro's. */
const withShiro = computed(() => c.value.source === 'shiro' || !!c.value.replies?.at(-1)?.shiro)
async function sendReply() {
  const text = replyText.value
  if (!text.trim()) return
  const wasShiro = withShiro.value
  // Shiro is answering here: whatever is sent is for it, and waits under its answer (1A, 2A).
  const toShiro = !ai.toolsOff && answering.value
  await comments.reply(c.value.id, text, me.value, toShiro)
  replying.value = false
  replyText.value = ''
  // Sent while Shiro answers here, it is read at Shiro's next step; waiting its turn, Shiro reads
  // the whole thread when it comes.
  if (toShiro || shiro.lineup.includes(c.value.id)) return
  // A reply to Shiro (its comment, or a thread it last answered in), or one that asks for Shiro,
  // gets Shiro's answer in the thread.
  if (!ai.toolsOff && (wasShiro || comments.mentionsShiro(text))) {
    const fresh = comments.list.find((x) => x.id === c.value.id)
    if (fresh) await shiro.runThread(fresh, text)
  }
}
/** The replies sent while Shiro was answering here, not read by it yet (1A, 2A), by index. */
const settled = computed(() =>
  (c.value.replies ?? []).flatMap((r, i) => (r.waiting ? [] : [{ r, i }])),
)
const waiting = computed(() =>
  (c.value.replies ?? []).flatMap((r, i) => (r.waiting ? [{ r, i }] : [])),
)
/** Waiting for Shiro to finish another comment (3A), and the one it is on. */
const inLine = computed(() => shiro.lineup.includes(c.value.id))
const behind = computed(() => {
  const id = shiro.queuedBehind(c.value.id)
  const o = id ? comments.list.find((x) => x.id === id) : null
  if (!o) return null
  const said = o.quote || plainText(o.text)
  return { id: o.id, quote: said.length > 32 ? `${said.slice(0, 30).trimEnd()}…` : said }
})
const plainText = (md: string) =>
  md
    .replace(/[*_`#>[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
/**
 * Shiro was asked here and never answered (4A): the last word is this writer's, to Shiro, and
 * Shiro is not on it, nor holding it for later. The app closed meanwhile, or no model could answer.
 */
const missed = computed(() => {
  const x = c.value
  if (ai.toolsOff || x.resolved || x.source === 'review' || can.value === 'view') return false
  if (shiro.isAsked(x.id) || answering.value || next.isHeld(x.id)) return false
  const rs = x.replies ?? []
  const last = rs.at(-1)
  if (!last) return x.author === me.value && comments.mentionsShiro(x.text)
  if (last.shiro || last.author !== me.value) return false
  if (last.waiting || comments.mentionsShiro(last.text)) return true
  const prev = rs.at(-2)
  return prev ? !!prev.shiro : x.source === 'shiro'
})
/** Ask again: Shiro answers what it missed, the replies left waiting included. */
async function askAgain() {
  const took = comments.takeWaiting(c.value.id)
  const fresh = comments.list.find((x) => x.id === c.value.id)
  if (!fresh) return
  const text = took.length
    ? took.map((r) => r.text).join('\n\n')
    : ([...(fresh.replies ?? [])].reverse().find((r) => !r.shiro)?.text ?? fresh.text)
  await shiro.runThread(fresh, text)
}
/** A reply waiting for Shiro, taken back. */
function removeWaiting(at: string, author: string) {
  void comments.removeReply(c.value.id, at, author)
}
const notices = useNoticesStore()
/**
 * Deleting a comment Shiro is answering stops it (5A); what it had already changed in the book can
 * be taken back from the notice.
 */
async function deleteComment() {
  const id = c.value.id
  const wasAnswering = answering.value
  const ended = wasAnswering || inLine.value ? shiro.dropThread(id) : null
  await comments.remove(id)
  if (!ended) return
  const changed = await ended
  // Only an answer under way is worth a notice; a comment waiting its turn just goes.
  if (!wasAnswering) return
  notices.say({
    text: t('comments.queue.stopped'),
    ...(changed.length
      ? {
          action: {
            label: t('shiro.changes.undo'),
            run: () => {
              void (async () => {
                for (const turn of [...changed].reverse()) await shiro.undoChanges(turn)
              })()
            },
          },
        }
      : {}),
  })
}
// What Shiro proposes from the thread, shown as the words it changes (pick 6A): struck and new
// words under its reply, then Apply and Reject; once applied, Undo.
const changes = computed(() => shiro.threadChanges(c.value.id))
const next = useNextScenesStore()
/** Held for the end of the chapter Shiro is drafting (pick 4B): the line that says when. */
const held = computed(() => {
  if (!next.isHeld(c.value.id) || answering.value) return ''
  // Made at the taste check: Shiro takes it up when the writer goes on.
  if (next.ledger.taste === 'asked') return t('comments.whileDrafting.heldTaste')
  void workspace.version
  const v = workspace.vault
  const id = next.book.job?.current ?? next.live?.scene ?? null
  const ch = id && v ? v.chapterOf(id)?.title : ''
  return ch
    ? t('comments.whileDrafting.held', { chapter: ch })
    : t('comments.whileDrafting.heldPlain')
})
/** This comment steers the rest of the draft (pick 5A). */
const steers = computed(() => !!next.noteOf(c.value.id))
const { opLabel } = useOpText()
async function applyThread() {
  if (changes.value) await shiro.apply(changes.value.turn)
}
async function rejectThread() {
  if (changes.value) await shiro.reject(changes.value.turn)
}
async function undoThread() {
  if (changes.value) await shiro.undoChanges(changes.value.turn)
}
/** Shiro answering here now, and what it has written so far (pick 5A). */
const answering = computed(() => shiro.answering.includes(c.value.id))
const live = computed(() => shiro.threadLive[c.value.id] ?? '')
const card = ref<HTMLElement>()
// Shiro's answer is in: the reply box opens with the caret in it, unless the writer typed elsewhere.
useReplyAfterShiro(
  () => answering.value,
  () => card.value,
  () => can.value !== 'view' && startReply(),
)
/** The last reply is Shiro's and a thread holds it: it can go on in the chat (pick 4C). */
/** While With AI sets the book up, there is no chat to go on in (pick 1A). */
const settingUp = useSettingUpStore()
const canContinue = computed(
  () =>
    !ai.toolsOff &&
    !settingUp.chatless &&
    !answering.value &&
    !!comments.list.find((x) => x.id === c.value.id)?.replies?.at(-1)?.shiro &&
    !!shiro.threadOf(c.value.id),
)
function discuss() {
  shiro.discuss(c.value)
  ui.shiroOpen = true
}
function openThread() {
  void shiro.openThread(c.value.id)
  ui.shiroOpen = true
}

// The comment as a task on the Worklist (revision passes): its pass and its due day.
const tasking = ref(false)
const taskPass = ref('')
const taskDue = ref('')
function editTask() {
  tasking.value = true
  taskPass.value = c.value.task?.pass ?? passes.active?.id ?? ''
  taskDue.value = c.value.task?.due ?? ''
}
async function saveTask() {
  tasking.value = false
  const task = c.value.task
  await comments.setTask(c.value.id, {
    ...(task?.from ? { from: task.from } : {}),
    ...(task?.spot ? { spot: task.spot } : {}),
    ...(taskPass.value ? { pass: taskPass.value } : {}),
    ...(taskDue.value ? { due: taskDue.value } : {}),
  })
}
async function clearTask() {
  tasking.value = false
  await comments.setTask(c.value.id, null)
}
const mayDelete = computed(() => c.value.source === 'writer' || c.value.source === 'shiro')
const mayShare = computed(() => comments.isPrivate(c.value) && isCloud.value)
defineExpose({ startReply })
</script>

<template>
  <article
    v-if="folded"
    class="comment-card folded"
    :aria-label="t('blocking.comment')"
    :data-comment-card="comment.id"
    data-testid="blocked-comment"
  >
    <span>{{ t('blocking.comment') }}</span>
    <button type="button" class="link" @click="show(comment.id)">{{ t('blocking.show') }}</button>
  </article>
  <article
    v-else
    ref="card"
    class="comment-card"
    :class="{ active, fresh: fresh.has(comment.id) }"
    :aria-label="t('comments.by', { name: comment.author })"
    :data-comment-card="comment.id"
  >
    <button
      v-if="quote && comment.quote"
      type="button"
      class="quote"
      @click="emit('reveal', comment)"
    >
      {{ comment.quote }}
    </button>
    <p
      v-if="quote && comment.quote && comments.detached.has(comment.id)"
      class="detached"
      data-testid="detached"
    >
      {{ t('comments.detached') }}
    </p>
    <div class="head">
      <p class="meta">
        <b>{{ comment.author }}</b>
        <span v-if="comment.source === 'review'"> · {{ t('comments.reviewer') }}</span>
        <span v-if="comment.shiro?.kind" class="kind"> · {{ comment.shiro.kind }}</span>
        <span v-if="mayShare" class="badge">{{ t('comments.onlyYou') }}</span>
        <span v-if="scene"> · {{ sceneTitle }}</span>
        · <span class="ago">{{ ago(comment.at) }}</span>
        <span v-if="comment.shiro?.model" class="model" data-testid="comment-model">
          · {{ comment.shiro.model }}</span
        >
      </p>
      <template v-if="can !== 'view'">
        <IconButton
          v-if="!comment.resolved"
          :label="t('comments.resolve')"
          :size="26"
          class="act"
          @click="comments.resolve(comment.id)"
        >
          <Check :size="16" :stroke-width="2" />
        </IconButton>
        <IconButton
          v-else
          :label="t('comments.reopen')"
          :size="26"
          class="act"
          @click="comments.resolve(comment.id, false)"
        >
          <RotateCcw :size="15" :stroke-width="1.8" />
        </IconButton>
        <DropdownMenuRoot>
          <DropdownMenuTrigger
            class="act more"
            :aria-label="t('comments.more')"
            data-testid="comment-more"
          >
            <MoreHorizontal :size="16" :stroke-width="1.8" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuPortal>
            <DropdownMenuContent class="shiro-menu" align="end" :side-offset="4">
              <MenuRow
                v-if="!ai.toolsOff && !settingUp.chatless"
                :icon="MessagesSquare"
                :label="t('comments.discuss')"
                @select="discuss"
              />
              <MenuRow
                v-if="shiro.threadOf(comment.id) && !settingUp.chatless"
                :icon="MessageSquare"
                :label="t('comments.openAsChat')"
                @select="openThread"
              />
              <MenuRow
                :icon="ListTodo"
                :label="comment.task ? t('worklist.editTask') : t('worklist.makeTask')"
                data-testid="make-task"
                @select="editTask"
              />
              <MenuRow
                v-if="mayShare"
                :icon="Users"
                :label="t('comments.share')"
                @select="comments.share([comment.id])"
              />
              <MenuRow
                v-for="p in blockable"
                :key="p.member"
                :icon="Ban"
                :label="t('blocking.blockName', { name: p.name })"
                data-testid="comment-block"
                @select="block(p.member, p.name)"
              />
              <MenuRow
                v-if="comment.source === 'review' && comment.review?.reader && cloud?.state.account"
                :icon="Ban"
                :label="t('blocking.blockName', { name: comment.author })"
                data-testid="comment-block"
                @select="blockReader"
              />
              <MenuRow
                v-if="mayDelete"
                :icon="Trash2"
                :label="t('comments.delete')"
                danger
                @select="deleteComment"
              />
            </DropdownMenuContent>
          </DropdownMenuPortal>
        </DropdownMenuRoot>
      </template>
    </div>
    <p v-if="comment.review?.reaction || comment.review?.topic" class="reaction">
      {{
        [
          comment.review.topic ? t(`comments.topics.${comment.review.topic}`) : '',
          comment.review.reaction ? t(`comments.reactions.${comment.review.reaction}`) : '',
        ]
          .filter(Boolean)
          .join(' · ')
      }}
    </p>
    <MarkdownText v-if="comment.text" class="text" :text="comment.text" compact />
    <p v-if="comment.task && !tasking" class="task-line" data-testid="comment-task">
      <span class="task-tag">{{ t('worklist.task') }}</span>
      <span v-if="passName(comment.task.pass)">{{ passName(comment.task.pass) }}</span>
      <span v-if="comment.task.due">{{ t('worklist.due', { day: comment.task.due }) }}</span>
    </p>
    <form v-if="tasking" class="task-box" @submit.prevent="saveTask">
      <label class="shiro-field">
        {{ t('worklist.pass') }}
        <ShiroSelect v-model="taskPass">
          <option value="">{{ t('worklist.noPass') }}</option>
          <option v-for="p in passes.list" :key="p.id" :value="p.id">{{ p.name }}</option>
        </ShiroSelect>
      </label>
      <label class="shiro-field">
        {{ t('worklist.dueLabel') }}
        <input v-model="taskDue" type="date" class="shiro-input" />
      </label>
      <div class="actions">
        <button v-if="comment.task" type="button" class="shiro-button" @click="clearTask">
          {{ t('worklist.removeTask') }}
        </button>
        <button type="button" class="shiro-button" @click="tasking = false">
          {{ t('scene.cancel') }}
        </button>
        <button type="submit" class="shiro-button primary" data-testid="save-task">
          {{ t('worklist.save') }}
        </button>
      </div>
    </form>
    <div
      v-for="{ r, i } in settled"
      :key="i"
      class="reply"
      :class="{ shiro: r.shiro, fresh: fresh.has(`${comment.id}#${i}`) }"
    >
      <!-- Shiro's reply says only who, when and with which model, quietly: what it did to the
           text shows as the change under it, not as a list of its steps. -->
      <p v-if="r.shiro" class="meta who-shiro">
        <AiMark :size="16" /><b>{{ r.author }}</b> · {{ ago(r.at)
        }}<span v-if="r.shiro.model" class="model" data-testid="reply-model">
          · {{ r.shiro.model }}</span
        >
      </p>
      <p v-else-if="foldedReply(r, i)" class="folded" data-testid="blocked-reply">
        <span>{{ t('blocking.reply') }}</span>
        <button type="button" class="link" @click="show(`${comment.id}#${i}`)">
          {{ t('blocking.show') }}
        </button>
      </p>
      <p v-else class="meta">
        <b>{{ r.author }}</b> · {{ ago(r.at) }}
      </p>
      <MarkdownText v-if="r.shiro || !foldedReply(r, i)" class="text" :text="r.text" compact />
    </div>
    <p v-if="replyingLine" class="note replying" role="status" data-testid="comment-replying">
      {{ replyingLine }} <span class="dots" aria-hidden="true"><i /><i /><i /></span>
    </p>
    <div
      v-if="answering"
      class="reply shiro answering"
      role="status"
      :aria-label="t('comments.thinking')"
      data-testid="comment-answering"
    >
      <p class="meta who-shiro">
        <AiMark :size="16" busy /><b>Shiro</b>
        <span class="spacer" />
        <button
          type="button"
          class="stop"
          data-testid="comment-stop"
          @click="shiro.stopThread(comment.id)"
        >
          {{ t('comments.stop') }}
        </button>
      </p>
      <MarkdownText v-if="live.trim()" class="text" :text="live" compact />
      <span v-else class="dots ai" aria-hidden="true"><i /><i /><i /></span>
    </div>
    <!-- Sent while Shiro answers: under its answer, read at its next step (1A, 2A). Still
         waiting once nothing runs, Shiro did not get to it (4A). -->
    <div
      v-for="{ r, i } in waiting"
      :key="`w${i}`"
      class="reply waiting"
      :class="{ fresh: fresh.has(`${comment.id}#${i}`) }"
      data-testid="comment-waiting"
    >
      <p class="meta">
        <b>{{ r.author }}</b> · {{ ago(r.at) }}
      </p>
      <MarkdownText class="text" :text="r.text" compact />
      <p v-if="answering || shiro.isAsked(comment.id)" class="queued" data-testid="comment-queued">
        <Clock :size="13" aria-hidden="true" />
        <span>{{ t('comments.queue.busy') }}</span>
        <button
          v-if="r.author === me"
          type="button"
          class="link quiet"
          data-testid="comment-queued-remove"
          @click="removeWaiting(r.at, r.author)"
        >
          {{ t('comments.queue.remove') }}
        </button>
      </p>
    </div>
    <!-- Waiting for Shiro to finish another comment (3A). -->
    <div v-if="inLine" class="queued line" data-testid="comment-in-line">
      <Clock :size="13" aria-hidden="true" />
      <span v-if="behind"
        ><i18n-t keypath="comments.queue.behind" tag="span" scope="global"
          ><template #quote
            ><button
              type="button"
              class="link plain"
              data-testid="comment-in-line-other"
              @click="comments.active = behind.id"
            >
              {{ behind.quote }}
            </button></template
          ></i18n-t
        ></span
      >
      <span v-else>{{ t('comments.queue.busy') }}</span>
      <span class="queued-acts">
        <button
          type="button"
          class="link"
          data-testid="comment-answer-now"
          @click="shiro.answerNow(comment.id)"
        >
          {{ t('comments.queue.answerNow') }}
        </button>
        <button
          type="button"
          class="link quiet"
          data-testid="comment-leave-line"
          @click="shiro.leaveQueue(comment.id)"
        >
          {{ t('comments.queue.cancel') }}
        </button>
      </span>
    </div>
    <p v-if="missed" class="queued missed" data-testid="comment-missed">
      <CircleAlert :size="13" aria-hidden="true" />
      <span>{{ t('comments.queue.missed') }}</span>
      <button type="button" class="link" data-testid="comment-ask-again" @click="askAgain">
        {{ t('comments.queue.again') }}
      </button>
    </p>
    <!-- With AI's whole draft: Shiro takes this up at the chapter's end (4B), and what it asks of
         the rest of the book is kept for the scenes still to write (5A). -->
    <p v-if="held" class="draft-line" data-testid="comment-held">
      <Clock :size="13" aria-hidden="true" />
      <span>{{ held }}</span>
    </p>
    <p v-if="steers" class="draft-line ai" data-testid="comment-steers">
      <AiMark :size="13" />
      <span
        >{{ t('comments.whileDrafting.steers') }}
        <button
          type="button"
          class="link"
          data-testid="comment-steers-remove"
          @click="next.dropNote(comment.id)"
        >
          {{ t('comments.whileDrafting.remove') }}
        </button></span
      >
    </p>
    <div
      v-if="changes && can === 'edit'"
      class="thread-changes"
      :data-state="changes.cs.state"
      data-testid="thread-changes"
    >
      <template v-for="(op, i) in changes.cs.ops" :key="i">
        <p v-if="op.kind === 'text'" class="diff">
          <template v-for="(d, di) in trackedShown(op)" :key="di"
            ><del v-if="d.kind === 'del'">{{ d.text }}</del
            ><ins v-else-if="d.kind === 'add'">{{ d.text }}</ins
            ><template v-else>{{ d.text }}</template></template
          >
        </p>
        <p v-else-if="op.kind === 'insert'" class="diff">
          <ins>{{ op.text.trim() }}</ins>
        </p>
        <p v-else class="op-name">{{ opLabel(op) }}</p>
      </template>
      <div v-if="changes.cs.state === 'proposed'" class="change-actions">
        <button type="button" class="shiro-button small primary" @click="applyThread">
          {{ t('shiro.changes.apply') }}
        </button>
        <button type="button" class="shiro-button small quiet" @click="rejectThread">
          {{ t('shiro.changes.reject') }}
        </button>
      </div>
      <div v-else class="change-actions">
        <span class="applied">{{ t('shiro.changes.applied') }}</span>
        <button type="button" class="shiro-button small quiet" @click="undoThread">
          <Undo2 :size="14" :stroke-width="1.8" aria-hidden="true" />{{ t('shiro.changes.undo') }}
        </button>
      </div>
    </div>
    <button
      v-if="canContinue"
      type="button"
      class="to-chat"
      data-testid="comment-to-chat"
      @click="openThread"
    >
      {{ t('comments.continueInChat')
      }}<ArrowUpRight :size="13" :stroke-width="1.8" aria-hidden="true" />
    </button>
    <form v-if="replying" class="reply-box" @submit.prevent="sendReply">
      <div class="box-wrap" @keydown.esc.stop="stopReply">
        <RichField
          ref="replyField"
          v-model="replyText"
          class="box"
          :label="t('comments.reply')"
          :placeholder="withShiro ? t('comments.replyShiro') : t('comments.reply')"
          :references="references"
          testid="comment-reply"
          enter-sends
          @send="sendReply"
        />
        <MentionMenu v-model="replyText" :field="replyField?.mention" :shiro="!ai.toolsOff" />
      </div>
      <div class="reply-foot">
        <span class="hint">{{ t('comments.sendHint') }}</span>
        <button
          type="submit"
          class="send"
          :aria-label="t('comments.send')"
          :disabled="!replyText.trim()"
        >
          <ArrowUp :size="15" :stroke-width="2.2" aria-hidden="true" />
        </button>
      </div>
    </form>
    <button
      v-else-if="can !== 'view'"
      ref="replyOpen"
      type="button"
      class="reply-open"
      @click="startReply"
    >
      {{ withShiro ? t('comments.replyShiro') : t('comments.reply') }}
    </button>
  </article>
</template>

<style scoped>
.comment-card {
  padding: 10px 10px 10px 12px;
  border: 1px solid transparent;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.comment-card.active {
  border-color: var(--line-control);
  background: var(--sheet);
  box-shadow: var(--shadow-card);
}
.quote {
  display: -webkit-box;
  width: 100%;
  margin: 0 0 8px;
  padding: 0 0 0 9px;
  border: 0;
  border-left: 2px solid var(--label-ochre);
  background: none;
  text-align: left;
  font: var(--type-ui-body);
  font-family: var(--font-serif);
  color: var(--ink-muted);
  cursor: pointer;
  overflow: hidden;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.quote:hover {
  color: var(--ink);
}
.detached {
  margin: -4px 0 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  font-style: italic;
}
.head {
  display: flex;
  align-items: flex-start;
  gap: 2px;
}
.head .meta {
  flex: 1;
  padding-top: 3px;
}
.act {
  flex: none;
  color: var(--ink-muted);
}
.more {
  display: inline-grid;
  place-items: center;
  width: 26px;
  height: 26px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  cursor: pointer;
}
.more:hover,
.more[data-state='open'] {
  background: var(--hover);
  color: var(--ink);
}
.meta {
  margin: 0 0 4px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.meta b {
  color: var(--ink);
  font-weight: 500;
}
.meta .ago {
  white-space: nowrap;
}
.badge {
  margin-left: 6px;
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--ai-soft);
  color: var(--ai);
}
.meta .model {
  color: var(--ink-faint);
}
.who-shiro .model {
  font-weight: 400;
  color: var(--ink-faint);
}
.reaction {
  display: inline-block;
  margin: 0 0 4px;
  padding: 1px 8px;
  border-radius: var(--radius-pill);
  background: var(--paper-sunken);
  font: var(--type-ui-body);
  color: var(--ink);
}
.text {
  margin: 0 0 6px;
  font: var(--type-ui-body);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.task-line {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin: 4px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.task-tag {
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: var(--sheet-sunken);
  color: var(--ink);
  font-weight: 500;
}
.active .task-tag {
  background: var(--paper-sunken);
}
.task-box {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 8px;
}
.reply {
  margin: 6px 0 0 10px;
  padding-left: 10px;
  border-left: 1px solid var(--line);
}
.reply.shiro {
  border-left-color: var(--ai);
}
.draft-line {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  margin: 6px 0 0;
  padding: 5px 8px;
  border-radius: var(--radius-sm);
  background: var(--paper-sunken);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.draft-line > :first-child {
  flex: none;
  margin-top: 2px;
}
.draft-line.ai {
  background: var(--ai-soft);
  color: var(--ai);
}
.draft-line .link {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-decoration: underline;
  cursor: pointer;
}
.reply.waiting > .meta,
.reply.waiting > .text {
  opacity: 0.66;
}
.queued {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 6px;
  align-items: flex-start;
  margin: 4px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.queued > svg {
  flex: none;
  margin-top: 2px;
}
.queued > span:not(.queued-acts) {
  flex: 1 1 0;
}
.queued.line {
  margin-top: 8px;
}
.queued-acts {
  display: flex;
  gap: 10px;
  flex-basis: 100%;
  padding-left: 19px;
}
.queued.missed > svg {
  color: var(--label-ochre);
}
.queued .link {
  flex: none;
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  color: var(--ai);
  text-decoration: underline;
  text-underline-offset: 2px;
  text-decoration-thickness: 1px;
  cursor: pointer;
}
.queued .link.quiet {
  color: var(--ink-muted);
}
.queued .link.plain {
  color: var(--ink-muted);
  text-decoration: none;
}
.queued .link.plain:hover {
  color: var(--ink);
}
.note {
  margin: 6px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.replying {
  display: flex;
  align-items: center;
  gap: 6px;
}
.dots {
  display: inline-flex;
  gap: 3px;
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
/* Shiro's replies: its ensō, its name in the AI colour. */
.who-shiro {
  display: flex;
  align-items: center;
  gap: 5px;
}
.who-shiro b {
  color: var(--ai);
}
.who-shiro .spacer {
  flex: 1;
}
.stop {
  padding: 0 6px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  cursor: pointer;
}
.stop:hover {
  background: var(--hover);
  color: var(--ink);
}
.dots.ai {
  padding: 4px 0 6px;
  color: var(--ai);
}
.thread-changes {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 6px 0 0 10px;
  padding-left: 10px;
  border-left: 1px solid var(--ai);
}
.diff {
  margin: 0;
  padding: 6px 9px;
  border-radius: var(--radius-md);
  background: var(--sheet);
  font: var(--type-ui-body);
  font-family: var(--font-serif);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.comment-card.active .diff {
  background: var(--sheet-sunken);
}
.diff del {
  color: var(--ink-muted);
  text-decoration-color: color-mix(in srgb, var(--ink) 55%, transparent);
}
.diff del + ins {
  margin-left: 0.25em;
}
.diff ins {
  padding: 0 2px;
  border-radius: 2px;
  text-decoration: none;
  background: var(--ai-soft);
  color: var(--ai);
}
.op-name {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.change-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.applied {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.change-actions .shiro-button {
  gap: 4px;
}
/* Where a thread with Shiro can go on, in the chat (pick 4C). */
.to-chat {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  margin: 6px 0 0 20px;
  padding: 0 4px;
  border: 0;
  border-radius: var(--radius-sm);
  background: none;
  font: var(--type-ui-meta);
  font-weight: 500;
  color: var(--ai);
  cursor: pointer;
}
.to-chat:hover {
  background: var(--ai-soft);
}
.reply-box {
  margin-top: 8px;
  padding: 6px 8px 6px 10px;
  border: 1px solid var(--field-edge);
  border-radius: var(--radius-md);
  background: var(--lift);
}
.reply-box:focus-within {
  border-color: var(--field-edge-hover);
}
.reply-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 2px;
}
.reply-foot .hint {
  flex: 1;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.send {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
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
.send:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
.reply-box .box {
  width: 100%;
  max-height: calc(50 * var(--vh));
  overflow-y: auto;
  color: var(--ink);
  font: var(--type-ui-body);
}
.reply-box .box.rich-field :deep(.field-text) {
  min-height: 1lh;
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
.reply-open:hover {
  border-color: var(--line-control);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 6px;
}
.comment-card.fresh,
.reply.fresh {
  animation: comment-fresh 2.6s ease both;
}
@keyframes comment-fresh {
  0%,
  40% {
    background-color: color-mix(in srgb, var(--accent, var(--ai)) 12%, transparent);
  }
}
@media (prefers-reduced-motion: reduce) {
  .comment-card.fresh,
  .reply.fresh,
  .dots i {
    animation: none;
  }
}
</style>
