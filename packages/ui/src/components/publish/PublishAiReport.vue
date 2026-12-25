<script setup lang="ts">
import type { AiUseReport } from '@shiro/ai'
import { PRINT_FONT, typstText } from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { download, typstPdf } from '../../compile'
import { useAiReport } from '../../composables/useAiReport'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'

// Publish › AI use report (AI System section 10): how much AI-generated and AI-assisted text is
// still in the book, the models used, the answer for KDP's disclosure question, and the report as
// Markdown or PDF for a publisher.
const { t, d } = useI18n()
const emit = defineEmits<{ go: [section: string] }>()
const pub = usePublishStore()
const workspace = useWorkspaceStore()
const backend = useBackend()
const report = useAiReport()
const busy = ref(false)

const num = (x: number) => x.toLocaleString(workspace.vault?.project.language ?? 'en')
const percent = (x: number, of: number) => (of ? Math.round((100 * x) / of) : 0)
const total = (o: { kept: number; edited: number }) => o.kept + o.edited

function answer(r: AiUseReport): string {
  const ext = t(`publish.aiReport.extent.${r.kdp.extent}`)
  return r.kdp.editing ? `${ext}, ${t(`publish.aiReport.editing.${r.kdp.editing}`)}` : ext
}

const rows = computed(() => {
  const r = report.value
  if (!r) return []
  return [
    {
      id: 'generated',
      label: t('publish.aiReport.generated'),
      hint: r.generated.edited
        ? t('publish.aiReport.generatedEdited', { n: num(r.generated.edited) })
        : t('publish.aiReport.generatedHint'),
      words: total(r.generated),
    },
    {
      id: 'assisted',
      label: t('publish.aiReport.assisted'),
      hint: t('publish.aiReport.assistedHint'),
      words: total(r.assisted),
    },
  ]
})

function title() {
  return workspace.vault?.project.title ?? ''
}

const fileName = (p: string) => p.slice(p.lastIndexOf('/') + 1)
const imagesAnswer = (r: AiUseReport) =>
  t('publish.aiReport.imagesMade', { n: num(r.images.length) }, r.images.length)

const line = (label: string, value: string) => t('publish.aiReport.line', { label, value })

/** The report as sections of lines, shared by the Markdown and PDF versions. */
function sections(r: AiUseReport) {
  return {
    heading: line(t('publish.aiReport.title'), title()),
    made: t('publish.aiReport.made', { date: d(new Date(r.at), 'day') }),
    summary: [
      t('publish.aiReport.words', { n: num(r.words) }),
      ...rows.value.map((x) =>
        line(
          x.label,
          `${t('publish.aiReport.share', { words: num(x.words), percent: percent(x.words, r.words) })}. ${x.hint}`,
        ),
      ),
    ],
    kdp: line(t('publish.aiReport.kdpText'), answer(r)),
    models: r.models.map((m) => line(m.name, num(m.words))),
    skills: r.skills,
    scenes: r.scenes.map((s) => [s.title, num(s.words), num(s.generated), num(s.assisted)]),
    images: r.images.length ? line(t('publish.aiReport.kdpImages'), imagesAnswer(r)) : '',
    imageList: r.images.map((i) => line(fileName(i.path), i.model)),
  }
}

const head = () => [
  t('publish.aiReport.scene'),
  t('publish.aiReport.sceneWords'),
  t('publish.aiReport.generated'),
  t('publish.aiReport.assisted'),
]

function markdown(r: AiUseReport): string {
  const s = sections(r)
  const list = (xs: string[]) => xs.map((x) => `- ${x}`)
  const cell = (x: string) => x.replace(/\|/g, '\\|')
  const out = [`# ${s.heading}`, '', s.made, '', ...list(s.summary), '']
  out.push(`## ${t('publish.aiReport.kdp')}`, '', s.kdp, '')
  if (s.images) out.push(s.images, '')
  if (s.imageList.length)
    out.push(`## ${t('publish.aiReport.images')}`, '', ...list(s.imageList), '')
  if (s.models.length) out.push(`## ${t('publish.aiReport.models')}`, '', ...list(s.models), '')
  if (s.skills.length) out.push(`## ${t('publish.aiReport.skills')}`, '', ...list(s.skills), '')
  if (s.scenes.length)
    out.push(
      `## ${t('publish.aiReport.scenes')}`,
      '',
      `| ${head().join(' | ')} |`,
      '| --- | ---: | ---: | ---: |',
      ...s.scenes.map((row) => `| ${row.map(cell).join(' | ')} |`),
      '',
    )
  return out.join('\n')
}

function typst(r: AiUseReport): string {
  const s = sections(r)
  const x = typstText
  const list = (xs: string[]) => xs.map((v) => `- ${x(v)}`)
  const out = [
    `#set text(font: "${PRINT_FONT}", size: 11pt)`,
    '#set page(margin: 2.2cm)',
    `#text(size: 18pt, weight: "bold")[${x(s.heading)}]`,
    '',
    x(s.made),
    '',
    ...list(s.summary),
    '',
    `== ${x(t('publish.aiReport.kdp'))}`,
    '',
    x(s.kdp),
  ]
  if (s.images) out.push('', x(s.images))
  if (s.imageList.length)
    out.push('', `== ${x(t('publish.aiReport.images'))}`, '', ...list(s.imageList))
  if (s.models.length) out.push('', `== ${x(t('publish.aiReport.models'))}`, '', ...list(s.models))
  if (s.skills.length) out.push('', `== ${x(t('publish.aiReport.skills'))}`, '', ...list(s.skills))
  if (s.scenes.length) {
    const cells = [...head(), ...s.scenes.flat()].map((v) => `[${x(v)}]`)
    out.push(
      '',
      `== ${x(t('publish.aiReport.scenes'))}`,
      '',
      `#table(columns: (1fr, auto, auto, auto), stroke: 0.4pt, ${cells.join(', ')})`,
    )
  }
  return `${out.join('\n')}\n`
}

async function save(kind: 'md' | 'pdf') {
  const r = report.value
  if (!r || busy.value) return
  busy.value = true
  try {
    const name = `${title() || 'Shiro'} - ${t('publish.aiReport.title')}.${kind}`
    const data = kind === 'md' ? new TextEncoder().encode(markdown(r)) : await typstPdf(typst(r))
    if (backend.saveFile) await backend.saveFile(name, data)
    else download(name, data, kind === 'md' ? 'text/markdown' : 'application/pdf')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <section class="pub" :aria-label="t('publish.sections.aiReport')">
    <p class="lede">{{ t('publish.aiReport.lede') }}</p>
    <template v-if="report">
      <div class="shiro-islands">
        <section class="shiro-island">
          <div class="row">
            <div class="what">
              <b>{{ t('publish.aiReport.words', { n: num(report.words) }) }}</b>
            </div>
          </div>
          <div v-for="x in rows" :key="x.id" class="row" :data-testid="`ai-${x.id}`">
            <div class="what">
              <b>{{ x.label }}</b>
              <small>{{ x.hint }}</small>
            </div>
            <span class="num">
              {{
                t('publish.aiReport.share', {
                  words: num(x.words),
                  percent: percent(x.words, report.words),
                })
              }}
            </span>
          </div>
        </section>

        <section class="shiro-island">
          <h3 class="t-section-title">{{ t('publish.aiReport.kdp') }}</h3>
          <div class="row">
            <div class="what">
              <b>{{ t('publish.aiReport.kdpText') }}</b>
              <small data-testid="ai-answer">{{ answer(report) }}</small>
            </div>
            <span v-if="pub.info.aiUse === report.aiUse" class="state ok">
              {{ t('publish.aiReport.using') }}
            </span>
            <button
              v-else
              type="button"
              class="shiro-button"
              @click="pub.saveInfo({ aiUse: report.aiUse })"
            >
              {{ t('publish.aiReport.useAnswer') }}
            </button>
          </div>

          <div v-if="report.images.length" class="row">
            <div class="what">
              <b>{{ t('publish.aiReport.kdpImages') }}</b>
              <small data-testid="ai-images">{{ imagesAnswer(report) }}</small>
            </div>
          </div>
        </section>

        <section v-if="report.models.length" class="shiro-island">
          <h3 class="t-section-title">{{ t('publish.aiReport.models') }}</h3>
          <div v-for="m in report.models" :key="m.name" class="row">
            <div class="what">
              <b>{{ m.name }}</b>
            </div>
            <span class="num">{{ num(m.words) }}</span>
          </div>
        </section>
        <section v-if="report.images.length" class="shiro-island">
          <h3 class="t-section-title">{{ t('publish.aiReport.images') }}</h3>
          <div v-for="i in report.images" :key="i.path" class="row">
            <div class="what">
              <b>{{ fileName(i.path) }}</b>
              <small>{{ i.prompt }}</small>
            </div>
            <span class="num">{{ i.model }}</span>
          </div>
        </section>
        <section v-if="report.skills.length" class="shiro-island">
          <h3 class="t-section-title">{{ t('publish.aiReport.skills') }}</h3>
          <p class="shiro-island-hint">{{ report.skills.join(', ') }}</p>
        </section>

        <section v-if="report.scenes.length" class="shiro-island">
          <h3 class="t-section-title">{{ t('publish.aiReport.scenes') }}</h3>
          <table class="scenes">
            <thead>
              <tr>
                <th scope="col">{{ t('publish.aiReport.scene') }}</th>
                <th scope="col">{{ t('publish.aiReport.sceneWords') }}</th>
                <th scope="col">{{ t('publish.aiReport.generated') }}</th>
                <th scope="col">{{ t('publish.aiReport.assisted') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="s in report.scenes" :key="s.id">
                <th scope="row">{{ s.title || t('write.untitled') }}</th>
                <td>{{ num(s.words) }}</td>
                <td>{{ num(s.generated) }}</td>
                <td>{{ num(s.assisted) }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="shiro-island">
          <p v-if="!report.scenes.length" class="shiro-island-hint">
            {{ t('publish.aiReport.none') }}
          </p>
          <div class="row">
            <div class="what">
              <b>{{ t('publish.aiReport.authorship') }}</b>
              <small>{{ t('publish.aiReport.authorshipHint') }}</small>
            </div>
            <button type="button" class="shiro-button" @click="emit('go', 'authorship')">
              {{ t('publish.aiReport.openAuthorship') }}
            </button>
          </div>
        </section>
      </div>

      <div class="actions">
        <button type="button" class="shiro-button" :disabled="busy" @click="save('md')">
          {{ t('publish.aiReport.saveMarkdown') }}
        </button>
        <button type="button" class="shiro-button" :disabled="busy" @click="save('pdf')">
          {{ t('publish.aiReport.savePdf') }}
        </button>
      </div>
    </template>
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.scenes {
  width: 100%;
  border-collapse: collapse;
  font: var(--type-ui-body);
}
.scenes th,
.scenes td {
  padding: 6px 8px;
  border-bottom: 1px solid var(--edge);
  text-align: right;
  font-weight: 400;
}
.scenes th:first-child {
  text-align: left;
  color: var(--ink);
}
.scenes thead th {
  color: var(--ink-muted);
}
.scenes td {
  font-variant-numeric: tabular-nums;
}
.num {
  font: var(--type-ui-body);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.actions {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}
</style>
