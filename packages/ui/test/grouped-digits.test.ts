import { describe, expect, it } from 'vitest'
import { digitsOf, regroup, skipSeparator } from '../src/composables/groupedDigits'

const en = (x: number) => new Intl.NumberFormat('en').format(x)
const fr = (x: number) => new Intl.NumberFormat('fr').format(x)

function field(value: string, caret = value.length) {
  const el = document.createElement('input')
  document.body.append(el)
  el.focus()
  el.value = value
  el.setSelectionRange(caret, caret)
  return el
}

describe('grouped digits', () => {
  it('groups as the writer types, in the language', () => {
    const el = field('10000')
    expect(regroup(el, en)).toBe('10000')
    expect(el.value).toBe('10,000')
    expect(el.selectionStart).toBe(6)
    const f = field('85000')
    regroup(f, fr)
    expect(f.value).toBe('85 000')
  })

  it('keeps the caret after the same digit when a separator comes or goes', () => {
    // "1,000" with a 5 typed after the 1: "15,000" and the caret after the 5.
    const el = field('15,000', 2)
    regroup(el, en)
    expect(el.value).toBe('15,000')
    expect(el.selectionStart).toBe(2)
    // "1,0000" (a 0 typed at the end of 1,000) becomes "10,000", caret at the end.
    const g = field('1,0000')
    regroup(g, en)
    expect(g.value).toBe('10,000')
    expect(g.selectionStart).toBe(6)
    // A digit typed in front: "91,000" caret after 9 → "91,000".
    const h = field('9100,000', 1)
    regroup(h, en)
    expect(h.value).toBe('9,100,000')
    expect(h.selectionStart).toBe(1)
  })

  it('drops letters, leading zeros, and holds to the most', () => {
    const el = field('0012a3')
    expect(regroup(el, en)).toBe('123')
    expect(el.value).toBe('123')
    const m = field('1234567')
    expect(regroup(m, en, 99_999)).toBe('99999')
    expect(m.value).toBe('99,999')
    expect(digitsOf('85 000 mots')).toBe('85000')
  })

  it('Backspace after a separator removes the digit before it', () => {
    const el = field('10,000', 3)
    let digits = ''
    el.addEventListener('input', () => (digits = regroup(el, en)))
    const e = new InputEvent('beforeinput', {
      inputType: 'deleteContentBackward',
      cancelable: true,
    })
    Object.defineProperty(e, 'target', { value: el })
    skipSeparator(e)
    expect(e.defaultPrevented).toBe(true)
    expect(digits).toBe('1000')
    expect(el.value).toBe('1,000')
    expect(el.selectionStart).toBe(1)
  })
})

describe('a number typed by hand', () => {
  it('is kept within the question’s bounds once the writer leaves the field', async () => {
    const { mount } = await import('@vue/test-utils')
    const { createShiroI18n } = await import('../src/i18n')
    const SetupNumber = (await import('../src/components/home/SetupNumber.vue')).default
    const q = {
      id: 'words',
      question: 'How long?',
      type: 'number',
      step: 'book',
      choices: [],
      default: '80000',
      min: 1000,
      max: 400000,
      by: 1000,
    }
    let value = '80000'
    const w = mount(SetupNumber, {
      props: {
        q: q as never,
        id: 'n',
        testid: 'n',
        modelValue: value,
        'onUpdate:modelValue': (v: string) => {
          value = v
          void w.setProps({ modelValue: v })
        },
      },
      global: { plugins: [createShiroI18n('en')] },
    })
    const input = w.get('input')
    await input.setValue('500')
    expect(value).toBe('1000')
    await input.setValue('9000000')
    expect(value).toBe('400000')
    await w.vm.$nextTick()
    expect((input.element as HTMLInputElement).value).toBe('400,000')
    // The same number kept as before: the field shows it, not what was typed.
    await input.setValue('9000001')
    expect(value).toBe('400000')
    expect((input.element as HTMLInputElement).value).toBe('400,000')
  }, 60_000)
})
