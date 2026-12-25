<script setup lang="ts">
import { draftSubmission, type Submission } from '@shiro/ai'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAiAsk } from '../../composables/useAiAsk'
import { useAiStore } from '../../stores/ai'
import { usePublishStore } from '../../stores/publish'
import { useShiroStore } from '../../stores/shiro'
import AiButton from '../base/AiButton.vue'
import AiMark from '../base/AiMark.vue'
import InlineValue from '../base/InlineValue.vue'
import ModelNote from '../shell/ModelNote.vue'

// Publish › Details › For agents (docs/ai, "Proposals"): what a writer sends a literary agent. A
// one-page synopsis of the whole story, ending included, and a query letter with [brackets] where
// only the writer knows (the agent's name, comparable titles, a bio). Shiro drafts both from the
// whole book; nothing is kept until the writer uses a draft. Both are kept in the book's details
// (`synopsis`, `queryLetter`) and stay editable by hand, AI on or off.
const { t } = useI18n()
const ai = useAiStore()
const pub = usePublishStore()
const shiro = useShiroStore()
const ask = useAiAsk('submission')
const draft = ref<Submission | null>(null)
const copied = ref('')

const synopsis = computed(() => (pub.info.synopsis as string | undefined) ?? '')
const letter = computed(() => (pub.info.queryLetter as string | undefined) ?? '')
const shows = computed(() => !ai.toolsOff || !!synopsis.value || !!letter.value)

async function suggest() {
  const b = shiro.book()
  if (!b) return
  const got = await ask.run((m, signal) => draftSubmission(m, b, signal))
  if (got) draft.value = got
}

async function copy(text: string) {
  await navigator.clipboard?.writeText(text).catch(() => undefined)
  copied.value = text
}
</script>

<template>
  <section v-if="shows" class="shiro-island" data-testid="publish-submission">
    <h3 class="t-section-title">{{ t('ideas.submission.title') }}</h3>
    <p class="hint">{{ t('ideas.submission.hint') }}</p>
    <div class="props">
      <div class="prop">
        <span class="prop-label">{{ t('ideas.submission.synopsis') }}</span>
        <InlineValue
          class="prose"
          multiline
          :value="synopsis"
          :label="t('ideas.submission.synopsis')"
          :placeholder="t('ideas.submission.synopsisEmpty')"
          data-testid="publish-synopsis"
          @save="pub.saveInfo({ synopsis: $event || undefined })"
        />
      </div>
      <div class="prop">
        <span class="prop-label">{{ t('ideas.submission.letter') }}</span>
        <InlineValue
          class="prose"
          multiline
          :value="letter"
          :label="t('ideas.submission.letter')"
          :placeholder="t('ideas.submission.letterEmpty')"
          data-testid="publish-query-letter"
          @save="pub.saveInfo({ queryLetter: $event || undefined })"
        />
      </div>
    </div>
    <div class="ask">
      <AiButton small :busy="ask.busy.value" data-testid="suggest-synopsis" @click="suggest">
        {{
          ask.busy.value
            ? t('ideas.submission.busy')
            : draft
              ? t('ideas.choices.again')
              : t('ideas.submission.ask')
        }}
      </AiButton>
      <ModelNote v-if="ask.failed.value === 'model'" kind="noModel" />
      <span v-else-if="ask.failed.value" class="note" role="status">{{
        t(`ideas.choices.failed.${ask.failed.value}`)
      }}</span>
    </div>
    <div v-if="draft" class="cards">
      <div class="card" data-testid="synopsis-draft">
        <div class="card-head">
          <AiMark :size="14" />
          <b class="shiro-group-label">{{ t('ideas.submission.synopsis') }}</b>
          <span class="spacer" />
          <button type="button" class="link" @click="copy(draft.synopsis)">
            {{ copied === draft.synopsis ? t('publish.blurb.copied') : t('publish.blurb.copy') }}
          </button>
          <button
            v-if="synopsis !== draft.synopsis"
            type="button"
            class="shiro-button"
            data-testid="use-synopsis"
            @click="pub.saveInfo({ synopsis: draft.synopsis })"
          >
            {{ t('ideas.choices.use') }}
          </button>
          <span v-else class="used">{{ t('publish.blurb.used') }}</span>
        </div>
        <p class="text">{{ draft.synopsis }}</p>
      </div>
      <div v-if="draft.letter" class="card" data-testid="letter-draft">
        <div class="card-head">
          <AiMark :size="14" />
          <b class="shiro-group-label">{{ t('ideas.submission.letter') }}</b>
          <span class="spacer" />
          <button type="button" class="link" @click="copy(draft.letter)">
            {{ copied === draft.letter ? t('publish.blurb.copied') : t('publish.blurb.copy') }}
          </button>
          <button
            v-if="letter !== draft.letter"
            type="button"
            class="shiro-button"
            data-testid="use-letter"
            @click="pub.saveInfo({ queryLetter: draft.letter })"
          >
            {{ t('ideas.choices.use') }}
          </button>
          <span v-else class="used">{{ t('publish.blurb.used') }}</span>
        </div>
        <p class="small">{{ t('ideas.submission.letterHint') }}</p>
        <p class="text">{{ draft.letter }}</p>
      </div>
    </div>
  </section>
</template>

<style scoped src="./publish.css"></style>
<style scoped>
.hint,
.small,
.note {
  margin: 0 0 10px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.ask {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}
.ask .note {
  margin: 0;
}
.cards {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: 14px;
}
.card {
  padding: 2px 0 2px 12px;
  border-left: 2px solid var(--ai);
}
.card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 6px;
}
.spacer {
  flex: 1;
}
.text {
  margin: 0;
  white-space: pre-wrap;
  font: var(--type-ui-body);
  color: var(--ink);
}
.link {
  border: 0;
  background: none;
  padding: 0;
  color: var(--ink-muted);
  font: var(--type-ui-meta);
  cursor: pointer;
}
.link:hover {
  color: var(--ink);
}
.used {
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
</style>
