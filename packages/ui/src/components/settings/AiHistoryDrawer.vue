<script setup lang="ts">
import type { AiCall } from '@shiro/core'
import {
  ArrowDownLeft,
  ArrowUpRight,
  Box,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleAlert,
  Clock,
  Coins,
  Copy,
  Cpu,
  FileText,
  Image as ImageIcon,
  MessageSquare,
  Monitor,
  ScrollText,
  Sparkles,
  Timer,
  Wrench,
  X,
} from 'lucide-vue-next'
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuRoot,
  DropdownMenuTrigger,
} from 'reka-ui'
import { computed, ref, watch, type Component } from 'vue'
import { useI18n } from 'vue-i18n'
import { promptParts, type LocalCall, type PromptPart } from '../../stores/aiHistory'
import { useFallbackLine } from '../../composables/useFallbackLine'
import IconButton from '../base/IconButton.vue'
import { modelName, providerName, taskIcon, taskKey } from './aiHistoryView'

// Settings › Requests: one request, in the same drawer as a scene in Write (SceneDrawer holds it,
// so it sits flush on the window's edge, behind a hairline, and takes the drawer's width). Its
// header is the task and what it was for, with the steps to the request above and below. It opens
// on the request's facts, as a scene's details (label left, value right), then where its tokens
// went as one bar, then its parts as Write lists a scene's: Shiro's instructions, the messages…
// and the reply, each with its size. A part opens on a page of its own, with back and a switcher.
// The prompt and result are this computer's own copy.
const props = defineProps<{
  call: AiCall
  local?: LocalCall
  remote: boolean
  hasPrevious: boolean
  hasNext: boolean
}>()
const emit = defineEmits<{ close: []; step: [by: 1 | -1] }>()
const { t, n, d, te } = useI18n()
const fallbackLine = useFallbackLine()

const key = computed(() => taskKey(props.call))
const taskLabel = computed(() =>
  te(`settings.aiHistory.task.${key.value}`)
    ? t(`settings.aiHistory.task.${key.value}`)
    : key.value,
)
const when = computed(() =>
  d(new Date(props.call.at), {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }),
)
const cost = computed(() => {
  const c = props.call
  if (c.credits) return t('settings.aiHistory.credits', { n: n(c.credits) }, c.credits)
  if (c.usd !== undefined)
    return n(c.usd, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: c.usd > 0 && c.usd < 0.01 ? 4 : 3,
    })
  return c.source === 'local' ? t('settings.aiHistory.free') : '—'
})
const media = computed(() => props.call.kind === 'image' || props.call.kind === 'video')
const tokens = (v: number) => t('settings.aiHistory.tokenCount', { n: n(v) }, v)

// ------------------------------------------------------------ where the tokens went

interface Group {
  key: string
  label: string
  tokens: number
  parts: PromptPart[]
}
/** Up to six tints for the prompt's parts; the reply is always Shiro's colour. */
const TINTS = ['slate', 'ochre', 'moss', 'plum', 'indigo', 'vermilion']
const parts = computed(() => (props.local?.prompt ? promptParts(props.local.prompt) : []))
const groups = computed<Group[]>(() => {
  if (props.call.kind !== 'chat') return []
  const by = new Map<string, Group>()
  for (const p of parts.value) {
    const k =
      p.part === 'system'
        ? `system:${p.label ?? ''}`
        : p.part === 'user' || p.part === 'assistant'
          ? 'conversation'
          : 'tools'
    let g = by.get(k)
    if (!g) {
      const label =
        p.part === 'system'
          ? te(`inspect.layer.${p.label ?? 'system'}`)
            ? t(`inspect.layer.${p.label ?? 'system'}`)
            : (p.label ?? t('inspect.layer.system'))
          : t(`settings.aiHistory.parts.${k}`)
      by.set(k, (g = { key: k, label, tokens: 0, parts: [] }))
    }
    g.parts.push(p)
    g.tokens += Math.ceil(p.text.length / 4)
  }
  // The split is estimated from the text; the total is what the model counted.
  const list = [...by.values()]
  const est = list.reduce((s, g) => s + g.tokens, 0)
  const input = props.call.input
  if (input && est) for (const g of list) g.tokens = Math.round((g.tokens / est) * input)
  return list
})
const reply = computed(() => (props.call.kind === 'chat' ? (props.call.output ?? 0) : 0))
const total = computed(() => groups.value.reduce((s, g) => s + g.tokens, 0) + reply.value)
const share = (v: number) => `${Math.max(v / Math.max(total.value, 1), 0.012) * 100}%`
const images = computed(() =>
  props.call.kind === 'image'
    ? (props.local?.result ?? '').split('\n').filter((u) => /^(https?:|data:image\/)/.test(u))
    : [],
)

// ------------------------------------------------------------ parts

interface Part {
  id: string
  label: string
  line: string
  icon: Component
  /** The bar's tint behind its tile, so a part and its segment read as one. */
  tint?: string
  /** What Copy puts on the clipboard. */
  text: string
}
const GROUP_ICONS: Record<string, Component> = { conversation: MessageSquare, tools: Wrench }
const list = computed<Part[]>(() => {
  const out: Part[] = []
  const l = props.local
  if (!l?.prompt && !l?.result) return out
  if (groups.value.length) {
    groups.value.forEach((g, i) =>
      out.push({
        id: g.key,
        label: g.label,
        line: tokens(g.tokens),
        icon: GROUP_ICONS[g.key] ?? ScrollText,
        tint: TINTS[i % TINTS.length],
        text: g.parts.map((p) => p.text).join('\n\n'),
      }),
    )
  } else if (l.prompt) {
    out.push({
      id: 'prompt',
      label: t('settings.aiHistory.prompt'),
      line: props.call.input !== undefined && !media.value ? tokens(props.call.input) : '',
      icon: FileText,
      text: l.prompt,
    })
  }
  if (l.result) {
    const chat = groups.value.length > 0
    out.push({
      id: 'reply',
      label: t(chat ? 'settings.aiHistory.parts.reply' : 'settings.aiHistory.result'),
      line: images.value.length
        ? t('settings.aiHistory.images', { n: images.value.length }, images.value.length)
        : props.call.output !== undefined && !media.value
          ? tokens(props.call.output)
          : '',
      icon: images.value.length ? ImageIcon : Sparkles,
      tint: chat ? 'reply' : undefined,
      text: l.result,
    })
  }
  return out
})

/** The part open on its own page; none is the request's own page. */
const tab = ref<string | null>(null)
const part = computed(() => list.value.find((p) => p.id === tab.value))
const shownGroup = computed(() => groups.value.find((g) => g.key === tab.value))
// Stepping to another request keeps the same part open when it has one, as Write does.
watch(
  () => props.call.id,
  () => {
    if (tab.value && !list.value.some((p) => p.id === tab.value)) tab.value = null
    copied.value = false
  },
)

const copied = ref(false)
async function copy() {
  if (!part.value) return
  try {
    await navigator.clipboard.writeText(part.value.text)
    copied.value = true
    setTimeout(() => (copied.value = false), 1600)
  } catch {
    // The clipboard is refused: nothing to show.
  }
}

const FACT_ICONS = {
  when: Clock,
  where: Cpu,
  model: Box,
  took: Timer,
  sent: ArrowUpRight,
  received: ArrowDownLeft,
  cost: Coins,
  status: CircleAlert,
  device: Monitor,
}
</script>

<template>
  <aside
    class="ai-call pane-edge-start"
    :aria-label="t('settings.aiHistory.open')"
    data-testid="ai-call-drawer"
  >
    <header class="head">
      <span class="title">
        <component
          :is="taskIcon(key)"
          class="task-icon"
          :size="16"
          :stroke-width="1.8"
          aria-hidden="true"
        />
        <span class="name">
          <h2 :title="taskLabel">{{ taskLabel }}</h2>
          <span v-if="local?.about" class="about" :title="local.about">{{ local.about }}</span>
        </span>
      </span>
      <span class="spacer" />
      <IconButton
        :label="t('settings.aiHistory.previous')"
        :size="28"
        :disabled="!hasPrevious"
        data-testid="ai-call-previous"
        @click="emit('step', -1)"
      >
        <ChevronUp :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
      <IconButton
        :label="t('settings.aiHistory.nextRequest')"
        :size="28"
        :disabled="!hasNext"
        data-testid="ai-call-next"
        @click="emit('step', 1)"
      >
        <ChevronDown :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
      <IconButton :label="t('settings.aiHistory.close')" :size="28" @click="emit('close')">
        <X :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
    </header>
    <p v-if="local?.fellBack" class="fell-back" data-testid="ai-call-fell-back">
      {{ fallbackLine(local.fellBack) }}
    </p>
    <p v-if="local?.why" class="fell-back" data-testid="ai-call-why">{{ local.why }}</p>

    <div v-if="part" class="part-head">
      <IconButton
        :label="t('scenePage.backTo', { name: taskLabel })"
        :size="28"
        data-testid="part-back"
        @click="tab = null"
      >
        <ChevronLeft :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
      <DropdownMenuRoot>
        <DropdownMenuTrigger
          class="switcher"
          data-testid="tool-name"
          :aria-label="t('scenePage.switchFrom', { name: part.label })"
        >
          <span class="switcher-name">{{ part.label }}</span>
          <ChevronDown :size="14" :stroke-width="1.8" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent class="shiro-menu" align="start" :side-offset="4">
            <DropdownMenuItem
              v-for="x in list"
              :key="x.id"
              class="shiro-menu-item part-item"
              :class="{ on: x.id === tab }"
              @select="tab = x.id"
            >
              <component :is="x.icon" :size="16" :stroke-width="1.7" aria-hidden="true" />
              <span class="part-name">{{ x.label }}</span>
              <span v-if="x.line" class="part-line">{{ x.line }}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </DropdownMenuRoot>
      <span class="spacer" />
      <IconButton
        :label="t(copied ? 'settings.aiHistory.copied' : 'settings.aiHistory.copyPart')"
        :size="28"
        data-testid="ai-call-copy"
        @click="copy"
      >
        <component :is="copied ? Check : Copy" :size="16" :stroke-width="1.8" aria-hidden="true" />
      </IconButton>
    </div>

    <div class="body" :class="{ first: !part }">
      <template v-if="!part">
        <dl class="facts">
          <div class="fact">
            <dt class="lbl">
              <component :is="FACT_ICONS.when" :size="16" :stroke-width="1.7" aria-hidden="true" />
              <span>{{ t('settings.aiHistory.facts.when') }}</span>
            </dt>
            <dd>{{ when }}</dd>
          </div>
          <div class="fact">
            <dt class="lbl">
              <component :is="FACT_ICONS.where" :size="16" :stroke-width="1.7" aria-hidden="true" />
              <span>{{ t('settings.aiHistory.facts.where') }}</span>
            </dt>
            <dd>
              <i class="swatch" :class="call.source" aria-hidden="true" />{{
                t('settings.aiHistory.facts.via', {
                  place: t(`settings.aiHistory.sources.${call.source}`),
                  provider: providerName(call.provider),
                })
              }}
            </dd>
          </div>
          <div class="fact top">
            <dt class="lbl">
              <component :is="FACT_ICONS.model" :size="16" :stroke-width="1.7" aria-hidden="true" />
              <span>{{ t('settings.aiHistory.facts.model') }}</span>
            </dt>
            <dd>
              {{ modelName(call) }}
              <small v-if="modelName(call) !== call.model">{{ call.model }}</small>
            </dd>
          </div>
          <div v-if="call.ms !== undefined" class="fact">
            <dt class="lbl">
              <component :is="FACT_ICONS.took" :size="16" :stroke-width="1.7" aria-hidden="true" />
              <span>{{ t('settings.aiHistory.facts.took') }}</span>
            </dt>
            <dd class="num">
              {{
                t('settings.aiHistory.facts.seconds', {
                  n: n(call.ms / 1000, { maximumFractionDigits: 1 }),
                })
              }}
            </dd>
          </div>
          <div v-if="call.input !== undefined && !media" class="fact">
            <dt class="lbl">
              <component :is="FACT_ICONS.sent" :size="16" :stroke-width="1.7" aria-hidden="true" />
              <span>{{ t('settings.aiHistory.facts.sent') }}</span>
            </dt>
            <dd class="num">{{ tokens(call.input) }}</dd>
          </div>
          <div v-if="call.output !== undefined" class="fact">
            <dt class="lbl">
              <component
                :is="FACT_ICONS.received"
                :size="16"
                :stroke-width="1.7"
                aria-hidden="true"
              />
              <span>{{ t('settings.aiHistory.facts.received') }}</span>
            </dt>
            <dd class="num">
              {{
                call.kind === 'image'
                  ? t('settings.aiHistory.images', { n: call.output }, call.output)
                  : call.kind === 'video'
                    ? t('settings.aiHistory.videos', { n: call.output }, call.output)
                    : tokens(call.output)
              }}
            </dd>
          </div>
          <div class="fact">
            <dt class="lbl">
              <component :is="FACT_ICONS.cost" :size="16" :stroke-width="1.7" aria-hidden="true" />
              <span>{{ t('settings.aiHistory.facts.cost') }}</span>
            </dt>
            <dd class="num">{{ cost }}</dd>
          </div>
          <div v-if="call.status !== 'ok'" class="fact">
            <dt class="lbl">
              <component
                :is="FACT_ICONS.status"
                :size="16"
                :stroke-width="1.7"
                aria-hidden="true"
              />
              <span>{{ t('settings.aiHistory.facts.status') }}</span>
            </dt>
            <dd class="err">{{ t(`settings.aiHistory.status.${call.status}`) }}</dd>
          </div>
          <div v-if="call.device" class="fact">
            <dt class="lbl">
              <component
                :is="FACT_ICONS.device"
                :size="16"
                :stroke-width="1.7"
                aria-hidden="true"
              />
              <span>{{ t('settings.aiHistory.facts.device') }}</span>
            </dt>
            <dd>{{ call.device }}</dd>
          </div>
        </dl>

        <p v-if="!list.length" class="hint" data-testid="ai-call-text">
          {{ t(local ? 'settings.aiHistory.forgotten' : 'settings.aiHistory.elsewhere') }}
        </p>

        <!-- Where the tokens went: each part of the prompt, then the reply. A segment opens its part. -->
        <section v-if="groups.length" class="anatomy">
          <h3 class="t-section-title">{{ t('settings.aiHistory.anatomy') }}</h3>
          <div class="bar">
            <button
              v-for="(g, i) in groups"
              :key="g.key"
              type="button"
              :class="`tint-${TINTS[i % TINTS.length]}`"
              :aria-label="`${g.label}, ${n(g.tokens)}`"
              :title="`${g.label} · ${n(g.tokens)}`"
              :style="{ flexBasis: share(g.tokens) }"
              @click="tab = g.key"
            >
              <span>{{ g.label }}</span>
            </button>
            <button
              v-if="reply && local?.result"
              type="button"
              class="tint-reply"
              :aria-label="`${t('settings.aiHistory.parts.reply')}, ${n(reply)}`"
              :title="`${t('settings.aiHistory.parts.reply')} · ${n(reply)}`"
              :style="{ flexBasis: share(reply) }"
              @click="tab = 'reply'"
            >
              <span>{{ t('settings.aiHistory.parts.reply') }}</span>
            </button>
          </div>
          <p class="note">{{ t('settings.aiHistory.estimated') }}</p>
        </section>

        <nav v-if="list.length" class="parts" :aria-label="t('settings.aiHistory.open')">
          <button
            v-for="x in list"
            :key="x.id"
            type="button"
            class="part"
            :data-part="x.id"
            @click="tab = x.id"
          >
            <span class="tile" :class="x.tint && `tint-${x.tint}`"
              ><component :is="x.icon" :size="16" :stroke-width="1.7" aria-hidden="true"
            /></span>
            <span class="part-text">
              <span class="part-name">{{ x.label }}</span>
              <span v-if="x.line" class="part-line">{{ x.line }}</span>
            </span>
            <ChevronRight class="go" :size="14" :stroke-width="1.8" aria-hidden="true" />
          </button>
        </nav>
      </template>

      <!-- A part's own page. -->
      <div v-else class="page" data-testid="ai-call-text">
        <template v-if="part.id === 'reply'">
          <div v-if="images.length" class="images">
            <img v-for="u in images" :key="u" :src="u" alt="" />
          </div>
          <p v-else-if="call.kind === 'chat' && call.status === 'ok'" class="result">
            {{ part.text }}
          </p>
          <pre v-else>{{ part.text }}</pre>
        </template>
        <template v-else-if="shownGroup">
          <div v-for="(p, i) in shownGroup.parts" :key="i" class="piece">
            <span v-if="shownGroup.parts.length > 1" class="label">{{
              p.part === 'assistant'
                ? t('inspect.part.assistant')
                : p.part === 'user'
                  ? t('inspect.part.user')
                  : (p.label ?? shownGroup.label)
            }}</span>
            <pre>{{ p.text }}</pre>
          </div>
        </template>
        <pre v-else>{{ part.text }}</pre>
      </div>
    </div>
  </aside>
</template>

<style scoped>
/* The scene drawer's page (write/ScenePage.vue): its header row, fact rows, parts list and part
   page, drawn the same way. */
.ai-call {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  background-color: var(--sheet);
}
.head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  min-height: var(--sheet-header-h, 52px);
  padding: 6px var(--space-3) 6px var(--space-4);
}
.title {
  flex: 0 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.task-icon {
  flex: none;
  color: var(--ai);
}
.name {
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.head h2 {
  min-width: 0;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-body-strong);
  color: var(--ink);
}
.about {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.spacer {
  flex: 1;
}
.fell-back {
  margin: 0;
  padding: 0 16px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.head :disabled,
.part-head :disabled {
  opacity: 0.4;
  pointer-events: none;
}
.body {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow-y: auto;
}

/* Facts: label with its icon left, value right, as a scene's details. */
.facts {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: var(--space-2) var(--space-4) var(--space-4);
}
.fact {
  display: grid;
  grid-template-columns: minmax(0, 44%) minmax(0, 1fr);
  align-items: center;
  gap: var(--space-2);
  min-height: 32px;
}
.fact.top {
  align-items: start;
}
.fact.top .lbl,
.fact.top dd {
  padding-top: 6px;
}
.fact dd:not(.num) {
  padding-block: 6px;
}
.lbl {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
.lbl svg {
  flex: none;
}
.lbl > span {
  min-width: 0;
  overflow-wrap: anywhere;
}
.fact dd {
  min-width: 0;
  margin: 0;
  font: var(--type-ui-body);
  color: var(--ink);
  overflow-wrap: anywhere;
}
.fact dd small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.num {
  font-variant-numeric: tabular-nums;
}
.err {
  color: var(--danger);
}
.swatch {
  display: inline-block;
  width: 8px;
  height: 8px;
  margin-right: 6px;
  border-radius: 50%;
  vertical-align: 1px;
}
.swatch.local {
  background: var(--label-moss);
}
.swatch.key {
  background: var(--label-ochre);
}
.swatch.cloud {
  background: var(--label-indigo);
}
.hint {
  margin: 0;
  padding: 0 var(--space-4) var(--space-4);
  font: var(--type-ui-body);
  color: var(--ink-muted);
}

/* Where the tokens went. */
.anatomy {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  padding: 0 var(--space-4);
}
.t-section-title {
  margin: 0;
}
.bar {
  display: flex;
  gap: 2px;
  height: 28px;
  overflow: hidden;
  border-radius: var(--radius-sm);
}
.bar button {
  flex: 0 1 auto;
  min-width: 6px;
  padding: 0 8px;
  overflow: hidden;
  border: 0;
  background: var(--tint);
  color: var(--ink);
  font: var(--type-ui-caption);
  line-height: 28px;
  text-align: left;
  white-space: nowrap;
  cursor: pointer;
}
.bar button span {
  display: block;
  overflow: hidden;
  text-overflow: clip;
}
.bar button:hover {
  filter: brightness(0.97);
}
.note {
  margin: 0;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
.tint-slate {
  --tint: color-mix(in srgb, var(--label-slate) 22%, var(--sheet));
}
.tint-ochre {
  --tint: color-mix(in srgb, var(--label-ochre) 22%, var(--sheet));
}
.tint-moss {
  --tint: color-mix(in srgb, var(--label-moss) 22%, var(--sheet));
}
.tint-plum {
  --tint: color-mix(in srgb, var(--label-plum) 22%, var(--sheet));
}
.tint-indigo {
  --tint: color-mix(in srgb, var(--label-indigo) 22%, var(--sheet));
}
.tint-vermilion {
  --tint: color-mix(in srgb, var(--label-vermilion) 22%, var(--sheet));
}
.tint-reply {
  --tint: var(--ai-soft);
  color: var(--ai);
}

/* The parts, as a scene's: one tinted block, ruled between, each row leading to its page. */
.parts {
  display: flex;
  flex-direction: column;
  margin: var(--space-3) var(--space-4) var(--space-4);
  padding: 4px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
}
.part + .part {
  border-top: 1px solid var(--line);
  border-radius: 0;
}
.part:hover,
.part:hover + .part {
  border-top-color: transparent;
}
.part {
  flex: none;
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 48px;
  padding: 6px var(--space-2);
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  text-align: left;
}
.part:hover {
  border-radius: var(--radius-sm);
  background: var(--sheet);
}
.part .tile {
  flex: none;
  display: grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: var(--radius-sm);
  background: var(--tint, var(--sheet));
  color: var(--ink);
}
.part .tile.tint-reply {
  color: var(--ai);
}
.part-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.part .part-name {
  font: var(--type-ui-body-strong);
}
.part-line {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.part .go {
  flex: none;
  color: var(--ink-faint);
  opacity: 0;
}
.part:hover .go,
.part:focus-visible .go {
  opacity: 1;
}

/* A part's own page: back to the request, then its name, a menu of the other parts. */
.part-head {
  flex: none;
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 0 var(--space-3) var(--space-2) var(--space-2);
}
.switcher {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  height: 28px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--radius-md);
  background: transparent;
  color: var(--ink);
  font: var(--type-ui-body-strong);
}
.switcher:hover,
.switcher[data-state='open'] {
  background: var(--hover);
}
.switcher svg {
  flex: none;
  color: var(--ink-muted);
}
.switcher-name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.shiro-menu-item.part-item {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  min-width: 240px;
}
.part-item .part-name {
  flex: 1;
  text-align: left;
}
.part-item .part-line {
  color: var(--ink-faint);
}
.part-item svg {
  flex: none;
  color: var(--ink-muted);
}
.part-item.on {
  font-weight: 600;
}
.page {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: 4px var(--space-4) var(--space-4);
}
.piece {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.piece .label {
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
pre {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--radius-md);
  background: var(--sheet-sunken);
  font: var(--type-mono-count);
  line-height: 18px;
  color: var(--ink-muted);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
/* The reply is text the writer reads: in the serif, on Shiro's tint. */
.result {
  margin: 0;
  padding: 12px 16px;
  border-radius: var(--radius-card);
  background: var(--ai-soft);
  color: var(--ink);
  font: var(--type-card-title);
  font-weight: 400;
  line-height: 27px;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.images {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
}
.images img {
  width: 100%;
  border-radius: var(--radius-md);
}
button:focus-visible {
  outline: 2px solid var(--focus);
  outline-offset: -2px;
}
/* A phone: a bottom sheet, as Write's drawer. */
@media (max-width: 699px) {
  .ai-call {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 10;
    height: 80%;
    padding-bottom: env(safe-area-inset-bottom, 0);
    background-image: none;
    border-radius: var(--radius-sheet) var(--radius-sheet) 0 0;
    box-shadow: var(--shadow-float);
  }
}
</style>
