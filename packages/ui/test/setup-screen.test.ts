import type { SetupQuestion, TemplateStep } from '@shiro/core'
import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import SetupField from '../src/components/home/SetupField.vue'
import SetupMany from '../src/components/home/SetupMany.vue'
import SetupPeople from '../src/components/home/SetupPeople.vue'
import SetupScreen from '../src/components/home/SetupScreen.vue'
import { createShiroI18n } from '../src/i18n'
import { useSetupCommentsStore } from '../src/stores/setupComments'

// The setup screen as With AI shows Shiro's steps (SetupScreen.vue): one question at a time,
// every answer already given, and the last look. New project's template setup draws the same
// screen.

const steps: TemplateStep[] = [
  { id: 'book', title: 'The book', description: '' },
  { id: 'story', title: 'The story', description: '' },
  { id: 'style', title: 'How it reads', description: '' },
] as TemplateStep[]
const q = (o: Partial<SetupQuestion> & { id: string; type: SetupQuestion['type'] }) =>
  ({ question: o.id, choices: [], default: '', ...o }) as SetupQuestion
const ask: SetupQuestion[] = [
  q({
    id: 'kind',
    type: 'choice',
    step: 'book',
    into: 'kind',
    choices: [
      { id: 'fiction', label: 'Fiction' },
      { id: 'non-fiction', label: 'Non-fiction' },
    ],
    default: 'fiction',
  }),
  q({
    id: 'template',
    type: 'choice',
    step: 'book',
    into: 'template',
    choices: [
      { id: 'fiction', label: 'Horror' },
      { id: 'mystery', label: 'Mystery' },
    ],
    default: 'fiction',
  }),
  q({
    id: 'words',
    type: 'number',
    step: 'book',
    into: 'words',
    default: '80000',
    unit: 'words',
    min: 1000,
    max: 400000,
    by: 5000,
  }),
  q({
    id: 'logline',
    type: 'line',
    step: 'story',
    into: 'logline',
    default: 'A mapmaker tests a map.',
  }),
  q({
    id: 'cast',
    type: 'people',
    step: 'story',
    into: 'cast',
    default: JSON.stringify([{ name: 'Maëlle', role: 'lead', line: 'A mapmaker' }]),
  }),
  q({
    id: 'style',
    type: 'choice',
    step: 'style',
    into: 'style',
    choices: [
      { id: 'own', label: 'Shiro’s own' },
      { id: 'gothic', label: 'Gothic tide' },
    ],
    default: 'own',
  }),
]

function open(answers: Record<string, string>, step = 'book', more: Record<string, unknown> = {}) {
  const pinia = createPinia()
  const backend = new MemoryBackend({})
  const app = createApp({}).use(pinia).provide(BackendKey, backend)
  const comments = app.runWithContext(() => useSetupCommentsStore(pinia))
  comments.answer = async () => null
  const w = mount(SetupScreen, {
    attachTo: document.body,
    props: {
      steps,
      ask,
      material: 'Notes.',
      language: 'en',
      look: true,
      alone: true,
      answers,
      'onUpdate:answers': (v: Record<string, string>) => void w.setProps({ answers: v }),
      step,
      'onUpdate:step': (v: string) => void w.setProps({ step: v }),
      ...more,
    },
    global: { plugins: [pinia, createShiroI18n('en')], provide: { [BackendKey]: backend } },
  })
  const at = () => w.get('.screen').attributes('data-screen')
  return { w, at, comments }
}

/** The moment a new screen waits before it takes a pick or an Enter. */
const settle = () => vi.advanceTimersByTime(400)

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

describe('picking on a setup screen', () => {
  it('goes on when the picked answer is picked again, and a double-click never lands on the next question', async () => {
    const { w, at } = open({ kind: 'fiction', template: 'fiction' })
    settle()
    await w.get('[data-testid="setup-kind-fiction"]').trigger('click')
    expect(at()).toBe('q:template')
    // The second click of the double-click, on the card now under the pointer: nothing.
    await w.get('[data-testid="setup-template-mystery"]').trigger('click', { detail: 2 })
    expect(w.props('answers').template).toBe('fiction')
    await w.get('[data-testid="setup-template-fiction"]').trigger('click', { detail: 2 })
    expect(at()).toBe('q:template')
    // A single click is the writer's own, and counts.
    await w.get('[data-testid="setup-template-mystery"]').trigger('click', { detail: 1 })
    expect(w.props('answers').template).toBe('mystery')
    expect(at()).toBe('q:template')
  })

  it('takes no held Enter or number key, and no number key on the style cards', async () => {
    const { w, at } = open({ kind: 'fiction', template: 'fiction' })
    settle()
    const kind = w.get('[data-testid="setup-kind-fiction"]')
    await kind.trigger('keydown', { key: 'Enter', repeat: true })
    expect(at()).toBe('q:kind')
    await kind.trigger('keydown', { key: '2', repeat: true })
    expect(w.props('answers').kind).toBe('fiction')
    await kind.trigger('keydown', { key: 'Enter' })
    expect(at()).toBe('q:template')
    // Enter at once on the new screen waits too.
    await w.get('[data-testid="setup-template-fiction"]').trigger('keydown', { key: 'Enter' })
    expect(at()).toBe('q:template')

    const styles = open({ style: 'own' }, 'style')
    settle()
    await styles.w.get('[data-testid="setup-style-own"]').trigger('keydown', { key: '2' })
    expect(styles.w.props('answers').style).toBe('own')
    expect(styles.at()).toBe('q:style')
  })

  it('stays on the style step when the writer clicks back into the style they described', async () => {
    const { w, at } = open({ style: 'describe', 'style-own': 'Wry, present tense.' }, 'style')
    settle()
    await w.get('[data-testid="setup-style-describe"] input').trigger('focus')
    await nextTick()
    expect(at()).toBe('q:style')
    expect(w.props('answers').style).toBe('describe')
    expect(w.props('answers')['style-own']).toBe('Wry, present tense.')
  })
})

describe('the last look', () => {
  async function toLook() {
    const s = open({ kind: 'fiction', template: 'fiction', words: '80000', style: 'own' })
    ;(s.w.vm as unknown as { toEnd: () => void }).toEnd()
    await nextTick()
    expect(s.at()).toBe('look')
    settle()
    await s.w.get('[data-testid="setup-page-q:words:words"]').trigger('click')
    await nextTick()
    return { ...s, field: s.w.get<HTMLInputElement>('[data-edit="q:words:words"] input') }
  }

  it('keeps a length typed there within the question’s bounds', async () => {
    const { w, field } = await toLook()
    field.element.value = '7'
    await field.trigger('input')
    await field.trigger('keydown', { key: 'Enter' })
    expect(w.props('answers').words).toBe('1000')
  })

  it('reads 1.5 as one and a half, never as 15, and keeps a huge length to the most', async () => {
    const { w, field } = await toLook()
    field.element.value = '1.5'
    await field.trigger('input')
    expect(w.props('answers').words).toBe('2')
    field.element.value = '9000000'
    await field.trigger('input')
    await field.trigger('keydown', { key: 'Enter' })
    expect(w.props('answers').words).toBe('400000')
  })
})

describe('writing with an input method (Japanese, Chinese, Korean)', () => {
  it('never goes on, adds a chip or steps back on the key that confirms a word', async () => {
    const { w, at } = open({ kind: 'fiction', template: 'fiction' })
    settle()
    await w
      .get('[data-testid="setup-kind-fiction"]')
      .trigger('keydown', { key: 'Enter', keyCode: 229 })
    expect(at()).toBe('q:kind')

    const many = mount(SetupMany, {
      attachTo: document.body,
      props: {
        q: q({ id: 'asks', type: 'many', choices: [{ id: 'a', label: 'A' }] }),
        labelledby: 'l',
        testid: 'many',
        modelValue: '',
        'onUpdate:modelValue': (v: string) => void many.setProps({ modelValue: v }),
      },
      global: { plugins: [createShiroI18n('en')] },
    })
    await many.get('[data-testid="many-add"]').trigger('click')
    const field = many.get<HTMLInputElement>('[data-testid="many-new"]')
    field.element.value = '東京'
    await field.trigger('input')
    await field.trigger('keydown', { key: 'Enter', keyCode: 229 })
    await field.trigger('keydown', { key: 'Escape', keyCode: 229 })
    expect(many.find('[data-testid="many-new"]').exists()).toBe(true)
    expect(many.props('modelValue')).toBe('')
    await field.trigger('keydown', { key: 'Enter' })
    expect(many.props('modelValue')).toBe('東京')
  })
})

describe('going on or back from a field', () => {
  it('keeps a length typed and a name changed when Cmd+Enter or Back leaves the screen', async () => {
    const { w, at } = open({ kind: 'fiction', template: 'fiction' })
    settle()
    await w.get('[data-testid="setup-kind-fiction"]').trigger('keydown', { key: 'Enter' })
    settle()
    await w.get('[data-testid="setup-template-fiction"]').trigger('keydown', { key: 'Enter' })
    settle()
    expect(at()).toBe('q:words')
    const words = w.get<HTMLInputElement>('[data-testid="setup-words"]')
    words.element.focus()
    words.element.value = '90000'
    await words.trigger('input')
    await words.trigger('keydown', { key: 'Enter', metaKey: true })
    expect(w.props('answers').words).toBe('90000')
    await nextTick()
    settle()
    expect(at()).toBe('q:logline')
    ;(w.vm as unknown as { next: () => void }).next()
    await nextTick()
    expect(at()).toBe('q:cast')
    const name = w.get<HTMLInputElement>('[data-testid="setup-cast-name"]')
    name.element.focus()
    name.element.value = 'Maëlle Le Bihan'
    await name.trigger('input')
    ;(w.vm as unknown as { back: () => void }).back()
    await nextTick()
    expect(w.props('answers').cast).toContain('Maëlle Le Bihan')
  })
})

describe('changing an answer in place on the last look', () => {
  async function look(answers: Record<string, string>) {
    const s = open({
      kind: 'fiction',
      template: 'fiction',
      words: '80000',
      style: 'own',
      ...answers,
    })
    ;(s.w.vm as unknown as { toEnd: () => void }).toEnd()
    await nextTick()
    settle()
    return s
  }

  it('keeps the pills open when a press moves the focus off them, and picks the one pressed', async () => {
    const { w } = await look({})
    await w.get('[data-testid="setup-page-q:kind:kind"]').trigger('click')
    await nextTick()
    const pills = () => w.findAll('[data-edit="q:kind:kind"] [role=radio]')
    expect(pills()).toHaveLength(2)
    // WebKit: pressing the other pill moves the focus to the sheet before the click arrives.
    const sheet = document.createElement('div')
    sheet.tabIndex = -1
    document.body.append(sheet)
    await w
      .get('[data-edit="q:kind:kind"]')
      .trigger('focusout', { relatedTarget: sheet } as unknown as FocusEventInit)
    expect(pills()).toHaveLength(2)
    await pills()[1]!.trigger('click')
    expect(w.props('answers').kind).toBe('non-fiction')
  })

  it('closes the pills on a press outside them', async () => {
    const { w } = await look({})
    await w.get('[data-testid="setup-page-q:kind:kind"]').trigger('click')
    await nextTick()
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }))
    await nextTick()
    expect(w.find('[data-edit="q:kind:kind"]').exists()).toBe(false)
  })

  it('moves along the pills with the arrow keys', async () => {
    const { w } = await look({})
    await w.get('[data-testid="setup-page-q:kind:kind"]').trigger('click')
    await nextTick()
    const pills = w.findAll('[data-edit="q:kind:kind"] [role=radio]')
    ;(pills[0]!.element as HTMLElement).focus()
    await pills[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(pills[1]!.element)
  })

  it('keeps the logline’s field, and its caret, when it is emptied to be typed again', async () => {
    const { w } = await look({ logline: 'A mapmaker tests a map.' })
    await w.get('[data-testid="setup-page-q:logline:logline"]').trigger('click')
    await nextTick()
    const field = w.get<HTMLTextAreaElement>('[data-edit="q:logline:logline"] textarea')
    expect(document.activeElement).toBe(field.element)
    field.element.value = ''
    await field.trigger('input')
    await nextTick()
    expect(w.findAll('[data-edit="q:logline:logline"] textarea')).toHaveLength(1)
    expect(document.activeElement).toBe(w.get('[data-edit="q:logline:logline"] textarea').element)
  })

  it('shows an answer left empty as a line that opens it', async () => {
    const { w } = await look({ logline: '' })
    const line = w.get('[data-testid="setup-page-q:logline:logline"]')
    expect(line.text()).toBe('No answer')
    await line.trigger('click')
    await nextTick()
    expect(w.find('[data-edit="q:logline:logline"] textarea').exists()).toBe(true)
  })
})

describe('an answer Shiro writes again', () => {
  it('is held as it is until Shiro’s answer lands, as a list is', async () => {
    const { w } = open({ logline: 'A mapmaker tests a map.' }, 'story', { asking: 'logline' })
    expect(w.get('[data-testid="setup-logline"]').attributes('readonly')).toBeDefined()
    await w.setProps({ asking: null })
    expect(w.get('[data-testid="setup-logline"]').attributes('readonly')).toBeUndefined()
  })
})

describe('the questions by keyboard and screen reader', () => {
  it('gives the focus back to Add after Enter or Escape in the chip box', async () => {
    const many = mount(SetupMany, {
      attachTo: document.body,
      props: {
        q: q({ id: 'asks', type: 'many', choices: [] }),
        labelledby: 'l',
        testid: 'many',
        modelValue: '',
        'onUpdate:modelValue': (v: string) => void many.setProps({ modelValue: v }),
      },
      global: { plugins: [createShiroI18n('en')] },
    })
    for (const key of ['Enter', 'Escape']) {
      await many.get('[data-testid="many-add"]').trigger('click')
      await many.get('[data-testid="many-new"]').trigger('keydown', { key })
      await nextTick()
      expect(document.activeElement).toBe(many.get('[data-testid="many-add"]').element)
    }
  })

  it('moves along a cast card’s roles with the arrow keys', async () => {
    const people = mount(SetupPeople, {
      attachTo: document.body,
      props: {
        q: q({ id: 'cast', type: 'people' }),
        labelledby: 'l',
        testid: 'cast',
        modelValue: JSON.stringify([{ name: 'Maëlle', role: 'lead', line: '' }]),
      },
      global: { plugins: [createShiroI18n('en')] },
    })
    const roles = people.findAll('[role=radio]')
    ;(roles[0]!.element as HTMLElement).focus()
    await roles[0]!.trigger('keydown', { key: 'ArrowRight' })
    expect(document.activeElement).toBe(roles[1]!.element)
    await roles[1]!.trigger('keydown', { key: 'End' })
    expect(document.activeElement).toBe(roles[2]!.element)
  })

  it('says the Tab hint with the field', () => {
    const field = mount(SetupField, {
      props: { id: 'f', modelValue: '', placeholder: 'A widow', suggest: true, testid: 'f' },
      global: { plugins: [createShiroI18n('en')] },
    })
    const hint = field.get('#f-tab')
    expect(hint.attributes('aria-hidden')).toBeUndefined()
    expect(field.get('[data-testid="f"]').attributes('aria-describedby')).toBe('f-tab')
  })
})
