<script setup lang="ts">
import { applyWhatsNew, diffText, skipWhatsNew, type TemplateChange } from '@shiro/core'
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { bookLocale, wordsInEvery } from '../../i18n/messages'
import { itemLines } from './additionLines'
import { useProjectRole } from '../../composables/useProjectRole'
import { useWhatsNew } from '../../composables/useWhatsNew'
import { useTemplatesStore } from '../../stores/templates'
import { useWorkspaceStore } from '../../stores/workspace'

// Settings › Book › Setup, What's new (docs/templates/README.md, “What's new”): when the book's
// template is installed in a newer version, what it brings that the book does not have, from the
// same diff as Add from a template and Set up again, and the new version of each subtemplate the
// book copied. Each item has its switch, on, as Set up again applies everything it lists; nothing
// changes until Apply. A subtemplate never edited is replaced, side by side with what changed; one
// the writer edited stays theirs, the new one added beside it. Not now folds it for this visit;
// Skip this version keeps the book's template where it is until a newer version.
const { t, n } = useI18n()
const workspace = useWorkspaceStore()
const templates = useTemplatesStore()
const editable = useProjectRole().full
const { template, news, read } = useWhatsNew()

const lines = computed(() => (news.value ? itemLines(news.value.items, t, (x) => n(x)) : []))
/** The items the writer switched off, by id. */
const off = ref<string[]>([])
watch(
  () => news.value?.to,
  () => (off.value = []),
)
const folded = ref(false)
const busy = ref(false)
const failed = ref(false)
const said = ref('')
/** The update or copy shown side by side, by item id. */
const shown = ref('')

const changes = computed(() => {
  const out = new Map<string, TemplateChange>()
  for (const u of news.value?.updates ?? []) out.set(`update:${u.kind}:${u.id}`, u)
  for (const c of news.value?.copies ?? []) out.set(`copy:${c.kind}:${c.id}`, c)
  return out
})
/** The book's copy and the new version, line by line, each side with what it alone has marked. */
const compared = computed(() => {
  const c = changes.value.get(shown.value)
  if (!c) return []
  return c.files.map((f) => ({
    language: f.language,
    blocks: diffText(f.book ?? '', f.template).blocks,
  }))
})
const chosen = computed(() => (news.value?.items ?? []).filter((i) => !off.value.includes(i.id)))

function toggle(id: string, on: boolean) {
  off.value = on ? off.value.filter((x) => x !== id) : [...off.value, id]
}

async function apply() {
  const v = workspace.vault
  const tpl = template.value
  if (!v || !tpl || busy.value || !chosen.value.length) return
  busy.value = true
  failed.value = false
  try {
    const lang = bookLocale(v.project.language)
    const inEvery = await wordsInEvery(t)
    await applyWhatsNew(v, tpl, {
      ids: chosen.value.map((i) => i.id),
      copyName: (name, language) => inEvery(language, 'templates.whatsNew.copyName', { name }),
      available: templates.forNewProject(lang).items,
      ...(workspace.world ? { world: workspace.world } : {}),
    })
    said.value = t('templates.whatsNew.applied')
    shown.value = ''
    // What stays offered is offered as at first: on.
    off.value = []
    workspace.touch()
    workspace.touchWorld()
    await read()
  } catch {
    failed.value = true
  } finally {
    busy.value = false
  }
}

async function skip() {
  const v = workspace.vault
  const tpl = template.value
  if (!v || !tpl || busy.value) return
  await skipWhatsNew(v, tpl)
  said.value = t('templates.whatsNew.skipped')
  workspace.touch()
  await read()
}
</script>

<template>
  <section v-if="news && !folded" class="whats-new" data-testid="whats-new">
    <h3 class="t-section-title">{{ t('templates.whatsNew.title', { name: news.name }) }}</h3>
    <p class="hint">
      {{
        news.from
          ? t('templates.whatsNew.versions', { from: news.from, to: news.to })
          : t('templates.whatsNew.version', { to: news.to })
      }}
      {{ t('templates.whatsNew.hint') }}
    </p>
    <fieldset v-for="l in lines" :key="l.id" class="line" :data-whats-new="l.id">
      <legend class="lbl">{{ l.label }}</legend>
      <p v-if="l.id === 'updates' || l.id === 'copies'" class="hint">
        {{ t(`templates.whatsNew.${l.id}Hint`) }}
      </p>
      <div v-for="i in l.items" :key="i.id" class="item">
        <label class="check">
          <input
            type="checkbox"
            :checked="!off.includes(i.id)"
            :disabled="!editable"
            :data-item="i.id"
            @change="toggle(i.id, ($event.target as HTMLInputElement).checked)"
          />
          <span>{{ i.name }}</span>
        </label>
        <button
          v-if="changes.has(i.id)"
          type="button"
          class="link"
          :aria-expanded="shown === i.id"
          :data-compare="i.id"
          @click="shown = shown === i.id ? '' : i.id"
        >
          {{ shown === i.id ? t('templates.whatsNew.hide') : t('templates.whatsNew.compare') }}
        </button>
        <div v-if="shown === i.id" class="compare" data-testid="whats-new-compare">
          <div v-for="f in compared" :key="f.language" class="file">
            <span v-if="compared.length > 1" class="lbl">{{ t(`languages.${f.language}`) }}</span>
            <div class="sides">
              <div class="side">
                <span class="head">{{ t('templates.whatsNew.bookCopy') }}</span>
                <pre><template v-for="(b, j) in f.blocks" :key="j"><span v-if="b.kind === 'same'">{{ b.text }}</span><template v-else><template v-for="(p, k) in b.parts" :key="k"><span v-if="p.kind === 'same'">{{ p.text }}</span><del v-else-if="p.hunk.del">{{ p.hunk.del }}</del></template></template></template></pre>
              </div>
              <div class="side">
                <span class="head">{{ t('templates.whatsNew.newCopy') }}</span>
                <pre><template v-for="(b, j) in f.blocks" :key="j"><span v-if="b.kind === 'same'">{{ b.text }}</span><template v-else><template v-for="(p, k) in b.parts" :key="k"><span v-if="p.kind === 'same'">{{ p.text }}</span><ins v-else-if="p.hunk.add">{{ p.hunk.add }}</ins></template></template></template></pre>
              </div>
            </div>
          </div>
        </div>
      </div>
    </fieldset>
    <p class="hint">{{ t('templates.whatsNew.keeps') }}</p>
    <p v-if="failed" class="err" role="alert">{{ t('states.error') }}</p>
    <div class="actions">
      <button
        type="button"
        class="shiro-button primary"
        data-testid="whats-new-apply"
        :disabled="!editable || busy || !chosen.length"
        @click="apply"
      >
        {{ t('templates.whatsNew.apply') }}
      </button>
      <button
        type="button"
        class="shiro-button"
        data-testid="whats-new-later"
        @click="folded = true"
      >
        {{ t('templates.whatsNew.notNow') }}
      </button>
      <button
        type="button"
        class="shiro-button"
        data-testid="whats-new-skip"
        :disabled="!editable || busy"
        @click="skip"
      >
        {{ t('templates.whatsNew.skip') }}
      </button>
    </div>
  </section>
  <p class="sr-only" role="status">{{ said }}</p>
</template>

<style scoped>
.whats-new {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin: 0 0 var(--space-4);
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--line);
  border-radius: var(--radius-md);
}
.whats-new h3 {
  margin: 0;
}
.hint {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.lbl {
  padding: 0;
  font: var(--type-ui-caption);
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: var(--ink-faint);
}
.line {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 0;
  padding: 0;
  border: 0;
}
.item {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-1) var(--space-3);
}
.check {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  font: var(--type-ui-body);
}
.link {
  border: 0;
  padding: 0;
  background: none;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
  text-decoration: underline;
  cursor: pointer;
}
.compare {
  flex: 1 1 100%;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.sides {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: var(--space-3);
}
@media (max-width: 699px) {
  .sides {
    grid-template-columns: minmax(0, 1fr);
  }
}
.side {
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.head {
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
pre {
  margin: var(--space-1) 0 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  font: var(--type-ui-body);
}
/* Marked as Compare marks them (VersionPreview). */
del {
  color: var(--ink-muted);
  background: var(--vermilion-soft);
  text-decoration: line-through;
  text-decoration-color: var(--vermilion);
}
ins {
  text-decoration: none;
  background: color-mix(in srgb, var(--label-moss) 22%, transparent);
  border-bottom: 1.5px solid color-mix(in srgb, var(--label-moss) 70%, transparent);
}
.err {
  margin: 0;
  color: var(--danger);
  font: var(--type-ui-meta);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
