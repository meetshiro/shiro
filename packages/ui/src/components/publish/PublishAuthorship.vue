<script setup lang="ts">
import {
  AUTHOR_KINDS,
  clearAuthorship,
  keyFingerprint,
  PRINT_FONT,
  typstText,
  verifyReport,
  type AuthorKind,
  type SignedReport,
} from '@shiro/core'
import { Fingerprint, Play, ShieldAlert, ShieldCheck, Upload } from 'lucide-vue-next'
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  bookAuthorship,
  deviceKeys,
  KIND_COLOR,
  percentOf,
  processReport,
  signedReport,
  type BookAuthorship,
} from '../../authorship'
import { useBackend } from '../../backend/types'
import { download, typstPdf } from '../../compile'
import { useAiReport } from '../../composables/useAiReport'
import { usePresenceStore } from '../../stores/presence'
import { usePublishStore } from '../../stores/publish'
import { useUiStore } from '../../stores/ui'
import { useWorkspaceStore } from '../../stores/workspace'
import AuthorshipReplay from '../write/AuthorshipReplay.vue'
import ConfirmDialog from '../base/ConfirmDialog.vue'
const book = ref<BookAuthorship | null>(null)

// Publish › Authorship record: how the words in this book arrived (typed, pasted, or accepted
// from Shiro), the writing process behind them, each scene with its replay, and a process report
// signed on this device for readers, Amazon KDP or a human-authorship programme. It extends the
// AI use report with the writer's own share and the log behind both.
const emit = defineEmits<{ go: [section: string] }>()
const { t, d } = useI18n()
const workspace = useWorkspaceStore()
const pub = usePublishStore()
const ui = useUiStore()
const backend = useBackend()
const ai = useAiReport()
const presence = usePresenceStore()
/** Cloud books: the words each member wrote, the most first, under the name the project knows. */
const people = computed(() => {
  const list = Object.entries(book.value?.people ?? {}).filter(([, n]) => n > 0)
  return list
    .map(([id, words]) => ({ id, words, who: presence.person(id) }))
    .filter((p) => p.who)
    .sort((a, b) => b.words - a.words)
})
watch(
  () => Object.keys(book.value?.people ?? {}).length,
  (n) => n && presence.loadPeople(),
)

const fingerprint = ref('')
const busy = ref(false)
let run = 0
async function load() {
  const v = workspace.vault
  const mine = ++run
  const b = v ? await bookAuthorship(v).catch(() => null) : null
  if (mine === run) book.value = b
}
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  () => [workspace.vault, workspace.version],
  () => {
    clearTimeout(timer)
    timer = setTimeout(load, book.value ? 600 : 0)
  },
  { immediate: true },
)
onMounted(async () => {
  const keys = await deviceKeys()
  fingerprint.value = await keyFingerprint(await crypto.subtle.exportKey('jwk', keys.publicKey))
})

const lang = computed(() => workspace.vault?.project.language ?? 'en')
const num = (x: number) => x.toLocaleString(lang.value)
const kinds = computed(() => AUTHOR_KINDS.filter((k) => (book.value?.tally[k] ?? 0) > 0))
const pc = (k: AuthorKind) => percentOf(book.value?.tally[k] ?? 0, book.value?.words ?? 0)
/** Shiro's whole share: written, rewritten, and written then edited. */
const shiroShare = computed(() => pc('generated') + pc('assisted') + pc('edited'))
const recorded = computed(() => book.value?.scenes.filter((s) => s.status !== 'none').length ?? 0)

function duration(m: number): string {
  if (m < 1) return t('authorship.underMinute')
  return m >= 60
    ? t('authorship.hours', { h: Math.floor(m / 60), m: m % 60 })
    : t('authorship.minutes', { m }, m)
}

const tiles = computed(() => {
  const b = book.value
  if (!b) return []
  return [
    { label: t('authorship.publish.sessions'), value: num(b.sessions) },
    { label: t('authorship.publish.time'), value: duration(b.activeMinutes) },
    { label: t('authorship.publish.first'), value: b.first ? d(new Date(b.first), 'day') : '–' },
    { label: t('authorship.publish.last'), value: b.last ? d(new Date(b.last), 'day') : '–' },
  ]
})

// ---------------------------------------------------------------- replay

const replaying = ref<string | null>(null)
const replayTitle = computed(
  () => book.value?.scenes.find((s) => s.id === replaying.value)?.title ?? '',
)

// ---------------------------------------------------------------- the report

function meta() {
  const v = workspace.vault
  return {
    title: v?.project.title ?? '',
    author: pub.author.name,
    language: v?.project.language ?? 'en',
  }
}

async function build(): Promise<SignedReport | null> {
  const v = workspace.vault
  if (!v) return null
  const b = await bookAuthorship(v)
  book.value = b
  return signedReport(
    processReport(meta(), b, ai.value, new Date(), (id) => presence.person(id)?.name ?? null),
  )
}

async function save(name: string, data: Uint8Array, mime: string) {
  if (backend.saveFile) await backend.saveFile(name, data)
  else download(name, data, mime)
}

const fileBase = () => `${meta().title || 'Shiro'} - ${t('authorship.publish.reportTitle')}`

async function saveJson() {
  if (busy.value) return
  busy.value = true
  try {
    const r = await build()
    if (r)
      await save(
        `${fileBase()}.json`,
        new TextEncoder().encode(`${JSON.stringify(r, null, 2)}\n`),
        'application/json',
      )
  } finally {
    busy.value = false
  }
}

function typst(r: SignedReport): string {
  const x = typstText
  const line = (label: string, value: string) =>
    `- ${x(t('authorship.publish.line', { label, value }))}`
  const kindRows = AUTHOR_KINDS.filter((k) => r.tally[k]).flatMap((k) => [
    `[${x(t(`authorship.kinds.${k}`))}]`,
    `[${x(num(r.tally[k]))}]`,
    `[${x(t('authorship.percent', { n: percentOf(r.tally[k], r.words) }))}]`,
  ])
  const sceneRows = r.scenes.flatMap((s) => [
    `[${x(s.title || t('write.untitled'))}]`,
    `[${x(num(s.words))}]`,
    `[${x(t('authorship.percent', { n: percentOf(s.tally.typed, s.words) }))}]`,
    `[${x(t('authorship.percent', { n: percentOf(s.tally.generated + s.tally.assisted + s.tally.edited, s.words) }))}]`,
    `[${x(s.textSha256.slice(0, 12))}]`,
  ])
  const out = [
    `#set text(font: "${PRINT_FONT}", size: 10.5pt)`,
    '#set page(margin: 2.2cm)',
    `#text(size: 18pt, weight: "bold")[${x(t('authorship.publish.line', { label: t('authorship.publish.reportTitle'), value: r.book.title }))}]`,
    '',
    x(t('authorship.publish.made', { date: d(new Date(r.made), 'long') })),
    '',
    x(t('authorship.publish.statement')),
    '',
    `== ${x(t('authorship.publish.howArrived'))}`,
    '',
    `#table(columns: (1fr, auto, auto), stroke: 0.4pt, ${[
      `[*${x(t('authorship.publish.origin'))}*]`,
      `[*${x(t('authorship.publish.words'))}*]`,
      `[*${x(t('authorship.publish.share'))}*]`,
      ...kindRows,
    ].join(', ')})`,
    ...(r.people?.length
      ? [
          '',
          `== ${x(t('whoWrote.people'))}`,
          '',
          `#table(columns: (1fr, auto, auto), stroke: 0.4pt, ${r.people
            .flatMap((p) => [
              `[${x(p.name || p.id)}]`,
              `[${x(num(p.words))}]`,
              `[${x(t('authorship.percent', { n: percentOf(p.words, r.words) }))}]`,
            ])
            .join(', ')})`,
        ]
      : []),
    '',
    `== ${x(t('authorship.publish.process'))}`,
    '',
    line(t('authorship.publish.sessions'), num(r.process.sessions)),
    line(t('authorship.publish.time'), duration(r.process.activeMinutes)),
    line(
      t('authorship.publish.first'),
      r.process.first ? d(new Date(r.process.first), 'day') : '–',
    ),
    line(t('authorship.publish.last'), r.process.last ? d(new Date(r.process.last), 'day') : '–'),
    line(t('authorship.publish.changes'), num(r.process.changes)),
    line(t('authorship.publish.kdp'), t(`authorship.publish.aiUse.${r.ai.aiUse}`)),
    ...(r.ai.models.length ? [line(t('authorship.publish.models'), r.ai.models.join(', '))] : []),
  ]
  if (r.scenes.length)
    out.push(
      '',
      `== ${x(t('authorship.publish.scenes'))}`,
      '',
      `#table(columns: (1fr, auto, auto, auto, auto), stroke: 0.4pt, ${[
        `[*${x(t('authorship.publish.scene'))}*]`,
        `[*${x(t('authorship.publish.words'))}*]`,
        `[*${x(t('authorship.kinds.typed'))}*]`,
        `[*${x(t('authorship.publish.shiro'))}*]`,
        `[*${x(t('authorship.publish.hash'))}*]`,
        ...sceneRows,
      ].join(', ')})`,
    )
  out.push(
    '',
    `== ${x(t('authorship.publish.verification'))}`,
    '',
    x(t('authorship.publish.verifyHow')),
    '',
    line(t('authorship.publish.key'), r.signature.fingerprint),
    line(t('authorship.publish.digest'), r.signature.digest),
    line(
      t('authorship.publish.logs'),
      r.scenes.every((s) => s.log.intact) ? t('authorship.intact') : t('authorship.broken'),
    ),
  )
  return `${out.join('\n')}\n`
}

async function savePdf() {
  if (busy.value) return
  busy.value = true
  try {
    const r = await build()
    if (r) await save(`${fileBase()}.pdf`, await typstPdf(typst(r)), 'application/pdf')
  } finally {
    busy.value = false
  }
}

// ---------------------------------------------------------------- checking a report

const fileInput = ref<HTMLInputElement>()
const check = ref<{
  valid: boolean
  title: string
  made: string
  fingerprint: string | null
  mine: boolean
  matched: number
  scenes: number
} | null>(null)
const checkError = ref(false)
async function onFile(e: Event) {
  const f = (e.target as HTMLInputElement).files?.[0]
  ;(e.target as HTMLInputElement).value = ''
  if (!f) return
  check.value = null
  checkError.value = false
  try {
    const res = await verifyReport(JSON.parse(await f.text()))
    if (!res.report) {
      checkError.value = true
      return
    }
    const here = new Map(book.value?.scenes.map((s) => [s.id, s.textSha256]) ?? [])
    let matched = 0
    for (const s of res.report.scenes) if (here.get(s.id) === s.textSha256) matched++
    check.value = {
      valid: res.valid,
      title: res.report.book.title,
      made: res.report.made,
      fingerprint: res.fingerprint,
      mine: !!res.fingerprint && res.fingerprint === fingerprint.value,
      matched,
      scenes: res.report.scenes.length,
    }
  } catch {
    checkError.value = true
  }
}

// ---------------------------------------------------------------- recording

const confirmClear = ref(false)
async function clear() {
  const v = workspace.vault
  if (!v) return
  await clearAuthorship(v.fs)
  confirmClear.value = false
  await load()
}
</script>

<template>
  <section class="pub" :aria-label="t('publish.sections.authorship')">
    <p class="lede">{{ t('authorship.publish.lede') }}</p>

    <p v-if="!book" class="lede small">{{ t('states.loading') }}</p>
    <div v-else class="shiro-islands">
      <section class="shiro-island">
        <div class="hero" data-testid="authorship-hero">
          <div class="headline">
            <p class="big">
              {{ t('authorship.percent', { n: pc('typed') }) }}
            </p>
            <div>
              <p class="what">{{ t('authorship.publish.typedShare') }}</p>
              <p class="sub">
                {{
                  t('authorship.publish.otherShares', {
                    pasted: t('authorship.percent', { n: pc('pasted') }),
                    shiro: t('authorship.percent', { n: shiroShare }),
                  })
                }}
              </p>
            </div>
          </div>
          <div
            class="bar"
            role="img"
            :aria-label="
              kinds
                .map(
                  (k) => `${t(`authorship.kinds.${k}`)} ${t('authorship.percent', { n: pc(k) })}`,
                )
                .join(', ')
            "
          >
            <span
              v-for="k in kinds"
              :key="k"
              :style="{ flexGrow: book.tally[k], background: KIND_COLOR[k] }"
            />
          </div>
          <ul class="legend">
            <li v-for="k in AUTHOR_KINDS" :key="k" :class="{ zero: !book.tally[k] }" :data-kind="k">
              <span class="dot" :style="{ background: KIND_COLOR[k] }" aria-hidden="true" />
              <div>
                <b>{{ t(`authorship.long.${k}`) }}</b>
                <small>{{ t(`authorship.hints.${k}`) }}</small>
              </div>
              <span class="n">
                {{
                  t('authorship.publish.wordsShare', { words: num(book.tally[k]), percent: pc(k) })
                }}
              </span>
            </li>
          </ul>
        </div>
        <p class="chain" :class="{ bad: !book.intact }" data-testid="authorship-chain">
          <ShieldCheck v-if="book.intact" :size="16" :stroke-width="1.8" aria-hidden="true" />
          <ShieldAlert v-else :size="16" :stroke-width="1.8" aria-hidden="true" />
          <span>
            <b>{{ book.intact ? t('authorship.intact') : t('authorship.broken') }}</b>
            {{ t('authorship.publish.chainHint', { n: num(book.changes) }, book.changes) }}
          </span>
        </p>
      </section>

      <div class="tiles">
        <div v-for="tile in tiles" :key="tile.label" class="tile">
          <small>{{ tile.label }}</small>
          <b>{{ tile.value }}</b>
        </div>
      </div>

      <section v-if="people.length" class="shiro-island">
        <h3 class="t-section-title">{{ t('whoWrote.people') }}</h3>
        <p class="shiro-island-hint">{{ t('whoWrote.peopleHint') }}</p>
        <ul class="legend" data-testid="authorship-people">
          <li v-for="p in people" :key="p.id">
            <span class="dot" :style="{ background: p.who!.colour }" aria-hidden="true" />
            <div>
              <b>{{ p.who!.name }}</b>
            </div>
            <span class="n">
              {{
                t('authorship.publish.wordsShare', {
                  words: num(p.words),
                  percent: percentOf(p.words, book.words),
                })
              }}
            </span>
          </li>
        </ul>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('authorship.publish.scenes') }}</h3>
        <p v-if="!book.scenes.length" class="shiro-island-hint">
          {{ t('authorship.publish.noScenes') }}
        </p>
        <ul class="scenes">
          <li v-for="s in book.scenes" :key="s.id" class="scene">
            <div class="what">
              <b>{{ s.title || t('write.untitled') }}</b>
              <small>
                {{ t('authorship.dock.words', { n: num(s.words) }, s.words) }}
                <template v-if="s.status === 'changed'">
                  · <span class="warn">{{ t('authorship.publish.changed') }}</span>
                </template>
                <template v-else-if="s.status === 'none'">
                  · {{ t('authorship.publish.notYet') }}
                </template>
              </small>
            </div>
            <div class="mini" aria-hidden="true">
              <span
                v-for="k in AUTHOR_KINDS.filter((x) => s.tally[x])"
                :key="k"
                :style="{ flexGrow: s.tally[k], background: KIND_COLOR[k] }"
              />
            </div>
            <span class="typed">{{
              t('authorship.percent', { n: percentOf(s.tally.typed, s.words) })
            }}</span>
            <button
              type="button"
              class="icon"
              :disabled="!s.log.lines"
              :aria-label="t('authorship.replay.scene', { title: s.title || t('write.untitled') })"
              :title="t('authorship.replay.open')"
              @click="replaying = s.id"
            >
              <Play :size="14" :stroke-width="1.8" aria-hidden="true" />
            </button>
          </li>
        </ul>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('authorship.publish.reportTitle') }}</h3>
        <div class="report">
          <p class="body">{{ t('authorship.publish.reportLede') }}</p>
          <div class="actions">
            <button
              type="button"
              class="shiro-button primary"
              :disabled="busy"
              data-testid="authorship-save-pdf"
              @click="savePdf"
            >
              {{ t('authorship.publish.savePdf') }}
            </button>
            <button
              type="button"
              class="shiro-button"
              :disabled="busy"
              data-testid="authorship-save-json"
              @click="saveJson"
            >
              {{ t('authorship.publish.saveJson') }}
            </button>
          </div>
          <p class="key">
            <Fingerprint :size="14" :stroke-width="1.8" aria-hidden="true" />
            <span>{{ t('authorship.publish.keyLine') }}</span>
            <code>{{ fingerprint.replace(/(.{4})(?=.)/g, '$1 ') }}</code>
          </p>
          <p class="fine">{{ t('authorship.publish.signatureHint') }}</p>
        </div>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('authorship.publish.checkTitle') }}</h3>
        <div class="row">
          <div class="what">
            <b>{{ t('authorship.publish.check') }}</b>
            <small>{{ t('authorship.publish.checkHint') }}</small>
          </div>
          <button type="button" class="shiro-button" @click="fileInput?.click()">
            <Upload :size="14" :stroke-width="1.8" aria-hidden="true" />
            {{ t('authorship.publish.chooseFile') }}
          </button>
          <input
            ref="fileInput"
            type="file"
            accept="application/json,.json"
            class="sr-only"
            tabindex="-1"
            :aria-label="t('authorship.publish.chooseFile')"
            @change="onFile"
          />
        </div>
        <div
          v-if="check || checkError"
          class="result"
          :class="{ bad: checkError || !check?.valid }"
          role="status"
        >
          <template v-if="checkError">
            <ShieldAlert :size="20" :stroke-width="1.8" aria-hidden="true" />
            <p>{{ t('authorship.publish.notAReport') }}</p>
          </template>
          <template v-else-if="check">
            <ShieldCheck v-if="check.valid" :size="20" :stroke-width="1.8" aria-hidden="true" />
            <ShieldAlert v-else :size="20" :stroke-width="1.8" aria-hidden="true" />
            <div>
              <b>{{
                check.valid ? t('authorship.publish.valid') : t('authorship.publish.invalid')
              }}</b>
              <p>
                {{
                  t('authorship.publish.checkFor', {
                    title: check.title,
                    date: d(new Date(check.made), 'long'),
                  })
                }}
              </p>
              <p v-if="check.valid">
                {{
                  check.mine
                    ? t('authorship.publish.thisDevice')
                    : t('authorship.publish.otherDevice', { key: check.fingerprint ?? '' })
                }}
              </p>
              <p v-if="check.valid">
                {{ t('authorship.publish.matches', { n: check.matched, of: check.scenes }) }}
              </p>
            </div>
          </template>
        </div>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('authorship.publish.disclosure') }}</h3>
        <div class="row">
          <div class="what">
            <b>{{ t('authorship.publish.kdp') }}</b>
            <small>{{
              ai ? t(`authorship.publish.aiUse.${ai.aiUse}`) : t('states.loading')
            }}</small>
          </div>
          <button type="button" class="shiro-button" @click="emit('go', 'aiReport')">
            {{ t('authorship.publish.openAiReport') }}
          </button>
        </div>
        <div class="row">
          <div class="what">
            <b>{{ t('authorship.publish.humanAuthored') }}</b>
            <small>{{ t('authorship.publish.humanAuthoredHint') }}</small>
          </div>
        </div>
      </section>

      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('authorship.publish.recording') }}</h3>
        <div class="row">
          <div class="what">
            <b id="au-record">{{ t('authorship.publish.record') }}</b>
            <small>{{ t('authorship.publish.recordHint') }}</small>
          </div>
          <button
            type="button"
            role="switch"
            class="switch"
            aria-labelledby="au-record"
            :aria-checked="ui.authorship.record"
            data-testid="authorship-record"
            @click="ui.setAuthorship({ record: !ui.authorship.record })"
          />
        </div>
        <div class="row">
          <div class="what">
            <b>{{ t('authorship.publish.clear') }}</b>
            <small>{{ t('authorship.publish.clearHint') }}</small>
          </div>
          <button
            type="button"
            class="shiro-button"
            :disabled="!recorded"
            @click="confirmClear = true"
          >
            {{ t('authorship.publish.clearButton') }}
          </button>
        </div>
      </section>
    </div>

    <AuthorshipReplay :scene="replaying" :title="replayTitle" @close="replaying = null" />
    <ConfirmDialog
      v-model:open="confirmClear"
      :title="t('authorship.publish.clearTitle')"
      :message="t('authorship.publish.clearConfirm')"
      :action="t('authorship.publish.clearButton')"
      :cancel="t('authorship.publish.keep')"
      danger
      @confirm="clear"
    />
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.small {
  font-size: 15px;
}
.headline {
  display: flex;
  align-items: center;
  gap: 18px;
}
.big {
  margin: 0;
  font: var(--type-display-xl);
  font-size: 64px;
  line-height: 1;
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.headline .what {
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
}
.sub {
  margin: 2px 0 0;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.bar,
.mini {
  display: flex;
  gap: 2px;
  overflow: hidden;
  border-radius: var(--radius-pill);
  background: var(--edge);
}
.bar {
  height: 14px;
  margin: 20px 0 16px;
}
.bar span,
.mini span {
  flex-basis: 0;
  min-width: 3px;
  transition: flex-grow 400ms ease;
}
.legend {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px 24px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.legend li {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 6px 0;
}
.legend li.zero {
  opacity: 0.5;
}
.legend div {
  flex: 1;
  min-width: 0;
}
.legend b {
  display: block;
  font: var(--type-ui-body);
}
.legend small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.legend .n {
  font: var(--type-ui-meta);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.dot {
  width: 10px;
  height: 10px;
  flex: none;
  margin-top: 5px;
  border-radius: 50%;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}
.tile {
  padding: 12px 14px;
  border-radius: var(--radius-lg);
  background: var(--sheet-sunken);
}
.tile small {
  display: block;
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.tile b {
  display: block;
  margin-top: 4px;
  font: var(--type-card-title);
  color: var(--ink);
}
.chain {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 8px 0 6px;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.chain svg {
  flex: none;
  margin-top: 1px;
  color: var(--success);
}
.chain b {
  font-weight: 500;
  color: var(--success);
}
.chain.bad svg,
.chain.bad b {
  color: var(--warning);
}
.scenes {
  margin: 0;
  padding: 0;
  list-style: none;
}
.scene {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 10px 0;
}
.scene:last-child {
  border-bottom: 0;
}
.scene .what {
  flex: 1;
  min-width: 0;
}
.scene b {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body);
}
.scene small {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.warn {
  color: var(--warning);
}
.mini {
  width: 140px;
  height: 6px;
  flex: none;
}
.typed {
  width: 44px;
  flex: none;
  text-align: right;
  font: var(--type-ui-body);
  color: var(--ink);
  font-variant-numeric: tabular-nums;
}
.icon {
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  flex: none;
  border: 1px solid var(--line-control);
  border-radius: 50%;
  background: transparent;
  color: var(--ink);
}
.icon:hover:not(:disabled) {
  background: var(--hover);
}
.icon:disabled {
  opacity: 0.35;
}
.report {
  padding-bottom: 6px;
}
.report .body {
  margin: 0 0 14px;
  font: var(--type-ui-body);
  color: var(--ink);
}
.actions,
.dialog-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.dialog-actions {
  justify-content: flex-end;
  margin-top: 20px;
}
.key {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 16px 0 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.key code {
  font: var(--type-mono-count);
  color: var(--ink);
}
.fine {
  margin: 6px 0 0;
  font: var(--type-ui-body);
  font-size: 13px;
  color: var(--ink-muted);
}
.result {
  display: flex;
  gap: 12px;
  margin-top: 10px;
  padding: 14px 16px;
  border-radius: var(--radius-card);
  background: color-mix(in srgb, var(--success) 10%, transparent);
  color: var(--ink);
  font: var(--type-ui-body);
}
.result > svg {
  flex: none;
  color: var(--success);
}
.result.bad {
  background: color-mix(in srgb, var(--warning) 12%, transparent);
}
.result.bad > svg {
  color: var(--warning);
}
.result p {
  margin: 2px 0 0;
}
.result b {
  font: var(--type-ui-body);
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: 2px;
}
@media (prefers-reduced-motion: reduce) {
  .bar span,
  .mini span {
    transition: none;
  }
}
@media (max-width: 899px) {
  .legend {
    grid-template-columns: 1fr;
  }
  .tiles {
    grid-template-columns: 1fr 1fr;
  }
  .mini {
    width: 72px;
  }
}
</style>
