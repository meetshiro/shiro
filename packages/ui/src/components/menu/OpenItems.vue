<script setup lang="ts">
import { ArrowRight, Columns2, ExternalLink } from 'lucide-vue-next'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { besideOf, tabKey, useDeskTabs, type TabTarget } from '../../composables/useDeskTabs'
import { usePlatform } from '../../platform'
import MenuRow from './MenuRow.vue'

// The first rows of every menu of a thing that opens (docs/design, "Menus"): Open, Open in new tab
// (hinted with the click that does the same), and Open beside the text for what the pane beside the
// text can hold (a scene, a note, an entry). `open` replaces the plain Open where the place showing
// the thing opens it its own way (a card on the Board opens Write on the scene).
const props = defineProps<{
  target: TabTarget
  label?: string
  open?: () => unknown
  /** Leaves out Open beside, where it would put the thing beside itself. */
  noBeside?: boolean
}>()
const { t } = useI18n()
const desk = useDeskTabs()
const platform = usePlatform()

const key = computed(() => tabKey(props.target))
const beside = computed(() => !props.noBeside && !!besideOf(key.value))
const hint = computed(() => t('itemMenu.clickHint', { key: platform.mac ? '⌘' : 'Ctrl' }))
function openHere() {
  if (props.open) void props.open()
  else void desk.open(key.value)
}
</script>

<template>
  <MenuRow
    :icon="ArrowRight"
    :label="label ?? t('itemMenu.open')"
    data-testid="menu-open"
    @select="openHere"
  />
  <MenuRow
    :icon="ExternalLink"
    :label="t('itemMenu.openInNewTab')"
    :hint="hint"
    data-testid="menu-new-tab"
    @select="desk.open(key, { newTab: true })"
  />
  <MenuRow
    v-if="beside"
    :icon="Columns2"
    :label="t('itemMenu.openBeside')"
    data-testid="menu-beside"
    @select="desk.openBeside(key)"
  />
</template>
