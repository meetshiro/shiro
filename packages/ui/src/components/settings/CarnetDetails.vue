<script setup lang="ts">
import { spellingOf, spellingsFor, type Spelling } from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useProjectRole } from '../../composables/useProjectRole'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'
import InlineValue from '../base/InlineValue.vue'
import ShiroSelect from '../base/ShiroSelect.vue'
import SpellingFlag from '../base/SpellingFlag.vue'

// A Carnet's details (docs/specs/2026-12-06-carnet.md): its title, the language its pages are
// checked in, and that language's spelling. None of a book's (genre, author, ISBN, cover): a
// Carnet is never published.
const { t } = useI18n()
const workspace = useWorkspaceStore()
const pub = usePublishStore()
const role = useProjectRole()
const project = computed(() => {
  void workspace.version
  return workspace.vault?.project ?? null
})
const spellings = computed(() => (project.value ? spellingsFor(project.value.language) : []))
const spelling = computed(() => (project.value ? spellingOf(project.value) : undefined))
</script>

<template>
  <div class="carnet-details" data-testid="carnet-details">
    <p class="intro">{{ t('carnet.settings.detailsHint') }}</p>
    <div class="row">
      <div>
        <b>{{ t('publish.details.title') }}</b>
      </div>
      <InlineValue
        :value="project?.title ?? ''"
        :label="t('publish.details.title')"
        :readonly="!role.full.value"
        data-testid="carnet-title"
        @save="(v: string) => v && pub.saveProject({ title: v })"
      />
    </div>
    <div class="row">
      <div>
        <b>{{ t('publish.details.language') }}</b>
        <small>{{ t('carnet.settings.languageHint') }}</small>
      </div>
      <ShiroSelect
        :value="project?.language"
        :disabled="!role.full.value"
        :aria-label="t('publish.details.language')"
        data-testid="carnet-language"
        @change="pub.saveProject({ language: $event as 'en' | 'fr' | 'de' | 'es' | 'hi' | 'ja' })"
      >
        <option value="en">{{ t('languages.en') }}</option>
        <option value="fr">{{ t('languages.fr') }}</option>
        <option value="de">{{ t('languages.de') }}</option>
        <option value="es">{{ t('languages.es') }}</option>
        <option value="hi">{{ t('languages.hi') }}</option>
        <option value="ja">{{ t('languages.ja') }}</option>
      </ShiroSelect>
    </div>
    <div v-if="spellings.length > 1" class="row">
      <div>
        <b>{{ t('publish.details.spelling') }}</b>
      </div>
      <ShiroSelect
        :value="spelling"
        :disabled="!role.full.value"
        :aria-label="t('publish.details.spelling')"
        @change="pub.saveProject({ spelling: $event as Spelling })"
      >
        <template #lead="{ value }"><SpellingFlag :spelling="String(value)" /></template>
        <option v-for="s in spellings" :key="s" :value="s">{{ t(`spellings.${s}`) }}</option>
      </ShiroSelect>
    </div>
  </div>
</template>

<style scoped>
.intro {
  margin: 0 0 12px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.row {
  align-items: center;
}
</style>
