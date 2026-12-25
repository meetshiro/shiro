import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { useTyped } from '../src/composables/useTyped'

// A field bound to a stored value, in a component that re-renders for something else (`tick`), as
// the scene panel does while Shiro reads the scene.
function field(held: boolean) {
  const stored = ref('Dawn')
  const tick = ref(0)
  let resolve = () => {}
  const Field = defineComponent(() => {
    const typed = useTyped()
    return () =>
      h('div', { 'data-tick': tick.value }, [
        h('input', {
          value: held ? typed.held('t', stored.value) : stored.value,
          onInput: (e: Event) => typed.typing('t', e),
          onChange: (e: Event) =>
            typed.keep(
              't',
              () =>
                new Promise<void>((r) => {
                  resolve = () => {
                    stored.value = (e.target as HTMLInputElement).value
                    r()
                  }
                }),
            ),
          onBlur: () => typed.left('t'),
        }),
      ])
  })
  return { wrapper: mount(Field), tick, stored, save: () => resolve() }
}

describe('useTyped', () => {
  it('a re-render while typing puts the stored value back over a plain bound field', async () => {
    const { wrapper, tick } = field(false)
    await wrapper.find('input').setValue('Dusk')
    tick.value++
    await nextTick()
    expect(wrapper.find('input').element.value).toBe('Dawn')
  })

  it('keeps what is typed through a re-render, and through a save until it lands', async () => {
    const { wrapper, tick, stored, save } = field(true)
    const input = wrapper.find('input')
    await input.setValue('Dusk') // input, then change: the save is under way
    tick.value++
    await nextTick()
    expect(input.element.value).toBe('Dusk')
    await input.trigger('blur')
    tick.value++
    await nextTick()
    expect(input.element.value).toBe('Dusk')
    save()
    await new Promise((r) => setTimeout(r))
    expect(stored.value).toBe('Dusk')
    expect(input.element.value).toBe('Dusk')
  })

  it('shows the stored value again once a field is left unchanged', async () => {
    const { wrapper, stored } = field(true)
    const input = wrapper.find('input')
    input.element.value = 'Du'
    await input.trigger('input')
    await input.trigger('blur')
    stored.value = 'Noon'
    await nextTick()
    expect(input.element.value).toBe('Noon')
  })
})
