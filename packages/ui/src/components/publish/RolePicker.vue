<script setup lang="ts">
import ShiroSelect from '../base/ShiroSelect.vue'
import { MEMBER_ROLES, type MemberRole, type RoleChange } from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'

// A role for the book, and chapters that differ (spec section 12). Editors and co-authors are
// seats that need the owner on Shiro Cloud: without `seats`, only viewer and commenter are offered.
// A chapter's role names its stable id, given to the chapter the first time it gets a role, so the
// role stays with the chapter when it is renamed or reordered.
const props = defineProps<{
  modelValue: RoleChange
  /** For the label: whose role this is. */
  name?: string
  seats: boolean
}>()
const emit = defineEmits<{ 'update:modelValue': [v: RoleChange] }>()
const { t } = useI18n()
const workspace = useWorkspaceStore()

const SEATS: MemberRole[] = ['coauthor', 'editor']
const offered = (r: MemberRole, current?: MemberRole) =>
  props.seats || !SEATS.includes(r) || r === current

/** The book's parts and chapters, in binder order: a part's role covers its chapters. */
const chapters = computed(() => {
  void workspace.version
  return (workspace.vault?.bookFolders() ?? []).map((f) => ({
    path: f.node.path,
    title: f.title,
    id: f.node.folderId,
  }))
})
const overrides = computed(() => props.modelValue.chapters ?? {})
const open = ref(Object.keys(overrides.value).length > 0)

function setBook(role: MemberRole) {
  const chapters = { ...overrides.value }
  for (const [c, r] of Object.entries(chapters)) if (r === role) delete chapters[c]
  emit('update:modelValue', { role, chapters })
}
async function setChapter(c: { path: string; id?: string }, role: MemberRole | '') {
  const chapters = { ...overrides.value }
  if (!role || role === props.modelValue.role) {
    if (c.id) delete chapters[c.id]
  } else {
    const v = workspace.vault
    if (!v) return
    const id = c.id ?? (await v.folderId(c.path))
    if (!c.id) workspace.touch()
    chapters[id] = role
  }
  emit('update:modelValue', { role: props.modelValue.role, chapters })
}
</script>

<template>
  <div class="roles">
    <label class="field">
      {{ name ? t('publish.coauthors.roleOf', { name }) : t('publish.coauthors.role') }}
      <ShiroSelect
        :value="modelValue.role"
        data-testid="role"
        @change="setBook($event as MemberRole)"
      >
        <option
          v-for="r in MEMBER_ROLES"
          :key="r"
          :value="r"
          :disabled="!offered(r, modelValue.role)"
        >
          {{ t(`roles.names.${r}`) }} · {{ t(`roles.hints.${r}`) }}
        </option>
      </ShiroSelect>
    </label>
    <button
      v-if="chapters.length"
      type="button"
      class="link"
      :aria-expanded="open"
      data-testid="role-chapters"
      @click="open = !open"
    >
      {{ t('publish.coauthors.chapters') }}
      <span v-if="Object.keys(overrides).length">({{ Object.keys(overrides).length }})</span>
    </button>
    <div v-if="open && chapters.length" class="chapters">
      <small class="hint">{{ t('publish.coauthors.chaptersHint') }}</small>
      <label v-for="c in chapters" :key="c.path" class="chapter">
        <span>{{ c.title }}</span>
        <ShiroSelect
          :value="(c.id && overrides[c.id]) || ''"
          :aria-label="t('publish.coauthors.chapterRole', { chapter: c.title })"
          @change="setChapter(c, $event as MemberRole | '')"
        >
          <option value="">
            {{ t('publish.coauthors.asBook') }} ({{ t(`roles.names.${modelValue.role}`) }})
          </option>
          <option
            v-for="r in MEMBER_ROLES.filter((x) => x !== modelValue.role)"
            :key="r"
            :value="r"
            :disabled="!offered(r, c.id ? overrides[c.id] : undefined)"
          >
            {{ t(`roles.names.${r}`) }}
          </option>
        </ShiroSelect>
      </label>
    </div>
  </div>
</template>

<style scoped>
.roles {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
}
.roles .field {
  margin-bottom: 0;
}
.roles .shiro-select {
  max-width: 100%;
}
.link {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  font: var(--type-ui-body);
  color: var(--ink);
  cursor: pointer;
}
.chapters {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 2px;
}
.hint {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.chapter {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font: var(--type-ui-body);
}
.chapter span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
