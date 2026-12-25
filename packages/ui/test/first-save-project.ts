import type { Vault } from '@shiro/core'
import { computed, defineComponent, h, type Component, type Ref } from 'vue'
import { useRoute } from 'vue-router'
import { sceneFromUrl } from '../src/composables/sceneFromUrl'

/** A miniature of ProjectView: it gives Write the scene the URL names (first-save.test.ts). */
export const projectView = (vault: Vault, version: Ref<number>, write: Component) =>
  defineComponent({
    setup() {
      const route = useRoute()
      const sceneId = computed(() => {
        void version.value
        return sceneFromUrl(vault, typeof route.query.scene === 'string' ? route.query.scene : null)
      })
      return () => h(write, { sceneId: sceneId.value ?? undefined })
    },
  })
