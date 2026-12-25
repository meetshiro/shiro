/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Shiro Cloud's API, for local development against your own server. */
  readonly VITE_SHIRO_API?: string
  readonly VITE_SHIRO_SYNC?: string
  /** `off` hides the Carnet for now (packages/ui/src/flags.ts). */
  readonly VITE_SHIRO_CARNET?: string
}
