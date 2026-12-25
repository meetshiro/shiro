<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiStore } from '../../stores/ai'
import { usePublishStore } from '../../stores/publish'
import AiButton from '../base/AiButton.vue'
import CoverCreate from './CoverCreate.vue'
import PublishCoverTile from './PublishCoverTile.vue'

// Publish › Cover: the cover large, its size, and what Amazon asks for.
const { t } = useI18n()
const pub = usePublishStore()
const ai = useAiStore()
const making = ref(false)
const ratio = computed(() => (pub.cover ? pub.cover.height / pub.cover.width : 0))
const sizeOk = computed(
  () =>
    !!pub.cover &&
    pub.cover.width >= 625 &&
    pub.cover.height >= 1000 &&
    ratio.value >= 1.5 &&
    ratio.value <= 1.7,
)
</script>

<template>
  <section class="pub" :aria-label="t('publish.sections.cover')">
    <div class="layout">
      <PublishCoverTile large />
      <div class="facts">
        <p class="lede">{{ t('publish.cover.lede') }}</p>
        <div v-if="pub.cover" class="row">
          <div class="what">
            <b>{{
              t('publish.cover.size', { width: pub.cover.width, height: pub.cover.height })
            }}</b>
            <small>{{ sizeOk ? t('publish.cover.sizeOk') : t('publish.cover.sizeTodo') }}</small>
          </div>
          <span class="state" :class="sizeOk ? 'ok' : 'todo'">{{
            sizeOk ? t('publish.done') : t('publish.todo')
          }}</span>
        </div>
        <div class="row">
          <div class="what">
            <b>{{ t('publish.cover.ebook') }}</b>
            <small>{{ t('publish.cover.ebookHint') }}</small>
          </div>
        </div>
        <div class="row">
          <div class="what">
            <b>{{ t('publish.cover.print') }}</b>
            <small>{{ t('publish.cover.printHint') }}</small>
          </div>
        </div>
        <div v-if="!ai.toolsOff" class="row">
          <div class="what">
            <b>{{ t('publish.cover.create') }}</b>
            <small>{{ t('publish.cover.createHint') }}</small>
          </div>
          <AiButton small data-testid="make-cover" @click="making = true">
            {{ t('ideas.cover.ask') }}
          </AiButton>
        </div>
      </div>
    </div>
    <CoverCreate v-if="!ai.toolsOff" v-model:open="making" />
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.layout {
  display: flex;
  gap: 40px;
  align-items: flex-start;
}
.facts {
  flex: 1;
  min-width: 0;
}
@media (max-width: 899px) {
  .layout {
    flex-direction: column;
  }
}
</style>
