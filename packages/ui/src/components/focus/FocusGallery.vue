<script setup lang="ts">
import type { SkillListing } from '@shiro/core'
import { ChevronLeft } from 'lucide-vue-next'
import { computed, onMounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { say } from '../../focus/collection'
import { prepareShare, share } from '../../focus/gallery'
import { whilePicking } from '../../focus/session'

// Sharing a retreat, in the ensō's panel (docs/focus/README.md): a signed-in writer shares their
// own from a folder. Finding and installing retreats is in Extras (docs/extras.md).
const emit = defineEmits<{ back: [] }>()
const { t, locale } = useI18n()
const cloud = useBackend().cloud

onMounted(() => void loadShared())

// ------------------------------------------------------------ sharing
const signedIn = computed(() => !!cloud?.state.account && !!cloud.reachable)
const folder = ref<HTMLInputElement | null>(null)
const sharing = ref<{ state: 'idle' | 'busy' | 'done' | 'failed'; note: string; errors: string[] }>(
  { state: 'idle', note: '', errors: [] },
)
const shared = shallowRef<SkillListing[]>([])
async function loadShared() {
  if (!cloud || !signedIn.value) return
  try {
    shared.value = (await cloud.api.mySubmissions()).filter((l) => l.type === 'collection')
  } catch {
    shared.value = []
  }
}
function pickFolder() {
  if (!folder.value) return
  folder.value.value = ''
  whilePicking(folder.value)
  folder.value.click()
}
async function onFolder(e: Event) {
  const picked = [...((e.target as HTMLInputElement).files ?? [])]
  if (!cloud || !picked.length) return
  sharing.value = { state: 'busy', note: t('focus.gallery.share.checking'), errors: [] }
  const p = await prepareShare(picked)
  if (p.errors.length) {
    sharing.value = { state: 'failed', note: t('focus.gallery.share.problems'), errors: p.errors }
    return
  }
  const name = say(p.parsed!.name, locale.value)
  try {
    const r = await share(
      {
        putFile: (sha, data) => cloud.api.putCollectionFile(sha, data),
        share: (c, f) => cloud.api.shareCollection(c, f),
      },
      p,
      (done, of) => {
        sharing.value = {
          state: 'busy',
          note: t('focus.gallery.share.uploading', { done, of }),
          errors: [],
        }
      },
    )
    sharing.value = {
      state: 'done',
      note:
        r.listing.status === 'pending'
          ? t('focus.gallery.share.waiting', { name })
          : t('focus.gallery.share.live', { name }),
      errors: [],
    }
    void loadShared()
  } catch (err) {
    sharing.value = {
      state: 'failed',
      note: t('focus.gallery.share.failed'),
      errors: [err instanceof Error ? err.message : String(err)],
    }
  }
}
const sharedStatus = (l: SkillListing) =>
  l.status === 'pending' || l.pendingVersion
    ? t('focus.gallery.share.status.pending')
    : l.status === 'rejected' || l.status === 'removed'
      ? t('focus.gallery.share.status.refused', { note: l.note ?? '' })
      : t('focus.gallery.share.status.live', { n: l.installs })

const fr = computed(() => locale.value.startsWith('fr'))
const title = (l: SkillListing) => (fr.value && l.titleFr) || l.title
</script>

<template>
  <div class="focus-gallery" data-testid="focus-gallery">
    <div class="gallery-head">
      <button
        type="button"
        class="toggle"
        :aria-label="t('focus.gallery.back')"
        :title="t('focus.gallery.back')"
        data-testid="focus-gallery-back"
        @click="emit('back')"
      >
        <ChevronLeft :size="15" :stroke-width="1.8" />
      </button>
      <p class="kicker">{{ t('focus.gallery.share.title') }}</p>
    </div>

    <section v-if="cloud" class="share" data-testid="focus-share">
      <p class="about">{{ t('focus.gallery.share.intro') }}</p>
      <div class="actions">
        <button
          type="button"
          class="shiro-button small"
          :disabled="!signedIn || sharing.state === 'busy'"
          data-testid="focus-share-pick"
          @click="pickFolder"
        >
          {{ t('focus.gallery.share.pick') }}
        </button>
        <small v-if="!signedIn" class="busy">{{ t('focus.gallery.share.signIn') }}</small>
      </div>
      <input
        ref="folder"
        type="file"
        webkitdirectory
        multiple
        hidden
        data-testid="focus-share-folder"
        @change="onFolder"
      />
      <div
        v-if="sharing.state !== 'idle'"
        :class="['share-note', sharing.state]"
        :role="sharing.state === 'failed' ? 'alert' : 'status'"
        data-testid="focus-share-note"
      >
        <p>{{ sharing.note }}</p>
        <ul v-if="sharing.errors.length">
          <li v-for="e in sharing.errors" :key="e">{{ e }}</li>
        </ul>
      </div>
      <ul v-if="shared.length" class="shared" data-testid="focus-shared">
        <li v-for="l in shared" :key="l.id">
          <b>{{ title(l) }}</b>
          <small>{{ sharedStatus(l) }}</small>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.card .reasons {
  grid-column: 1 / -1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
}
.shiro-link.quiet {
  color: var(--ink-muted);
  font: var(--type-ui-meta);
}
.share {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--line);
}
.share .kicker,
.share .about {
  margin: 0;
}
.share-note {
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  color: var(--ink);
}
.share-note.failed {
  color: var(--danger);
}
.share-note p {
  margin: 0;
}
.share-note ul {
  margin: 4px 0 0;
  padding-left: 18px;
  overflow-wrap: anywhere;
}
.shared {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.shared li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  font: var(--type-ui-meta);
}
.shared small {
  color: var(--ink-muted);
  text-align: right;
}
.focus-gallery {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.gallery-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-left: -4px;
}
.note {
  margin: 0;
  padding: var(--space-3);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.note p {
  margin: 0 0 4px;
}
.cards {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.card {
  display: grid;
  grid-template-columns: 112px 1fr;
  grid-template-rows: auto auto;
  gap: var(--space-2) var(--space-3);
  padding: var(--space-2);
  border-radius: var(--radius-md);
  background: color-mix(in srgb, var(--sheet) 70%, transparent);
  box-shadow: 0 0 0 1px var(--line);
}
.cover {
  position: relative;
  grid-row: span 2;
  aspect-ratio: 4 / 3;
  border-radius: 6px;
  overflow: hidden;
  background: var(--sheet-sunken);
}
.cover.blank {
  background: linear-gradient(160deg, var(--sheet-sunken), var(--line));
}
.cover img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.badge {
  position: absolute;
  left: 4px;
  bottom: 4px;
  padding: 0 6px;
  border-radius: var(--radius-pill);
  background: color-mix(in srgb, var(--sheet) 85%, transparent);
  font: var(--type-ui-meta);
  font-size: 11px;
  color: var(--ink);
}
.text {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.text b {
  font: var(--type-ui-body-strong);
}
.text p {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink);
}
.text small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.actions {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.busy {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
</style>
