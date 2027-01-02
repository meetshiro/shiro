<script setup lang="ts">
import { plainMarkdown } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import type { ForYouItem } from '../../composables/forYou'
import { useForYouLine } from '../../composables/forYouLine'
import { usePhoneNav } from '../../composables/phoneNav'
import { useRelativeTime } from '../../composables/useRelativeTime'
import { useAgentNewsStore } from '../../stores/agentNews'
import { useCommentsStore } from '../../stores/comments'
import { useForYouStore } from '../../stores/forYou'
import { useInboxStore } from '../../stores/inbox'
import { initialsOf, usePresenceStore } from '../../stores/presence'
import { useWorkspaceStore } from '../../stores/workspace'
import AgentFace from '../write/AgentFace.vue'

// The Inbox's For you tab: what asks something of the writer (a tag, an answer in their thread, a
// change waiting for their OK), then, quieter, what happened in the book (readers' notes, takes
// agents made). Opening one goes to it; it also leaves the list once acted on, and each can be
// marked read on its own.
const { t } = useI18n()
const router = useRouter()
const ago = useRelativeTime()
const forYou = useForYouStore()
const comments = useCommentsStore()
const inbox = useInboxStore()
const workspace = useWorkspaceStore()
const agentNews = useAgentNewsStore()
const presence = usePresenceStore()
const { line } = useForYouLine()

const mine = computed(() => forYou.items.filter((x) => x.part === 'you'))
const book = computed(() => forYou.items.filter((x) => x.part === 'book'))

/** A co-author's colour, as the header and the outline show them. */
function colourOf(name: string) {
  for (const p of presence.people.values()) if (p.name === name) return p.colour
  return ''
}
/** What was said, as it reads (a comment's Markdown without its marks), on two lines at most. */
const quote = (x: ForYouItem) =>
  x.kind === 'take' || x.kind === 'proposal' ? '' : plainMarkdown(x.text)
function action(x: ForYouItem): string {
  if (x.kind === 'proposal') return t('forYou.act.review')
  if (x.kind === 'take') return t('forYou.act.readBeside')
  if (x.kind === 'mention' || x.kind === 'reply') return t('forYou.act.reply')
  return t('forYou.act.open')
}

/** On a phone, all that waits as a stack of cards (components/waiting). */
const { phone } = usePhoneNav()
function review() {
  inbox.open = false
  void router.push({ query: { ...router.currentRoute.value.query, review: '1' } })
}

/** Goes to it: the comment in its scene's Comments, the note, the take beside the text. */
async function open(x: ForYouItem) {
  forYou.markRead([x.id])
  inbox.open = false
  if (x.kind === 'take' && x.doc && x.alternative) {
    agentNews.request('beside', x.doc, x.alternative)
    return
  }
  if (x.doc && workspace.vault?.node(x.doc))
    await router.push({
      name: 'lens',
      params: { projectId: workspace.currentId, lens: 'write' },
      query: { scene: x.doc },
    })
  if (x.kind === 'note') return
  if (x.kind === 'readers') comments.reader = x.by
  comments.open = true
  if (x.comment) comments.active = x.comment
}
</script>

<template>
  <div class="for-you" data-testid="for-you">
    <p v-if="!forYou.items.length" class="empty">
      <b>{{ t('forYou.none') }}</b>
      <span>{{ t('forYou.noneHint') }}</span>
    </p>
    <button
      v-if="phone && mine.length"
      type="button"
      class="shiro-button through"
      data-testid="for-you-review"
      @click="review"
    >
      {{ t('waitingReview.all') }}
    </button>
    <template v-for="part in [mine, book]" :key="part === mine ? 'you' : 'book'">
      <h3 v-if="part === book && book.length" class="part">{{ t('forYou.inBook') }}</h3>
      <article
        v-for="x in part"
        :key="x.id"
        class="item"
        :class="{ unread: !forYou.isRead(x.id), quiet: x.part === 'book' }"
        :data-kind="x.kind"
        data-testid="for-you-item"
      >
        <AgentFace v-if="x.agent" :name="x.by" :size="24" />
        <span
          v-else
          class="face"
          :class="{ reader: x.kind === 'readers', none: !x.by }"
          :style="colourOf(x.by) ? { background: colourOf(x.by) } : undefined"
          aria-hidden="true"
          >{{ x.by ? initialsOf(x.by).slice(0, 1) : '@' }}</span
        >
        <div class="main">
          <button type="button" class="line" @click="open(x)">{{ line(x) }}</button>
          <p v-if="quote(x)" class="quote">{{ quote(x) }}</p>
          <p class="when">{{ ago(x.at) }}</p>
          <div class="acts">
            <button
              type="button"
              class="shiro-button small"
              :class="{ primary: x.part === 'you' }"
              data-testid="for-you-open"
              @click="open(x)"
            >
              {{ action(x) }}
            </button>
            <button
              v-if="!forYou.isRead(x.id)"
              type="button"
              class="shiro-button small quiet"
              data-testid="for-you-read"
              @click="forYou.markRead([x.id])"
            >
              {{ t('forYou.markRead') }}
            </button>
          </div>
        </div>
        <i v-if="!forYou.isRead(x.id)" class="dot" :aria-label="t('forYou.unread')" />
      </article>
    </template>
  </div>
</template>

<style scoped>
.for-you {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-height: 0;
  overflow: auto;
  padding: 2px 0 8px;
}
.empty {
  display: grid;
  gap: 2px;
  margin: 12px 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.empty b {
  color: var(--ink);
  font-weight: 500;
}
.through {
  align-self: stretch;
  justify-content: center;
  min-height: var(--touch-target);
  margin-bottom: 8px;
}
.part {
  margin: 10px 4px 2px;
  font: var(--type-ui-label);
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.item {
  position: relative;
  display: grid;
  grid-template-columns: 24px minmax(0, 1fr);
  gap: 10px;
  padding: 8px 22px 8px 6px;
  border-radius: var(--radius-md);
}
.item:hover {
  background: var(--hover);
}
.item.quiet:not(:hover) .line {
  color: var(--ink-muted);
}
.face {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--ink-muted);
  color: var(--sheet);
  font: var(--type-ui-label);
}
.face.reader,
.face.none {
  background: var(--ai-soft);
  color: var(--ai);
}
.main {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.line {
  padding: 0;
  border: 0;
  background: none;
  text-align: left;
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.quote {
  margin: 2px 0 0;
  padding-left: 8px;
  border-left: 2px solid var(--line-control);
  font-family: var(--font-serif);
  font-size: 14px;
  font-style: italic;
  line-height: 1.4;
  color: var(--ink-muted);
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}
.when {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.acts {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}
.dot {
  position: absolute;
  top: 14px;
  right: 8px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--vermilion);
}
</style>
