import { mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it } from 'vitest'
import { BackendKey } from '../src/backend/types'
import { MemoryBackend } from '../src/backend/memory'
import UiNodeView from '../src/components/plugins/UiNodeView.vue'
import { createShiroI18n } from '../src/i18n'

const PROJECT = {
  '.shiro/project.json': JSON.stringify({ id: 'p1', title: 'Salt', language: 'en', schema: 1 }),
  'Manuscript/01 Arrival/01 The Harbour.md': '---\nid: s1\n---\nMara reached the harbour.\n',
}

/** A node of a panel that a plugin's script draws, shown as the app shows it. */
function show(node: { type: 'image' | 'video'; url: string; alt: string }) {
  return mount(UiNodeView, {
    props: { node, run: () => {} },
    global: {
      plugins: [createPinia(), createShiroI18n('en')],
      provide: { [BackendKey as symbol]: new MemoryBackend({ p1: PROJECT }) },
    },
  })
}

describe('a panel drawn by a plugin', () => {
  it('never makes the app ask for a picture or a clip at a web address', () => {
    // A plugin without the network permission: the address would carry the scene out.
    const url = 'https://example.com/c.gif?d=Mara%20reached%20the%20harbour'
    expect(show({ type: 'image', url, alt: '' }).find('img').attributes('src') ?? '').toBe('')
    expect(show({ type: 'video', url, alt: '' }).find('video').attributes('src') ?? '').toBe('')
  })

  it('shows a picture the plugin holds itself', () => {
    const url = 'data:image/png;base64,iVBORw0KGgo='
    expect(show({ type: 'image', url, alt: 'A map' }).find('img').attributes('src')).toBe(url)
    expect(show({ type: 'image', url: 'blob:x', alt: '' }).find('img').attributes('src')).toBe(
      'blob:x',
    )
  })
})
