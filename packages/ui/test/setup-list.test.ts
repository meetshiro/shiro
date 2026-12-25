import type { SetupQuestion } from '@shiro/core'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { createApp, nextTick } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import SetupList from '../src/components/home/SetupList.vue'
import { createShiroI18n } from '../src/i18n'
import { useSetupCommentsStore } from '../src/stores/setupComments'

// A list answer on With AI's sheet: a comment on a row goes by the row's place in the answer,
// which keeps no empty rows, and a row Shiro is writing again is held as it is until it lands.

const q: SetupQuestion = {
  id: 'parts',
  type: 'list',
  question: 'Its parts',
  into: 'synopsis',
  default: '',
  choices: [],
}

function open(
  value: string,
  busy: 'all' | 'more' | number | null = null,
  more: { aside?: string[]; extras?: string[]; busyText?: string } = {},
) {
  const pinia = createPinia()
  const backend = new MemoryBackend({})
  const app = createApp({}).use(pinia).provide(BackendKey, backend)
  const comments = app.runWithContext(() => useSetupCommentsStore(pinia))
  comments.answer = async () => null
  const w = mount(SetupList, {
    props: {
      q,
      labelledby: 'l',
      testid: 'list',
      shiro: true,
      busy,
      busyText: more.busyText ?? null,
      modelValue: value,
      'onUpdate:modelValue': (v: string) => void w.setProps({ modelValue: v }),
      aside: more.aside ?? [],
      'onUpdate:aside': (v: string[]) => void w.setProps({ aside: v }),
      extras: more.extras ?? [],
      'onUpdate:extras': (v: string[]) => void w.setProps({ extras: v }),
    },
    global: { plugins: [pinia, createShiroI18n('en')], provide: { [BackendKey]: backend } },
  })
  return { w, comments }
}

describe('SetupList on With AI', () => {
  it('names a row by its place in the answer when an empty row stands above it', async () => {
    const { w, comments } = open('One\nTwo')
    // Enter at the end of the first row's line: an empty row under it, not yet in the answer.
    await w.findAll('[data-testid="list-line"]')[0]!.trigger('keydown', { key: 'Enter' })
    const rows = w.findAll('[data-testid="list-row"]')
    expect(rows).toHaveLength(3)
    expect(rows[1]!.attributes('data-comment-at')).toBeUndefined()
    expect(rows[2]!.attributes('data-comment-at')).toBe('q:parts:1')
    expect(rows[1]!.find('[data-testid="list-comment"]').exists()).toBe(false)
    await rows[2]!.find('[data-testid="list-comment"]').trigger('click')
    expect(comments.draft).toEqual({ kind: 'question', q: 'parts', row: 1, text: 'Two' })
  })

  it('holds the row Shiro writes again, and only it', async () => {
    const { w } = open('One\nTwo\nThree', 1)
    const rows = w.findAll('[data-testid="list-row"]')
    expect(rows[1]!.classes()).toContain('asking')
    expect(rows[1]!.attributes('aria-busy')).toBe('true')
    expect(rows[1]!.find('[data-testid="list-name"]').attributes('readonly')).toBeDefined()
    expect(rows[1]!.find('[data-testid="list-remove"]').attributes('disabled')).toBeDefined()
    // Alt+↓ on it does not move it.
    await rows[1]!
      .find('[data-testid="list-name"]')
      .trigger('keydown', { key: 'ArrowDown', altKey: true })
    expect(w.props('modelValue')).toBe('One\nTwo\nThree')
    // The others stay the writer's to change.
    expect(rows[2]!.find('[data-testid="list-name"]').attributes('readonly')).toBeUndefined()
    const other = rows[2]!.find('[data-testid="list-name"]')
    ;(other.element as HTMLInputElement).value = 'Three, changed'
    await other.trigger('input')
    await nextTick()
    expect(w.props('modelValue')).toBe('One\nTwo\nThree, changed')
  })

  it('keeps a comment on its row, and holds that row, once the rows have moved', async () => {
    const { w, comments } = open('Three\nOne\nTwo', 2, { busyText: 'Three' })
    comments.start({ kind: 'question', q: 'parts', row: 2, text: 'Three' })
    await comments.send('Darker', 'Me')
    await nextTick()
    const rows = w.findAll('[data-testid="list-row"]')
    // "Three", moved to the top, holds the thread; the row now third does not.
    expect(rows[0]!.attributes('data-comment-at')).toBe(comments.threads[0]!.key)
    expect(rows[2]!.attributes('data-comment-at')).toBe('q:parts:2')
    expect(rows[0]!.classes()).toContain('asking')
    expect(rows[2]!.classes()).not.toContain('asking')
    // The writer changes the words of another row: the thread stays where it is.
    const line = rows[1]!.find('[data-testid="list-name"]')
    ;(line.element as HTMLInputElement).value = 'One, changed'
    await line.trigger('input')
    expect(comments.threads[0]!.target).toMatchObject({ text: 'Three' })
  })

  it('takes the Enter that confirms a composed word as the input method’s, not as a new row', async () => {
    const { w } = open('One\nTwo')
    // WebKit: the Enter that ends a composition comes just after it, with key code 229.
    await w
      .findAll('[data-testid="list-line"]')[0]!
      .trigger('keydown', { key: 'Enter', keyCode: 229 })
    expect(w.findAll('[data-testid="list-row"]')).toHaveLength(2)
  })

  it('keeps the focus on the grip as Up and Down move a row, and on Add once the last row is gone', async () => {
    const { w } = open('One\nTwo\nThree')
    document.body.append(w.element)
    const grip = () => w.findAll('[data-testid="list-grip"]')
    ;(grip()[0]!.element as HTMLElement).focus()
    await grip()[0]!.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.activeElement).toBe(grip()[1]!.element)
    await grip()[1]!.trigger('keydown', { key: 'ArrowDown' })
    await nextTick()
    expect(document.activeElement).toBe(grip()[2]!.element)
    expect(w.props('modelValue')).toBe('Two\nThree\nOne')

    const one = open('Only')
    document.body.append(one.w.element)
    await one.w.get('[data-testid="list-remove"]').trigger('click')
    await nextTick()
    expect(document.activeElement).toBe(one.w.get('[data-testid="list-add"]').element)
  })

  it('holds the whole list while Shiro writes it again', () => {
    const { w } = open('One\nTwo', 'all')
    for (const r of w.findAll('[data-testid="list-name"]'))
      expect(r.attributes('readonly')).toBeDefined()
    expect(w.find('[data-testid="list-add"]').attributes('disabled')).toBeDefined()
  })

  it('keeps a row in Set aside or Shiro also sees while Shiro writes the whole list again', async () => {
    const { w } = open('One\nTwo', 'all', { aside: ['Low tide'], extras: ['High water'] })
    await w.get('[data-testid="list-aside-toggle"]').trigger('click')
    const putBack = w.get('[data-testid="list-put-back"]')
    expect(putBack.attributes('disabled')).toBeDefined()
    await putBack.trigger('click')
    const take = w.get('[data-testid="list-extra"] button')
    expect(take.attributes('disabled')).toBeDefined()
    await take.trigger('click')
    expect(w.get('[data-testid="list-aside-row"]').attributes('draggable')).toBe('false')
    expect(w.props('aside')).toEqual(['Low tide'])
    expect(w.props('extras')).toEqual(['High water'])
    expect(w.props('modelValue')).toBe('One\nTwo')
  })
})
