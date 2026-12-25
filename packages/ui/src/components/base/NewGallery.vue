<script setup lang="ts">
import { Search, X } from 'lucide-vue-next'
import {
  DialogClose,
  DialogContent,
  DialogOverlay,
  DialogPortal,
  DialogRoot,
  DialogTitle,
} from 'reka-ui'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { thingMatches, type NewGroup, type NewThing } from './newThings'

// Every type a New can make (World's, Write's), in one place: the long tail the menu leaves out. A
// search over all of them (by their other names too, as the menu's), the groups down the side, a
// card for each type.
const open = defineModel<boolean>('open', { required: true })
const props = defineProps<{ groups: NewGroup[] }>()
const { t } = useI18n()
const query = ref('')
const group = ref<string>('all')
watch(open, (o) => {
  if (!o) return
  query.value = ''
  group.value = 'all'
})
const matching = (thing: NewThing) => thingMatches(thing, query.value)
const shown = computed(() =>
  props.groups
    .filter((g) => group.value === 'all' || g.id === group.value)
    .flatMap((g) => g.items.filter(matching)),
)
const count = (g: NewGroup) => g.items.filter(matching).length
function make(thing: NewThing) {
  open.value = false
  thing.run()
}
</script>

<template>
  <DialogRoot v-model:open="open">
    <DialogPortal>
      <DialogOverlay class="shiro-overlay" />
      <DialogContent class="shiro-dialog new-gallery" data-testid="new-gallery">
        <div class="gallery-head">
          <DialogTitle class="shiro-dialog-title gallery-title">{{ t('newMenu.all') }}</DialogTitle>
          <label class="gallery-search">
            <Search :size="14" :stroke-width="1.8" aria-hidden="true" />
            <input
              v-model="query"
              type="search"
              autocomplete="off"
              :placeholder="t('newMenu.search')"
              :aria-label="t('newMenu.search')"
              data-testid="new-gallery-search"
            />
          </label>
          <DialogClose class="shiro-button quiet small" :aria-label="t('scene.cancel')">
            <X :size="16" :stroke-width="1.8" aria-hidden="true" />
          </DialogClose>
        </div>
        <div class="gallery-body">
          <nav class="gallery-groups" :aria-label="t('newMenu.all')">
            <button
              type="button"
              :class="{ on: group === 'all' }"
              :aria-pressed="group === 'all'"
              @click="group = 'all'"
            >
              {{ t('newMenu.everything') }}
            </button>
            <button
              v-for="g in groups"
              :key="g.id"
              type="button"
              :class="{ on: group === g.id }"
              :aria-pressed="group === g.id"
              :disabled="!count(g)"
              @click="group = g.id"
            >
              {{ g.label }}
            </button>
          </nav>
          <div class="gallery-cards">
            <button
              v-for="thing in shown"
              :key="thing.id"
              type="button"
              class="gallery-card"
              :data-testid="`gallery-${thing.testid}`"
              @click="make(thing)"
            >
              <span class="card-icon"
                ><component :is="thing.icon" :size="18" :stroke-width="1.8" aria-hidden="true"
              /></span>
              <span class="card-label">{{ thing.label }}</span>
            </button>
            <p v-if="!shown.length" class="shiro-dialog-empty">
              {{ t('newMenu.none', { q: query.trim() }) }}
            </p>
          </div>
        </div>
      </DialogContent>
    </DialogPortal>
  </DialogRoot>
</template>

<style scoped>
.new-gallery {
  width: min(680px, calc(100 * var(--vw) - 32px));
  padding: 0;
}
.gallery-head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--edge);
}
.gallery-title {
  margin: 0;
}
.gallery-search {
  display: flex;
  flex: 1;
  align-items: center;
  gap: 8px;
  min-width: 0;
  color: var(--ink-muted);
}
.gallery-search input {
  flex: 1;
  min-width: 0;
  height: 32px;
}
.gallery-body {
  display: grid;
  grid-template-columns: 160px minmax(0, 1fr);
  min-height: 320px;
}
.gallery-groups {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: var(--space-2);
  border-right: 1px solid var(--edge);
}
.gallery-groups button {
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
.gallery-groups button:hover:not(:disabled),
.gallery-groups button.on {
  background: var(--hover);
}
.gallery-groups button.on {
  font: var(--type-ui-body-strong);
}
.gallery-groups button:disabled {
  color: var(--ink-faint);
}
.gallery-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
  align-content: start;
  gap: var(--space-2);
  max-height: 420px;
  overflow-y: auto;
  padding: var(--space-3);
}
.gallery-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 10px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-md);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  text-align: left;
}
.gallery-card:hover {
  background: var(--hover);
}
.card-icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  color: var(--ink-muted);
}
@media (max-width: 560px) {
  .gallery-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .gallery-groups {
    flex-direction: row;
    flex-wrap: wrap;
    border-right: 0;
    border-bottom: 1px solid var(--edge);
  }
}
</style>
