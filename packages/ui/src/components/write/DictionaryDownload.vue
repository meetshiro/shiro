<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { percentOf, type Dictionary } from '../../dictionaries/store'
import { useDictionariesStore } from '../../stores/dictionaries'

/**
 * A dictionary the writer is offered in one click, where it is missing (the thesaurus): what it
 * is for, then its download's progress or failure.
 */
const props = defineProps<{
  dictionary: Dictionary
  /** Why it is needed, with its name and size. */
  needed: string
}>()
const { t, n } = useI18n()
const dictionaries = useDictionariesStore()
const progress = computed(() => dictionaries.progress[props.dictionary.id])
</script>

<template>
  <template v-if="progress === 'error'">{{ t('write.dictionary.failed') }}</template>
  <template v-else-if="progress">{{
    t('write.dictionary.loading', { percent: n(percentOf(progress)) })
  }}</template>
  <template v-else>{{ needed }}</template>
  <template v-if="!progress || progress === 'error'">
    <button type="button" @click="dictionaries.download(dictionary)">
      {{ t('write.dictionary.download') }}
    </button>
  </template>
</template>
