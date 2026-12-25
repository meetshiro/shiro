<script setup lang="ts">
import { keyboardChart } from '@shiro/core'
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { HINDI_KEYS, useHindiTyping } from '../../composables/useHindiTyping'
import { useUiStore } from '../../stores/ui'

// How Hindi is typed: in Latin letters, or on one of the layouts a writer already knows, with the
// layout drawn for whoever is learning it. In Settings and from the text's own bar.
const ui = useUiStore()
const { t } = useI18n()
const { set } = useHindiTyping()
const name = useId()
const chart = computed(() => {
  const k = ui.editor.hindiKeys
  return k === 'inscript' || k === 'remington' || k === 'gail' ? keyboardChart(k) : null
})
/** A sign alone, with the dotted circle a mark that joins a letter stands on. */
const sign = (s: string) => (/^[\u0900-\u0903\u093a-\u094d\u0962\u0963]/u.test(s) ? `◌${s}` : s)
const keyName = (code: string) =>
  code.startsWith('Key') ? code.slice(3) : code.startsWith('Digit') ? code.slice(5) : ''
</script>

<template>
  <div class="hindi-keys" data-testid="hindi-keys">
    <div role="radiogroup" :aria-label="t('hindi.typing')" class="ways">
      <label v-for="k in HINDI_KEYS" :key="k" class="way">
        <input
          type="radio"
          :name="name"
          :value="k"
          :checked="ui.editor.hindiKeys === k"
          :data-testid="`hindi-keys-${k}`"
          @change="set(k)"
        />
        <span>
          <b>{{ t(`hindi.ways.${k}`) }}</b>
          <small>{{ t(`hindi.waysHint.${k}`) }}</small>
        </span>
      </label>
    </div>
    <figure v-if="chart" class="chart" data-testid="hindi-chart">
      <figcaption>{{ t('hindi.chart') }}</figcaption>
      <div class="scroll" tabindex="0" role="group" :aria-label="t('hindi.chart')">
        <div v-for="(row, i) in chart" :key="i" class="keys" :style="{ '--row': i }">
          <span v-for="k in row" :key="k.code" class="key">
            <i>{{ keyName(k.code) }}</i>
            <b lang="hi">{{ sign(k.shift) }}</b>
            <span lang="hi">{{ sign(k.plain) }}</span>
          </span>
        </div>
      </div>
    </figure>
  </div>
</template>

<style scoped>
.ways {
  display: grid;
  gap: 2px;
}
.way {
  display: flex;
  gap: 10px;
  align-items: baseline;
  padding: 8px 0;
  cursor: pointer;
}
.way input {
  flex: none;
  accent-color: var(--ink);
}
.way b {
  display: block;
  font: var(--type-ui-body);
  color: var(--ink);
}
.way small {
  display: block;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.chart {
  margin: 12px 0 0;
}
.chart figcaption {
  margin-bottom: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.scroll {
  overflow-x: auto;
  padding: 2px;
}
.keys {
  display: flex;
  gap: 3px;
  margin-bottom: 3px;
  padding-left: calc(var(--row) * 12px);
  width: max-content;
}
.key {
  display: grid;
  grid-template: 'n s' 1fr '. p' 1fr / auto 1fr;
  width: 38px;
  height: 42px;
  padding: 2px 4px;
  border: 1px solid var(--line-strong);
  border-radius: var(--radius-sm);
  background: var(--sheet);
  color: var(--ink);
  font: var(--type-ui-body);
  line-height: 1.2;
}
.key i {
  grid-area: n;
  font: var(--type-ui-caption);
  font-style: normal;
  font-size: 10px;
  color: var(--ink-muted);
}
.key b {
  grid-area: s;
  justify-self: end;
  font-weight: 400;
}
.key span {
  grid-area: p;
  justify-self: end;
}
</style>
