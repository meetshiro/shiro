<script setup lang="ts">
import { Download, Printer } from 'lucide-vue-next'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useBackend } from '../../backend/types'
import { useAccountStore } from '../../stores/account'

// The recovery codes, shown once (pick 6B of the account security redesign): a slip of ruled paper
// torn at the foot, headed "Shiro · recovery codes" with the account and the day, the way the file
// and the printed page read too. Download, Print and Copy each count as saving them, as does the
// box "I've saved them"; Done waits for one of the four, so the codes are not clicked past.
const props = defineProps<{ codes: string[] }>()
const emit = defineEmits<{ done: [] }>()
const { t, d } = useI18n()
const account = useAccountStore()
const backend = useBackend()

const saved = ref(false)
const copied = ref(false)
const email = computed(() => account.account?.email ?? '')
const today = d(new Date(), 'day')

/** The slip as text: what the file holds, and what Copy puts on the clipboard. */
function asText() {
  return [
    `${t('settings.account.twoStep.slipHead')} · ${email.value}`,
    today,
    '',
    ...props.codes,
    '',
    t('settings.account.twoStep.codesHint'),
    '',
  ].join('\n')
}

async function download() {
  const name = 'shiro-recovery-codes.txt'
  const data = new TextEncoder().encode(asText())
  try {
    if (backend.saveFile) {
      if ((await backend.saveFile(name, data)) === null) return
    } else {
      const url = URL.createObjectURL(new Blob([new Uint8Array(data)], { type: 'text/plain' }))
      const a = document.createElement('a')
      a.href = url
      a.download = name
      document.body.append(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10000)
    }
    saved.value = true
  } catch {
    // Not saved: the codes are still on the slip, to copy or print.
  }
}

const esc = (s: string) =>
  s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** The slip on a page of its own, printed from a frame nobody sees. */
function print() {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0'
  document.body.append(frame)
  const doc = frame.contentDocument
  if (!doc) return frame.remove()
  doc.open()
  doc.write(`<!doctype html><meta charset="utf-8"><title>${esc(t('settings.account.twoStep.slipHead'))}</title>
<style>body{font:14px/1.6 Georgia,serif;margin:48px;color:black}h1{font:italic 20px Georgia,serif;margin:0}
p{margin:4px 0 20px;color:dimgray}ol{columns:2;font:16px/2 ui-monospace,Menlo,monospace;padding-left:24px}</style>
<h1>${esc(t('settings.account.twoStep.slipHead'))}</h1><p>${esc(email.value)} · ${esc(today)}</p>
<ol>${props.codes.map((c) => `<li>${esc(c)}</li>`).join('')}</ol><p>${esc(t('settings.account.twoStep.codesHint'))}</p>`)
  doc.close()
  try {
    frame.contentWindow?.focus()
    frame.contentWindow?.print()
    saved.value = true
  } catch {
    // No printer here: the codes are still on the slip.
  } finally {
    setTimeout(() => frame.remove(), 1000)
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText(props.codes.join('\n'))
    copied.value = true
    saved.value = true
  } catch {
    // No clipboard: the codes are on the slip to copy by hand.
  }
}
</script>

<template>
  <div class="recovery" data-testid="two-step-codes">
    <p class="shiro-dialog-text">{{ t('settings.account.twoStep.codesHint') }}</p>
    <div class="slip">
      <div class="slip-head">
        <span>{{ t('settings.account.twoStep.slipHead') }}</span>
        <span>{{ today }}</span>
      </div>
      <ol class="codes">
        <li v-for="c in codes" :key="c">{{ c }}</li>
      </ol>
    </div>
    <div class="saves">
      <button type="button" class="action" data-testid="two-step-download" @click="download">
        <Download :size="15" aria-hidden="true" />{{ t('settings.account.twoStep.download') }}
      </button>
      <!-- A phone's webview cannot print: the file's share sheet does. -->
      <button
        v-if="!backend.store"
        type="button"
        class="action"
        data-testid="two-step-print"
        @click="print"
      >
        <Printer :size="15" aria-hidden="true" />{{ t('settings.account.twoStep.print') }}
      </button>
      <button type="button" class="action" data-testid="two-step-copy" @click="copy">
        {{ copied ? t('settings.account.twoStep.copied') : t('settings.account.twoStep.copy') }}
      </button>
    </div>
    <div class="shiro-dialog-actions">
      <label class="saved">
        <input v-model="saved" type="checkbox" data-testid="two-step-saved-box" />
        {{ t('settings.account.twoStep.saved') }}
      </label>
      <button
        type="button"
        class="shiro-button primary"
        :disabled="!saved"
        data-testid="two-step-saved"
        @click="emit('done')"
      >
        {{ t('settings.account.twoStep.done') }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.recovery {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
/* A leaf of ruled paper, torn at the foot: the sheet warmed a little, in every theme. */
.slip {
  --slip: color-mix(in srgb, var(--highlight-check) 16%, var(--lift));
  --slip-rule: color-mix(in srgb, var(--ink) 10%, transparent);
  position: relative;
  margin-bottom: 8px;
  padding: 14px 18px 22px;
  border-radius: 4px 4px 0 0;
  background:
    repeating-linear-gradient(transparent 0 25px, var(--slip-rule) 25px 26px) 0 36px / 100%
      calc(100% - 36px) no-repeat,
    var(--slip);
  color: var(--ink);
  box-shadow:
    0 0 0 1px var(--edge),
    0 6px 18px rgba(0, 0, 0, 0.08);
}
.slip::after {
  content: '';
  position: absolute;
  left: 0;
  right: 0;
  bottom: -7px;
  height: 8px;
  background:
    linear-gradient(-45deg, transparent 5px, var(--slip) 0) 0 0 / 10px 8px repeat-x,
    linear-gradient(45deg, transparent 5px, var(--slip) 0) 0 0 / 10px 8px repeat-x;
}
.slip-head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: 4px;
  font: italic 15px/22px var(--font-serif);
  opacity: 0.8;
}
.codes {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0 var(--space-5);
  margin: 0;
  padding: 0;
  list-style: none;
  font: 15px/26px var(--font-mono);
  font-variant-numeric: tabular-nums;
  user-select: all;
}
.saves {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.shiro-dialog-actions {
  align-items: center;
  margin-top: 0;
}
.saved {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin-right: auto;
  font: var(--type-ui-body);
  color: var(--ink-muted);
}
</style>
