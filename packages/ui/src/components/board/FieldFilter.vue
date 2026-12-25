<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import {
  isEmptyMatch,
  RATING_MAX,
  SHIFT_TURNS,
  type FieldMatch,
  type SceneFieldDef,
} from '@shiro/core'
import { PopoverAnchor, PopoverContent, PopoverPortal, PopoverRoot } from 'reka-ui'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBoardStore } from '../../stores/board'

// The Board's Fields filter (docs/fields): one control per custom field, applied as it changes.
// Choices for a list, yes or no for a checkbox, a range for a number, rating or date, how a value
// shift turns (and its value's words), words for text. Saving the filters as a collection keeps
// these too. It opens from the Board's Filter menu, lined up under the control in its slot, and
// gives focus back to that control as it closes.
defineProps<{ fields: SceneFieldDef[]; canEdit: boolean }>()
const emit = defineEmits<{ edit: [] }>()
const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const store = useBoardStore()
const active = computed(
  () => Object.values(store.filter.fields ?? {}).filter((m) => !isEmptyMatch(m)).length,
)
const anchor = ref<HTMLElement>()
function giveBackFocus(e: Event) {
  e.preventDefault()
  anchor.value?.querySelector<HTMLElement>('button')?.focus()
}
const match = (key: string): FieldMatch => store.filter.fields?.[key] ?? {}
const set = (key: string, p: Partial<FieldMatch>) => store.setField(key, { ...match(key), ...p })
function toggle(key: string, value: string) {
  const any = match(key).any ?? []
  set(key, { any: any.includes(value) ? any.filter((x) => x !== value) : [...any, value] })
}
const numOf = (s: string) => {
  return s === '' || !Number.isFinite(Number(s)) ? undefined : Number(s)
}
const num = (e: Event) => numOf((e.target as HTMLInputElement).value)
const str = (e: Event) => (e.target as HTMLInputElement).value || undefined
const ratings = Array.from({ length: RATING_MAX }, (_, i) => i + 1)
function clear() {
  store.filter = { ...store.filter, fields: undefined }
}
function edit() {
  open.value = false
  emit('edit')
}
</script>

<template>
  <PopoverRoot v-model:open="open">
    <PopoverAnchor as-child>
      <span ref="anchor" class="anchor"><slot /></span>
    </PopoverAnchor>
    <PopoverPortal>
      <PopoverContent
        class="field-filter"
        align="end"
        :side-offset="6"
        :aria-label="t('fields.filterLabel')"
        data-testid="field-filter"
        @close-auto-focus="giveBackFocus"
      >
        <p v-if="!fields.length" class="empty">{{ t('fields.none') }}</p>
        <div v-for="f in fields" :key="f.key" class="one" :data-field-filter="f.key">
          <span :id="`ff-${f.key}`" class="name">{{ f.name }}</span>
          <div
            v-if="f.type === 'list' || f.type === 'tags'"
            class="opts"
            role="group"
            :aria-labelledby="`ff-${f.key}`"
          >
            <label v-for="o in f.options ?? []" :key="o" class="opt">
              <input
                type="checkbox"
                :checked="match(f.key).any?.includes(o) ?? false"
                @change="toggle(f.key, o)"
              />
              {{ o }}
            </label>
            <span v-if="!f.options?.length" class="faint">{{ t('fields.noChoices') }}</span>
          </div>
          <ShiroSelect
            v-else-if="f.type === 'checkbox'"
            class="small"
            :aria-labelledby="`ff-${f.key}`"
            :value="match(f.key).any?.[0] ?? ''"
            @change="
              set(f.key, {
                any: $event ? [$event] : undefined,
              })
            "
          >
            <option value="">{{ t('board.any') }}</option>
            <option value="yes">{{ t('fields.checked') }}</option>
            <option value="no">{{ t('fields.unchecked') }}</option>
          </ShiroSelect>
          <div v-else-if="f.type === 'rating'" class="range">
            <ShiroSelect
              class="small"
              :aria-label="t('fields.atLeast', { name: f.name })"
              :value="match(f.key).min ?? ''"
              @change="set(f.key, { min: numOf($event) })"
            >
              <option value="">{{ t('fields.from') }}</option>
              <option v-for="r in ratings" :key="r" :value="r">{{ r }}</option>
            </ShiroSelect>
            <ShiroSelect
              class="small"
              :aria-label="t('fields.atMost', { name: f.name })"
              :value="match(f.key).max ?? ''"
              @change="set(f.key, { max: numOf($event) })"
            >
              <option value="">{{ t('fields.to') }}</option>
              <option v-for="r in ratings" :key="r" :value="r">{{ r }}</option>
            </ShiroSelect>
          </div>
          <template v-else-if="f.type === 'shift'">
            <div class="opts" role="group" :aria-labelledby="`ff-${f.key}`">
              <label v-for="o in SHIFT_TURNS" :key="o" class="opt" :data-turn="o">
                <input
                  type="checkbox"
                  :checked="match(f.key).any?.includes(o) ?? false"
                  @change="toggle(f.key, o)"
                />
                {{ t(`board.shift.${o}`) }}
              </label>
            </div>
            <input
              class="shiro-input small"
              :aria-label="t('board.shift.stakeFilter', { name: f.name })"
              :placeholder="t('board.shift.stake')"
              :value="match(f.key).text ?? ''"
              @input="set(f.key, { text: str($event) })"
            />
          </template>
          <div v-else-if="f.type === 'number' || f.type === 'date'" class="range">
            <input
              class="shiro-input small"
              :type="f.type"
              :aria-label="t('fields.atLeast', { name: f.name })"
              :placeholder="t('fields.from')"
              :value="match(f.key).min ?? ''"
              @change="set(f.key, { min: f.type === 'date' ? str($event) : num($event) })"
            />
            <input
              class="shiro-input small"
              :type="f.type"
              :aria-label="t('fields.atMost', { name: f.name })"
              :placeholder="t('fields.to')"
              :value="match(f.key).max ?? ''"
              @change="set(f.key, { max: f.type === 'date' ? str($event) : num($event) })"
            />
          </div>
          <input
            v-else
            class="shiro-input small"
            :aria-labelledby="`ff-${f.key}`"
            :placeholder="t('fields.contains')"
            :value="match(f.key).text ?? ''"
            @input="set(f.key, { text: str($event) })"
          />
        </div>
        <div class="foot">
          <button v-if="active" type="button" class="link" @click="clear">
            {{ t('board.clear') }}
          </button>
          <button v-if="canEdit" type="button" class="link" data-edit="fields" @click="edit">
            {{ t('fields.edit') }}
          </button>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>

<style scoped>
.anchor {
  display: inline-flex;
}
</style>

<style>
.field-filter {
  z-index: 30;
  width: 300px;
  max-height: min(480px, calc(100 * var(--vh) - 120px));
  overflow-y: auto;
  padding: var(--space-3);
  border-radius: var(--radius-lg);
  background: var(--sheet);
  color: var(--ink);
  box-shadow: var(--shadow-float);
  font: var(--type-ui-body);
}
.field-filter .one {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: var(--space-3);
}
.field-filter .name {
  font: var(--type-ui-label);
}
.field-filter .opts {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
}
.field-filter .opt {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.field-filter .range {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-2);
}
.field-filter .small {
  height: 28px;
  font: var(--type-ui-meta);
}
.field-filter .empty,
.field-filter .faint {
  margin: 0 0 var(--space-2);
  color: var(--ink-faint);
}
.field-filter .foot {
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
}
.field-filter .link {
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink-muted);
  font: var(--type-ui-body);
  cursor: pointer;
}
.field-filter .link:hover {
  color: var(--ink);
  text-decoration: underline;
}
</style>
