<script setup lang="ts">
import {
  eighthsLabel,
  sceneScriptStyle,
  scriptMinutes,
  scriptReport,
  type ScriptSceneText,
  type ScriptSetting,
} from '@shiro/core'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useWorkspaceStore } from '../../stores/workspace'

// Board › Charts › Script (docs/script, "On the Board"): what a production reads off a script before
// the script itself. Its length in pages and minutes; who speaks, in how many scenes and how much;
// where scenes are set, inside or out, and for how many pages; and the times of day. Every number
// comes from the scene headings and the cues, so it is as right as the script. A name opens the
// first scene it is in. The Board's filter keeps the scenes it matches.
const props = defineProps<{ sceneIds: string[] }>()
const emit = defineEmits<{ open: [id: string] }>()
const { t, n } = useI18n()
const workspace = useWorkspaceStore()

const report = computed(() => {
  void workspace.version
  const v = workspace.vault
  if (!v) return null
  const scenes: ScriptSceneText[] = []
  for (const id of props.sceneIds) {
    const node = v.node(id)
    const style = node ? sceneScriptStyle(node.meta, v.project, v.series) : null
    if (node && style) scenes.push({ id, body: v.bodyOf(id), style })
  }
  return scenes.length ? scriptReport(scenes) : null
})

const titleOf = (id: string) => workspace.vault?.node(id)?.title || t('write.untitled')
const settingName = (s: readonly ScriptSetting[]) =>
  s.map((x) => t(`board.script.settings.${x}`)).join(', ')
const scenesTip = (ids: readonly string[]) => ids.map(titleOf).join(' · ')

const summary = computed(() => {
  const r = report.value
  if (!r) return ''
  const pages = Math.max(1, Math.round(r.pages))
  return t('board.script.summary', {
    pages: t('board.script.pages', { n: eighthsLabel(r.eighths) }, r.eighths <= 8 ? 1 : 2),
    minutes: t('board.script.minutes', { n: n(scriptMinutes(pages), 'count') }),
    cast: t('board.script.cast', { n: r.cast.length }, r.cast.length),
    places: t('board.script.places', { n: r.places.length }, r.places.length),
  })
})
</script>

<template>
  <section class="script-report" data-testid="board-script">
    <p v-if="!report" class="muted">{{ t('board.script.none') }}</p>
    <template v-else>
      <p class="whole">{{ summary }}</p>

      <div class="scroll">
        <table class="chart" data-testid="script-cast">
          <caption class="sr-only">
            {{
              t('board.script.castTitle')
            }}
          </caption>
          <thead>
            <tr>
              <th scope="col">{{ t('board.script.castTitle') }}</th>
              <th scope="col" class="num">{{ t('board.script.scenes') }}</th>
              <th scope="col" class="num">{{ t('board.script.speeches') }}</th>
              <th scope="col" class="num">{{ t('board.script.words') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="c in report.cast" :key="c.name" :data-name="c.name">
              <th scope="row">
                <button
                  type="button"
                  class="name"
                  :title="scenesTip(c.scenes)"
                  @click="emit('open', c.scenes[0]!)"
                >
                  {{ c.name }}
                </button>
              </th>
              <td class="num">{{ n(c.scenes.length, 'count') }}</td>
              <td class="num">{{ n(c.speeches, 'count') }}</td>
              <td class="num">{{ n(c.words, 'count') }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="scroll">
        <table class="chart" data-testid="script-places">
          <caption class="sr-only">
            {{
              t('board.script.placesTitle')
            }}
          </caption>
          <thead>
            <tr>
              <th scope="col">{{ t('board.script.placesTitle') }}</th>
              <th scope="col">{{ t('board.script.setting') }}</th>
              <th scope="col" class="num">{{ t('board.script.scenes') }}</th>
              <th scope="col" class="num">{{ t('board.script.length') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in report.places" :key="p.place">
              <th scope="row">
                <button
                  type="button"
                  class="name"
                  :title="scenesTip(p.scenes)"
                  @click="emit('open', p.scenes[0]!)"
                >
                  {{ p.place }}
                </button>
              </th>
              <td class="muted">{{ settingName(p.settings) }}</td>
              <td class="num">{{ n(p.scenes.length, 'count') }}</td>
              <td class="num">{{ p.eighths ? eighthsLabel(p.eighths) : '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div v-if="report.times.length" class="scroll">
        <table class="chart narrow" data-testid="script-times">
          <caption class="sr-only">
            {{
              t('board.script.timesTitle')
            }}
          </caption>
          <thead>
            <tr>
              <th scope="col">{{ t('board.script.timesTitle') }}</th>
              <th scope="col" class="num">{{ t('board.script.scenes') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="x in report.times" :key="x.time">
              <th scope="row">
                <span :title="scenesTip(x.scenes)">{{ x.time }}</span>
              </th>
              <td class="num">{{ n(x.scenes.length, 'count') }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>

<style scoped>
.script-report {
  display: flex;
  flex-direction: column;
  gap: var(--space-5);
  min-width: 0;
  overflow: auto;
}
.whole {
  margin: 0;
  font: var(--type-ui-heading);
  color: var(--ink);
}
.muted {
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
.scroll {
  overflow-x: auto;
  max-width: 100%;
}
.chart {
  width: 100%;
  max-width: 720px;
  border-collapse: collapse;
  font: var(--type-ui-body);
  color: var(--ink);
}
.chart.narrow {
  max-width: 360px;
}
.chart th,
.chart td {
  padding: 4px 8px;
  border-bottom: 1px solid var(--line);
  text-align: left;
  vertical-align: middle;
}
.chart thead th {
  font: var(--type-ui-label);
  color: var(--ink-muted);
}
.chart tbody th {
  font-weight: normal;
}
.num {
  text-align: right !important;
  font: var(--type-mono-count);
  color: var(--ink-muted);
  white-space: nowrap;
}
.name {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  color: inherit;
  text-align: left;
  cursor: pointer;
}
.name:hover {
  text-decoration: underline;
}
</style>
