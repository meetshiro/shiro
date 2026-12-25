<script setup lang="ts">
import { Check, ChevronDown } from 'lucide-vue-next'
import OdometerText from './OdometerText.vue'
import {
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  SelectLabel,
  SelectPortal,
  SelectRoot,
  SelectTrigger,
  SelectViewport,
} from 'reka-ui'
import {
  Comment,
  Fragment,
  computed,
  getCurrentInstance,
  useAttrs,
  useSlots,
  type VNode,
} from 'vue'

// The one select in Shiro, in place of the operating system's. It keeps the shape of a native
// select: <option> and <optgroup> children, v-model or :value with @change. The children are read,
// never rendered, so each list is drawn by Shiro in every theme. Options are keyed by position,
// which lets a value be empty, a number or null, as in a native select. A `lead` slot draws a mark
// before each option and the chosen one (a spelling's flag, an AI Setup's icon), from its value.
defineOptions({ inheritAttrs: false })
const props = defineProps<{
  modelValue?: unknown
  value?: unknown
  disabled?: boolean
  /** Shown closed in place of the chosen option, such as the model a task follows. */
  shown?: string
  /** What the value belongs to (the scene panel's scene): moving to another rolls the chosen
   *  option to the next one (OdometerText). */
  roll?: string | null
}>()
const emit = defineEmits<{
  'update:modelValue': [value: never]
  /** The chosen value as a string, as `event.target.value` gives on a native select. */
  change: [value: string]
}>()
const attrs = useAttrs()
const slots = useSlots()

interface Option {
  /** Its position in the list, which is what the list is keyed by. */
  key: string
  value: unknown
  text: string
  disabled: boolean
}
interface Group {
  label: string | null
  options: Option[]
}

function textOf(children: unknown): string {
  if (typeof children === 'string' || typeof children === 'number') return String(children)
  if (Array.isArray(children)) return children.map((c: VNode) => textOf(c?.children ?? c)).join('')
  return ''
}
const on = (v: unknown) => v === '' || (v !== false && v != null)

function readOption(node: VNode, groupDisabled: boolean, key: number): Option {
  const p = node.props ?? {}
  const text = textOf(node.children).trim()
  return {
    key: String(key),
    value: 'value' in p ? p.value : text,
    text,
    disabled: groupDisabled || on(p.disabled),
  }
}
function read(
  nodes: VNode[] | undefined,
  groups: Group[],
  group: Group,
  off: boolean,
  count: { n: number },
) {
  for (const node of nodes ?? []) {
    if (node.type === Comment) continue
    if (node.type === Fragment) read(node.children as VNode[], groups, group, off, count)
    else if (node.type === 'option') group.options.push(readOption(node, off, count.n++))
    else if (node.type === 'optgroup') {
      const inner: Group = { label: String(node.props?.label ?? ''), options: [] }
      groups.push(inner)
      read(node.children as VNode[], groups, inner, off || on(node.props?.disabled), count)
    }
  }
}
/** Read during render, so a change in the parent's options reaches the list. */
function groups(): Group[] {
  const loose: Group = { label: null, options: [] }
  const all: Group[] = [loose]
  read(slots.default?.(), all, loose, false, { n: 0 })
  return all.filter((g) => g.options.length > 0)
}
const flat = (all: Group[]) => all.flatMap((g) => g.options)

const current = computed(() => (props.modelValue !== undefined ? props.modelValue : props.value))
// Like a native select, null, undefined and '' all match an option with an empty value.
const same = (a: unknown, b: unknown) =>
  (a ?? '') === (b ?? '') || String(a ?? '') === String(b ?? '')
function chosen() {
  return flat(groups()).find((o) => same(o.value, current.value)) ?? null
}

function pick(key: unknown) {
  const o = flat(groups()).find((x) => x.key === key)
  if (!o) return
  emit('update:modelValue', o.value as never)
  emit('change', String(o.value ?? ''))
}

/** "Gemma 4 E2B · Local": the part after the dot is a quieter second label. */
function parts(text: string): [string, string | null] {
  const at = text.lastIndexOf(' · ')
  return at < 0 ? [text, null] : [text.slice(0, at), text.slice(at + 3)]
}

// Scoped styles of the parent still reach the control, which is why a rule like `.inline` keeps working.
const scope = getCurrentInstance()?.vnode.scopeId
const triggerAttrs = computed(() => ({ ...attrs, ...(scope ? { [scope]: '' } : {}) }))
const attrClass = computed(() => attrs.class)

/** A <fieldset disabled> turns the button off for the browser; the list must not open from it either. */
function stopIfDisabled(e: PointerEvent) {
  if ((e.currentTarget as HTMLElement).matches(':disabled')) e.stopImmediatePropagation()
}

defineExpose({ options: () => flat(groups()) })
</script>

<template>
  <SelectRoot :model-value="chosen()?.key" :disabled="disabled" @update:model-value="pick($event)">
    <SelectTrigger
      v-bind="triggerAttrs"
      :class="['shiro-select', attrClass]"
      :data-value="String(chosen()?.value ?? '')"
      @pointerdown.capture="stopIfDisabled"
    >
      <span class="shiro-select-value">
        <span v-if="shown" class="shiro-select-text">{{ shown }}</span>
        <template v-else-if="chosen()">
          <span v-if="$slots.lead" class="shiro-select-lead" aria-hidden="true"
            ><slot name="lead" :value="chosen()!.value"
          /></span>
          <span class="shiro-select-text"
            ><OdometerText
              v-if="roll !== undefined"
              :text="parts(chosen()!.text)[0]"
              :scope="roll"
            /><template v-else>{{ parts(chosen()!.text)[0] }}</template></span
          >
          <template v-if="parts(chosen()!.text)[1]">
            <span class="sr-only"> · </span>
            <em class="shiro-select-meta">{{ parts(chosen()!.text)[1] }}</em>
          </template>
        </template>
      </span>
      <ChevronDown class="shiro-select-chevron" :size="14" :stroke-width="1.8" aria-hidden="true" />
    </SelectTrigger>
    <SelectPortal>
      <SelectContent
        class="shiro-menu shiro-select-menu"
        position="popper"
        align="end"
        :side-offset="6"
      >
        <SelectViewport class="shiro-select-viewport">
          <template v-for="(g, gi) in groups()" :key="gi">
            <SelectGroup>
              <SelectLabel v-if="g.label !== null" class="shiro-menu-label">{{
                g.label
              }}</SelectLabel>
              <SelectItem
                v-for="o in g.options"
                :key="o.key"
                class="shiro-select-item"
                :value="o.key"
                :disabled="o.disabled"
                :data-option="String(o.value ?? '')"
                :text-value="o.text"
              >
                <SelectItemIndicator class="shiro-select-check">
                  <Check :size="14" :stroke-width="1.8" aria-hidden="true" />
                </SelectItemIndicator>
                <span v-if="$slots.lead" class="shiro-select-lead" aria-hidden="true"
                  ><slot name="lead" :value="o.value"
                /></span>
                <SelectItemText class="shiro-select-label">
                  <span class="shiro-select-text">{{ parts(o.text)[0] }}</span>
                  <template v-if="parts(o.text)[1]">
                    <span class="sr-only"> · </span>
                    <em class="shiro-select-meta">{{ parts(o.text)[1] }}</em>
                  </template>
                </SelectItemText>
              </SelectItem>
            </SelectGroup>
          </template>
        </SelectViewport>
      </SelectContent>
    </SelectPortal>
  </SelectRoot>
</template>
