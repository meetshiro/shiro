import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import SecretInput from '../src/components/SecretInput.vue'
import EncryptionDialogs from '../src/components/encryption/EncryptionDialogs.vue'
import { createShiroI18n } from '../src/i18n'
import { useEncryptionStore } from '../src/stores/encryption'

// A password or passphrase can be shown to check what was typed. Setting up encryption asks for
// the recovery code back on a step of its own, once the code is no longer on screen.

const mounted: VueWrapper[] = []
afterEach(() => {
  for (const w of mounted.splice(0)) w.unmount()
  document.body.innerHTML = ''
})

describe('SecretInput', () => {
  function field(props: Record<string, unknown> = {}) {
    const value = ref('')
    const w = mount(
      defineComponent(
        () => () =>
          h(SecretInput, {
            modelValue: value.value,
            'onUpdate:modelValue': (v: string) => (value.value = v),
            'data-testid': 'pw',
            autocomplete: 'new-password',
            ...props,
          }),
      ),
      { global: { plugins: [createShiroI18n('en')] }, attachTo: document.body },
    )
    mounted.push(w)
    return w
  }

  it('hides what is typed until the eye is pressed, and hides it again once emptied', async () => {
    const w = field({ passphrase: true })
    const input = w.get('[data-testid="pw"]')
    expect(input.attributes('type')).toBe('password')
    expect(input.attributes('autocomplete')).toBe('new-password')
    await input.setValue('heron over the still pond')
    const eye = w.get('[data-testid="secret-show"]')
    expect(eye.attributes('aria-label')).toBe('Show passphrase')
    await eye.trigger('click')
    expect(input.attributes('type')).toBe('text')
    expect(eye.attributes('aria-pressed')).toBe('true')
    expect(eye.attributes('aria-label')).toBe('Hide passphrase')
    await input.setValue('')
    expect(input.attributes('type')).toBe('password')
  })

  it('shows a recovery code in the clear, with no eye', () => {
    const w = field({ code: true })
    expect(w.get('[data-testid="pw"]').attributes('type')).toBe('text')
    expect(w.find('[data-testid="secret-show"]').exists()).toBe(false)
  })
})

describe('setting up encryption', () => {
  const CODE = 'KHB0-JSTB-865K-403E-0AN9-EG5X'

  async function dialog() {
    const pinia = createPinia()
    setActivePinia(pinia)
    const w = mount(EncryptionDialogs, {
      global: {
        plugins: [pinia, createShiroI18n('en')],
        provide: { [BackendKey as symbol]: new MemoryBackend() },
      },
      attachTo: document.body,
    })
    mounted.push(w)
    const encryption = useEncryptionStore()
    const finish = vi.fn(async () => {})
    encryption.begin = vi.fn(async () => ({ code: CODE, finish })) as never
    encryption.dialog = 'setup'
    await flushPromises()
    return { finish }
  }
  const $ = <T extends Element = HTMLInputElement>(id: string) =>
    document.querySelector<T>(`[data-testid="${id}"]`)
  async function type(id: string, text: string) {
    const el = $(id)!
    el.value = text
    el.dispatchEvent(new Event('input'))
    await flushPromises()
  }
  async function click(id: string) {
    $<HTMLButtonElement>(id)!.click()
    await flushPromises()
  }

  it('asks for the whole code back once it is off screen, and only then turns on', async () => {
    const { finish } = await dialog()
    await click('encryption-continue')
    await type('encryption-passphrase', 'heron over the still pond at dusk')
    await type('encryption-passphrase-again', 'heron over the still pond at dusk')
    await click('encryption-continue')
    expect($('encryption-code')?.textContent).toBe(CODE)
    expect($('encryption-code-check')).toBeNull()

    await click('encryption-continue')
    expect($('encryption-code')).toBeNull()
    expect(document.body.textContent).toContain('Step 4 of 4')
    const done = $<HTMLButtonElement>('encryption-finish')!

    await type('encryption-code-check', 'EG5X')
    expect(done.disabled).toBe(true)
    await type('encryption-code-check', 'KHB0-JSTB-865K-403E-0AN9-EG5Y')
    expect(done.disabled).toBe(true)
    expect(document.body.textContent).toContain('That is not the code.')

    // Lower case, spaces and an O for the zero, as a copy written by hand may have them.
    await type('encryption-code-check', 'khbo jstb 865k 403e 0an9 eg5x')
    expect(done.disabled).toBe(false)
    await click('encryption-finish')
    expect(finish).toHaveBeenCalledOnce()
  })
})
