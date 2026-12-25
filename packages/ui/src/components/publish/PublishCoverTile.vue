<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ImageSlot from '../base/ImageSlot.vue'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'

// The cover is its own drop target, drawn as every image with a placeholder is (ImageSlot). Empty,
// the whole tile is the button: click to choose, or drop an image on it. With a cover, Replace (and
// Remove) float on the cover on hover. Remove only takes the cover off the book: the file stays in
// the project and a line under the tile offers Undo. While a file is dragged the tile shows itself
// as a drop spot, grey with "JPEG or PNG only" when the file is something else.
const props = withDefaults(defineProps<{ large?: boolean }>(), { large: false })
const { t } = useI18n()
const pub = usePublishStore()
const workspace = useWorkspaceStore()
</script>

<template>
  <div class="cover-tile" :class="{ large: props.large }">
    <ImageSlot
      class="cover"
      :src="pub.cover?.url"
      :alt="t('publish.cover.alt', { title: workspace.vault?.project.title ?? '' })"
      :label="t('publish.cover.none')"
      :hint="t('publish.cover.hint')"
      :replace-label="t('publish.cover.replace')"
      :remove-label="t('publish.cover.remove')"
      :drop-label="t('publish.cover.drop')"
      :drop-replace-label="t('publish.cover.dropReplace')"
      :refuse-label="t('dropSpot.coverOnly')"
      :busy="pub.coverBusy"
      :mark-size="props.large ? 28 : 24"
      testid="cover"
      @file="pub.setCover"
      @remove="pub.removeCover()"
    />
    <p v-if="pub.coverError" class="err" role="alert" data-testid="cover-error">
      {{ t(`publish.cover.errors.${pub.coverError}`) }}
    </p>
    <p v-else-if="pub.coverRemoved" class="removed" role="status" data-testid="cover-removed">
      {{ t('publish.cover.removed') }}
      <button type="button" class="link" data-testid="cover-undo" @click="pub.undoRemoveCover()">
        {{ t('publish.cover.undo') }}
      </button>
    </p>
  </div>
</template>

<style scoped>
.cover-tile {
  display: flex;
  flex-direction: column;
  gap: 10px;
  flex: none;
}
.cover {
  width: 150px;
  height: 220px;
}
.large .cover {
  width: 240px;
  height: 384px;
}
.removed {
  max-width: 150px;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.large .removed {
  max-width: 240px;
}
.link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
  cursor: pointer;
}
.link:hover {
  color: var(--ink);
}
.err {
  max-width: 240px;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--danger);
}
</style>
