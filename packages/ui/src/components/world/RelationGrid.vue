<script setup lang="ts">
import type { GridCell } from '@shiro/core'
import { Plus } from 'lucide-vue-next'
import { useI18n } from 'vue-i18n'

// The Grid view of the relationship map (docs/world/relationship-map.md): who is what to whom,
// row by column, busiest first. An empty cell adds a relationship between the two.
const props = defineProps<{
  people: { id: string; name: string; short: string; scenes: number }[]
  grid: Map<string, Map<string, GridCell[]>>
}>()
const emit = defineEmits<{ add: [from: string, to: string]; select: [id: string] }>()
const { t } = useI18n()
const cells = (a: string, b: string) => props.grid.get(a)?.get(b) ?? []
const nameOf = (id: string) => props.people.find((p) => p.id === id)?.name ?? ''
</script>

<template>
  <div class="grid-scroll" data-testid="relation-grid">
    <table>
      <caption>
        {{
          t('world.map.grid.hint')
        }}
      </caption>
      <thead>
        <tr>
          <td class="corner" />
          <th v-for="c in people" :key="c.id" scope="col" :title="c.name">{{ c.short }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in people" :key="r.id">
          <th scope="row">
            <button type="button" class="who" @click="emit('select', r.id)">{{ r.name }}</button>
            <small>{{ r.scenes }}</small>
          </th>
          <td v-for="c in people" :key="c.id" :class="{ self: r.id === c.id }">
            <template v-if="r.id !== c.id">
              <ul v-if="cells(r.id, c.id).length">
                <li
                  v-for="x in cells(r.id, c.id)"
                  :key="`${x.edge.from}${x.edge.to}${x.edge.kind}`"
                  :class="[`l-${x.edge.line}`, { reverse: x.reverse }]"
                  :title="
                    x.reverse
                      ? t('world.map.grid.reverse', { a: r.name, b: c.name, kind: x.label })
                      : undefined
                  "
                >
                  <span v-if="x.reverse" aria-hidden="true">← </span>{{ x.label }}
                  <span v-if="x.reverse" class="sr">
                    {{ t('world.map.grid.reverse', { a: r.name, b: c.name, kind: x.label }) }}
                  </span>
                </li>
              </ul>
              <button
                v-else
                type="button"
                class="add"
                :aria-label="t('world.map.grid.add', { a: nameOf(r.id), b: nameOf(c.id) })"
                @click="emit('add', r.id, c.id)"
              >
                <Plus :size="14" aria-hidden="true" />
              </button>
            </template>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.grid-scroll {
  overflow: auto;
  max-height: 640px;
  border-radius: var(--radius-lg);
  box-shadow: inset 0 0 0 1px var(--line);
}
table {
  border-collapse: separate;
  border-spacing: 3px;
  min-width: 100%;
  font: var(--type-ui-body);
}
caption {
  caption-side: top;
  text-align: left;
  padding: 10px 8px 6px;
  font: var(--type-ui-meta);
  color: var(--ink-muted);
}
thead th,
.corner {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--sheet);
}
thead th {
  padding: 6px 4px 8px;
  font: var(--type-ui-label);
  color: var(--ink-muted);
  white-space: nowrap;
}
tbody th {
  position: sticky;
  left: 0;
  z-index: 1;
  background: var(--sheet);
  padding: 0 10px 0 4px;
  text-align: left;
  white-space: nowrap;
}
.who {
  border: 0;
  padding: 4px 0;
  background: none;
  font: var(--type-card-title);
  font-size: 16px;
  color: var(--ink);
  cursor: pointer;
}
.who:hover {
  text-decoration: underline;
}
tbody th small {
  margin-left: 6px;
  font: var(--type-ui-meta);
  color: var(--ink-faint);
}
td {
  min-width: 92px;
  height: 46px;
  padding: 0;
  border-radius: var(--radius-sm);
  background: var(--sheet-sunken);
  text-align: center;
  vertical-align: middle;
}
td.self {
  background: repeating-linear-gradient(45deg, var(--sheet-sunken) 0 6px, var(--line) 6px 12px);
}
ul {
  list-style: none;
  margin: 0;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
li {
  padding: 3px 6px;
  border-radius: var(--radius-sm);
  font: var(--type-ui-label);
  color: var(--ink);
  background: color-mix(in srgb, var(--c) 14%, var(--sheet));
  box-shadow: inset 0 -2px 0 var(--c);
}
li.reverse {
  color: var(--ink-muted);
  font-style: italic;
}
.l-kin {
  --c: var(--ink);
}
.l-love {
  --c: var(--label-plum);
}
.l-allies {
  --c: var(--label-moss);
}
.l-enemies {
  --c: var(--label-vermilion);
}
.l-groups {
  --c: var(--label-slate);
}
.l-other {
  --c: var(--ink-faint);
}
.add {
  width: 100%;
  height: 46px;
  border: 0;
  border-radius: var(--radius-sm);
  background: transparent;
  color: transparent;
  cursor: pointer;
}
.add:hover,
.add:focus-visible {
  color: var(--ai);
  box-shadow: inset 0 0 0 1.5px var(--ai);
  outline: none;
}
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
}
</style>
