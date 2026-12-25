/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** `off` hides the Carnet (flags.ts). */
  readonly VITE_SHIRO_CARNET?: string
}

declare module '*.vue' {
  import type { DefineComponent } from 'vue'
  const component: DefineComponent<object, object, unknown>
  export default component
}
