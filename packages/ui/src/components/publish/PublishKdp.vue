<script setup lang="ts">
import {
  ageRangeOf,
  bisacSubject,
  bookOf,
  CloudError,
  GRADE_KINDERGARTEN,
  GRADE_PRESCHOOL,
  isKindleAddress,
  KDP_AGE_MAX,
  KDP_AGE_MIN,
  KDP_GRADE_MAX,
  KINDLE_BY_EMAIL,
  KINDLE_SENDER,
  SEND_TO_KINDLE_URL,
  ownAgeRange,
  READERS_AGES,
  type AgeRange,
} from '@shiro/core'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAiStore } from '../../stores/ai'
import { usePublishStore } from '../../stores/publish'
import { useWorkspaceStore } from '../../stores/workspace'
import ShiroSelect from '../base/ShiroSelect.vue'
import KdpCategories from './KdpCategories.vue'
import KdpChecklist from './KdpChecklist.vue'

// Publish › Amazon KDP: the checklist by format in KDP's order (KdpChecklist, with the AI-content
// answer KDP asks for), the reading age and US grade range of a children's or teen book (from its readers, unless the writer changes
// them) with the BISAC subject its readers point to, and Send to Kindle (with Cloud and KINDLE_BY_EMAIL, one click emails the EPUB to the writer's Kindle address; otherwise, save
// the EPUB, then use Amazon's Send to Kindle page).
const { t } = useI18n()
const pub = usePublishStore()
const backend = useBackend()
const ai = useAiStore()
const cloud = backend.cloud ?? null
const workspace = useWorkspaceStore()
const emit = defineEmits<{ go: [section: string] }>()

/** Children's and teen readers: KDP's reading age and grade range, and their BISAC subject. */
const readers = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? bookOf(v.project, v.series).audience : null
})
const ages = computed(() => {
  void workspace.version
  const v = workspace.vault
  // The details as saved here: the project may not have them yet.
  return v ? ageRangeOf({ ...v.project, publish: pub.info }) : null
})
const subject = computed(() => {
  void workspace.version
  const v = workspace.vault
  return v ? bisacSubject(v.project, v.series) : null
})
const span = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)
const AGES = span(KDP_AGE_MIN, KDP_AGE_MAX)
const GRADES = span(GRADE_PRESCHOOL, KDP_GRADE_MAX)
const gradeName = (g: number) =>
  g === GRADE_PRESCHOOL
    ? t('publish.kdp.gradePreschool')
    : g === GRADE_KINDERGARTEN
      ? t('publish.kdp.gradeKindergarten')
      : t('publish.kdp.grade', { n: g })
/** Saves the writer's range; back to the readers' own, it is dropped. */
async function setAge(key: keyof AgeRange, value: string) {
  const a = readers.value
  const r = ages.value
  const base = a ? READERS_AGES[a] : undefined
  if (!a || !r || !base) return
  const n = Number(value)
  const r2: AgeRange = { ...r, [key]: n }
  // Moving one end past the other moves both.
  if (key === 'ageMin') r2.ageMax = Math.max(r2.ageMax, n)
  if (key === 'ageMax') r2.ageMin = Math.min(r2.ageMin, n)
  if (key === 'gradeMin') r2.gradeMax = Math.max(r2.gradeMax, n)
  if (key === 'gradeMax') r2.gradeMin = Math.min(r2.gradeMin, n)
  const next = ownAgeRange(a, r2)
  const same = (Object.keys(base) as (keyof AgeRange)[]).every((k) => base[k] === next[k])
  await pub.saveInfo({ ageRange: same ? undefined : next })
}
async function followReaders() {
  await pub.saveInfo({ ageRange: undefined })
}

const kindle = computed(() => cloud?.state.account?.kindle ?? null)
const editing = ref(false)
const address = ref('')
const kindleState = ref<'idle' | 'sent' | 'bad' | 'tooLarge' | 'failed'>('idle')
const sentTo = ref('')
function editAddress() {
  address.value = kindle.value ?? ''
  editing.value = true
}
async function saveAddress() {
  if (!cloud || !isKindleAddress(address.value)) {
    kindleState.value = 'bad'
    return
  }
  try {
    cloud.state.account = await cloud.api.updateMe({ kindle: address.value.trim() })
    editing.value = false
    kindleState.value = 'idle'
  } catch {
    kindleState.value = 'bad'
  }
}
async function sendToKindle() {
  kindleState.value = 'idle'
  try {
    const to = await pub.sendToKindle(t('publish.snapshot'))
    if (!to) return
    sentTo.value = to
    kindleState.value = 'sent'
  } catch (e) {
    kindleState.value = e instanceof CloudError && e.status === 413 ? 'tooLarge' : 'failed'
  }
}
function open(url: string) {
  if (backend.openExternal) void backend.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}
const amazon = () => open('https://www.amazon.com/mycd')
</script>

<template>
  <section class="pub" :aria-label="t('publish.sections.kdp')">
    <p class="lede">{{ t('publish.kdp.lede') }}</p>
    <div class="shiro-islands">
      <KdpChecklist @go="emit('go', $event)" />
      <section v-if="readers && (ages || subject)" class="shiro-island" data-testid="kdp-readers">
        <h3 class="t-section-title">{{ t('publish.kdp.readers') }}</h3>
        <p class="shiro-island-hint">
          {{
            ages?.own
              ? t('publish.kdp.readersOwn')
              : t('publish.kdp.readersHint', { readers: t(`book.audiences.${readers}`) })
          }}
          <button v-if="ages?.own" type="button" class="link" @click="followReaders">
            {{ t('publish.kdp.readersFollow') }}
          </button>
        </p>
        <div v-if="ages" class="grid ranges">
          <label class="field">
            {{ t('publish.kdp.ageMin') }}
            <ShiroSelect
              :value="ages.ageMin"
              name="ageMin"
              data-testid="kdp-age-min"
              @change="setAge('ageMin', $event)"
            >
              <option v-for="n in AGES" :key="n" :value="n">{{ n }}</option>
            </ShiroSelect>
          </label>
          <label class="field">
            {{ t('publish.kdp.ageMax') }}
            <ShiroSelect
              :value="ages.ageMax"
              name="ageMax"
              data-testid="kdp-age-max"
              @change="setAge('ageMax', $event)"
            >
              <option v-for="n in AGES" :key="n" :value="n">{{ n }}</option>
            </ShiroSelect>
          </label>
          <label class="field">
            {{ t('publish.kdp.gradeMin') }}
            <ShiroSelect
              :value="ages.gradeMin"
              name="gradeMin"
              data-testid="kdp-grade-min"
              @change="setAge('gradeMin', $event)"
            >
              <option v-for="g in GRADES" :key="g" :value="g">{{ gradeName(g) }}</option>
            </ShiroSelect>
          </label>
          <label class="field">
            {{ t('publish.kdp.gradeMax') }}
            <ShiroSelect
              :value="ages.gradeMax"
              name="gradeMax"
              data-testid="kdp-grade-max"
              @change="setAge('gradeMax', $event)"
            >
              <option v-for="g in GRADES" :key="g" :value="g">{{ gradeName(g) }}</option>
            </ShiroSelect>
          </label>
        </div>
        <div v-if="subject" class="row" data-testid="kdp-subject">
          <div class="what">
            <b>{{ t('publish.kdp.subject') }}</b>
            <small>{{ t('publish.kdp.subjectHint') }}</small>
          </div>
          <span class="subject"
            ><code>{{ subject.code }}</code> {{ subject.heading }}</span
          >
        </div>
      </section>
      <KdpCategories />
      <section class="shiro-island">
        <h3 class="t-section-title">{{ t('publish.kdp.kindleTitle') }}</h3>
        <div v-if="ai.hasCloud && KINDLE_BY_EMAIL" class="kindle" data-testid="kindle">
          <div class="row">
            <div class="what">
              <b>{{ t('publish.kdp.kindle') }}</b>
              <small v-if="kindle && !editing">
                {{ t('publish.kdp.kindleTo', { address: kindle }) }}
                <button type="button" class="link" @click="editAddress">
                  {{ t('publish.kdp.kindleChange') }}
                </button>
              </small>
              <small v-else>{{ t('publish.kdp.kindleAdd') }}</small>
            </div>
            <button
              v-if="kindle && !editing"
              type="button"
              class="shiro-button primary"
              :disabled="pub.busy"
              @click="sendToKindle"
            >
              {{ pub.busy ? t('publish.kdp.kindleSending') : t('publish.kdp.kindleSend') }}
            </button>
          </div>
          <form v-if="!kindle || editing" class="address" @submit.prevent="saveAddress">
            <label class="field">
              {{ t('publish.kdp.kindleAddress') }}
              <input
                v-model="address"
                type="email"
                name="kindle"
                autocomplete="off"
                placeholder="name@kindle.com"
              />
            </label>
            <button type="submit" class="shiro-button">{{ t('publish.kdp.kindleSave') }}</button>
          </form>
          <p class="shiro-island-hint">
            {{ t('publish.kdp.kindleSender', { sender: KINDLE_SENDER }) }}
            <button type="button" class="link" @click="amazon">
              {{ t('publish.kdp.kindleAmazon') }}
            </button>
          </p>
          <p v-if="kindleState === 'sent'" class="shiro-island-hint" role="status">
            {{ t('publish.kdp.kindleSent', { address: sentTo }) }}
          </p>
          <p v-else-if="kindleState !== 'idle'" class="shiro-island-hint error" role="alert">
            {{ t(`publish.kdp.kindleErrors.${kindleState}`) }}
          </p>
        </div>
        <div v-else class="row">
          <div class="what">
            <b>{{ t('publish.kdp.kindle') }}</b>
            <small>{{
              backend.kind === 'desktop'
                ? t('publish.kdp.kindleDesktop')
                : t('publish.kdp.kindleWeb')
            }}</small>
          </div>
          <button type="button" class="shiro-button" @click="open(SEND_TO_KINDLE_URL)">
            {{ t('publish.kdp.kindleOpen') }}
          </button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.address {
  display: flex;
  align-items: flex-end;
  gap: 10px;
  padding-top: 12px;
}
.address .field {
  flex: 1;
}
.address .shiro-button {
  margin-bottom: 14px;
}
.error {
  color: var(--danger);
}
.ranges {
  margin-top: 12px;
}
.subject {
  max-width: 50%;
  font: var(--type-ui-body);
  text-align: right;
  user-select: text;
}
.link {
  margin-left: 6px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--ink);
  font: var(--type-ui-body);
  text-decoration: underline;
}
</style>
