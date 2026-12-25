<script setup lang="ts">
import CommentCard from '../comments/CommentCard.vue'
import CommentDraft from '../comments/CommentDraft.vue'
import { REVIEW_REACTIONS, REVIEW_TOPICS, type Comment } from '@shiro/core'
import { ListFilter, RefreshCw } from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuPortal,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuRoot,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useCommentAuthor } from '../../composables/useCommentAuthor'
import { useProjectRole } from '../../composables/useProjectRole'
import { useAgentsStore } from '../../stores/agents'
import { useAiStore } from '../../stores/ai'
import { useCommentsStore } from '../../stores/comments'
import { useShiroStore } from '../../stores/shiro'
import { useWorkspaceStore } from '../../stores/workspace'
import IconButton from '../base/IconButton.vue'
import ProposalCard from './ProposalCard.vue'
import { waitingIn } from '../../composables/changeOps'

// Comments in the Shiro panel (handoff, Inspector: comments live in the panel): the open scene's
// threads, or every scene's, open or resolved. Reviewers' comments from review links land here
// too, with their names; clicking a quote shows the passage in the text.
/** Whose comments: these scenes, or the whole project's when left out. */
const props = defineProps<{ docs?: string[] }>()
const { t } = useI18n()
const comments = useCommentsStore()
const shiro = useShiroStore()
const workspace = useWorkspaceStore()
const ai = useAiStore()
const router = useRouter()
const agents = useAgentsStore()

/** The scene the caret is in, so a comment elsewhere can open its scene. */
const scene = computed(() => (shiro.focus.view === 'write' ? shiro.focus.scene : null))
const show = ref<'open' | 'resolved'>('open')
const shown = computed(() => {
  void workspace.version
  const all = props.docs ? props.docs.flatMap((id) => comments.forDoc(id)) : comments.list
  return all
    .filter((c) => (show.value === 'open' ? !c.resolved : c.resolved))
    .filter(comments.shows)
    .sort((a, b) => b.at.localeCompare(a.at))
})
// What was on screen at the last look, so a comment or reply that arrives glows. Declared before
// the watch that reads them: it runs once at once, while the component is still being set up.
const fresh = ref(new Set<string>())
let seen: Map<string, number> | null = null
const glow = (key: string) => {
  fresh.value = new Set([...fresh.value, key])
  setTimeout(() => {
    const next = new Set(fresh.value)
    next.delete(key)
    fresh.value = next
  }, 2600)
}
watch(
  () => shown.value.map((c) => [c.id, c.replies?.length ?? 0] as const),
  (now) => {
    const had = seen
    seen = new Map(now)
    if (!had) return
    for (const [id, n] of now) {
      const was = had.get(id)
      if (was === undefined) glow(id)
      else if (n > was) glow(`${id}#${n - 1}`)
    }
  },
  { immediate: true },
)
/**
 * What agents and co-authors who may only suggest propose here: comments with Apply and Reject,
 * first in the open list (never in the Ask Shiro chat). Shown to everyone, applied by whoever may
 * edit the whole book.
 */
const proposals = computed(() =>
  show.value === 'open' && comments.filter !== 'shiro' && !comments.feedback && !comments.reader
    ? agents.proposals.filter((p) => waitingIn(p.change, props.docs) > 0).reverse()
    : [],
)
/** Readers' comments are in the project: the filter also sorts them by kind and by reader. */
const hasReaders = computed(() => comments.readerNames.length > 0)
const narrowed = computed(
  () => comments.filter !== 'all' || !!comments.feedback || !!comments.reader,
)
/** Shiro's comments shown here that only this writer can see. */
const privateShown = computed(() => shown.value.filter((c) => comments.isPrivate(c)))
const { isCloud } = useCommentAuthor()
// Only those who may edit the whole book apply proposals.
const role = useProjectRole()
// A comment just started here shows in the open list, at the top.
watch(
  () => comments.draft,
  (d) => {
    if (d) show.value = 'open'
  },
  { immediate: true },
)

function reveal(c: Comment) {
  comments.active = c.id
  if (scene.value === c.doc || !workspace.vault?.node(c.doc)) return
  void router.push({
    name: 'lens',
    params: { projectId: workspace.currentId, lens: 'write' },
    query: { scene: c.doc },
  })
}

const pulling = ref(false)
const arrived = ref<number | null>(null)
async function refresh() {
  pulling.value = true
  arrived.value = await comments.pull(true).catch(() => 0)
  pulling.value = false
}
</script>

<template>
  <div class="comments" data-testid="comments">
    <div class="filters">
      <div class="shiro-segmented" role="group" :aria-label="t('comments.show')">
        <button type="button" :aria-pressed="show === 'open'" @click="show = 'open'">
          {{ t('comments.open') }}
        </button>
        <button type="button" :aria-pressed="show === 'resolved'" @click="show = 'resolved'">
          {{ t('comments.resolved') }}
        </button>
      </div>
      <span class="spacer" />
      <DropdownMenuRoot>
        <DropdownMenuTrigger
          class="whose"
          :class="{ narrowed }"
          :aria-label="
            comments.filter === 'all'
              ? t('comments.whose')
              : `${t('comments.whose')}: ${t(`comments.filter.${comments.filter}`)}`
          "
          :title="t('comments.whose')"
          data-testid="comments-whose"
        >
          <ListFilter :size="16" :stroke-width="1.8" aria-hidden="true" />
          <i v-if="narrowed" class="dot" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="end" :side-offset="6">
            <DropdownMenuLabel class="shiro-menu-label">{{
              t('comments.whose')
            }}</DropdownMenuLabel>
            <DropdownMenuRadioGroup v-model="comments.filter">
              <DropdownMenuRadioItem
                v-for="f in ['all', 'people', 'shiro'] as const"
                :key="f"
                :value="f"
                class="shiro-menu-item"
                >{{ t(`comments.filter.${f}`) }}</DropdownMenuRadioItem
              >
            </DropdownMenuRadioGroup>
            <template v-if="hasReaders">
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuLabel class="shiro-menu-label">{{
                t('comments.feedback')
              }}</DropdownMenuLabel>
              <DropdownMenuRadioGroup v-model="comments.feedback" data-testid="comments-feedback">
                <DropdownMenuRadioItem value="" class="shiro-menu-item">{{
                  t('comments.anyFeedback')
                }}</DropdownMenuRadioItem>
                <DropdownMenuRadioItem
                  v-for="k in REVIEW_TOPICS"
                  :key="k"
                  :value="k"
                  class="shiro-menu-item"
                  >{{ t(`comments.topics.${k}`) }}</DropdownMenuRadioItem
                >
                <DropdownMenuRadioItem
                  v-for="k in REVIEW_REACTIONS"
                  :key="k"
                  :value="k"
                  class="shiro-menu-item"
                  >{{ t(`comments.reactions.${k}`) }}</DropdownMenuRadioItem
                >
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator class="shiro-menu-sep" />
              <DropdownMenuLabel class="shiro-menu-label">{{
                t('comments.reader')
              }}</DropdownMenuLabel>
              <DropdownMenuRadioGroup v-model="comments.reader" data-testid="comments-reader">
                <DropdownMenuRadioItem value="" class="shiro-menu-item">{{
                  t('comments.anyReader')
                }}</DropdownMenuRadioItem>
                <DropdownMenuRadioItem
                  v-for="n in comments.readerNames"
                  :key="n"
                  :value="n"
                  class="shiro-menu-item"
                  >{{ n }}</DropdownMenuRadioItem
                >
              </DropdownMenuRadioGroup>
            </template>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
      <button
        v-if="isCloud && privateShown.length > 1"
        type="button"
        class="shiro-button"
        @click="comments.share(privateShown.map((c) => c.id))"
      >
        {{ t('comments.shareAll', { n: privateShown.length }) }}
      </button>
      <IconButton
        v-if="ai.hasCloud"
        :label="t('comments.refresh')"
        :size="26"
        :disabled="pulling"
        @click="refresh"
      >
        <RefreshCw :size="14" :stroke-width="1.8" />
      </IconButton>
    </div>
    <p v-if="arrived !== null" class="note" role="status">
      {{ t('comments.arrived', { n: arrived }, arrived) }}
    </p>

    <div class="list">
      <CommentDraft v-if="!comments.inMargin(comments.draft?.doc)" />

      <ProposalCard
        v-for="p in proposals"
        :key="p.change.id"
        :proposal="p"
        :docs="docs"
        :can-apply="role.full.value"
      />

      <p v-if="!shown.length && !proposals.length && !comments.draft" class="empty">
        {{ show === 'open' ? t('comments.none') : t('comments.noneResolved') }}
      </p>

      <CommentCard
        v-for="c in shown"
        :key="c.id"
        :comment="c"
        :scene="!docs || docs.length > 1"
        :active="comments.active === c.id"
        :fresh="fresh"
        @reveal="reveal"
      />
    </div>
  </div>
</template>

<style scoped>
.comments {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.whose {
  position: relative;
  display: grid;
  place-items: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink-muted);
}
.whose:hover,
.whose[data-state='open'],
.whose.narrowed {
  background: var(--hover);
  color: var(--ink);
}
.whose .dot {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ink);
}
.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
}
.spacer {
  flex: 1;
}
.note {
  margin: 8px 16px 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.list {
  flex: 1;
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px;
}
.empty {
  margin: 8px 4px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
