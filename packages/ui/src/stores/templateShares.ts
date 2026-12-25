import type { Template, TemplateShareLink, TemplateSharePreview } from '@shiro/core'
import {
  checkTemplateShare,
  nextSharedVersion,
  templateSharePackage,
  type TemplateShareProblem,
} from '@shiro/sdk'
import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { useBackend } from '../backend/types'
import { usePluginsStore } from './plugins'

/** How a share ended: the link, or why the template was refused (checked before it is sent). */
export type ShareResult =
  { ok: true; link: TemplateShareLink } | { ok: false; problems: TemplateShareProblem[] }

/** The token of a share link, from the link itself (`…/t/<token>`) or the token alone. */
export function shareToken(text: string): string | null {
  const s = text.trim()
  const m = /\/t\/([A-Za-z0-9_-]{16,})\/?(?:[?#].*)?$/.exec(s) ?? /^([A-Za-z0-9_-]{16,})$/.exec(s)
  return m ? m[1]! : null
}

/**
 * Sharing a template by link (docs/templates/README.md, “Sharing by link”), signed in: Share link
 * publishes the template's plugin as an unlisted gallery listing, Update shared template a new
 * version at the same link, one version on (4.9), and Stop sharing removes it. The writer's links
 * come from Shiro Cloud, so every device knows which templates are shared. Cloud checks the
 * template again: the check here only says why before anything is sent.
 */
export const useTemplateSharesStore = defineStore('templateShares', () => {
  const cloud = useBackend().cloud ?? null
  const plugins = usePluginsStore()
  const signedIn = computed(() => !!cloud?.state.account && !!cloud.reachable)
  const links = ref<TemplateShareLink[]>([])
  const busy = ref(false)

  async function load() {
    if (!signedIn.value) return void (links.value = [])
    try {
      links.value = await cloud!.api.templateShares()
    } catch {
      // Offline: the links stay as they were.
    }
  }
  watch(signedIn, () => void load(), { immediate: true })

  const packageOf = (kind: Template['kind'], id: string) =>
    templateSharePackage(plugins.myTemplatePlugins, kind, id)
  /** The link a template of the writer's is shared at, or null. */
  function linkOf(kind: Template['kind'], id: string): TemplateShareLink | null {
    const pkg = packageOf(kind, id)
    return (pkg && links.value.find((l) => l.pluginId === pkg.manifest.id)) || null
  }
  const keep = (link: TemplateShareLink) =>
    (links.value = [...links.value.filter((l) => l.token !== link.token), link])

  async function run(fn: () => Promise<ShareResult>): Promise<ShareResult> {
    busy.value = true
    try {
      return await fn()
    } finally {
      busy.value = false
    }
  }

  /** Share link: the template's plugin as an unlisted listing, and its link. */
  const share = (kind: Template['kind'], id: string) =>
    run(async () => {
      const pkg = packageOf(kind, id)
      const checked = pkg ? checkTemplateShare(pkg) : null
      if (!pkg || !checked) return { ok: false, problems: [{ code: 'no-template' }] }
      if (!checked.ok) return checked
      const link = await cloud!.api.shareTemplate({
        manifest: { ...pkg.manifest },
        files: pkg.files,
      })
      keep(link)
      return { ok: true, link }
    })

  /**
   * Update shared template: one version past the one shared, at the same link. A book template's
   * own plugin in My library takes the new version too, as Save project as template does (4.9).
   */
  const update = (kind: Template['kind'], id: string) =>
    run(async () => {
      const was = linkOf(kind, id)
      const pkg = packageOf(kind, id)
      if (!was || !pkg) return { ok: false, problems: [{ code: 'no-template' }] }
      const next = nextSharedVersion(pkg, was.listing.semver)
      const checked = checkTemplateShare(next)
      if (!checked.ok) return checked
      if (kind === 'book') await plugins.changeTemplates({ put: [next], remove: [] })
      const link = await cloud!.api.updateTemplateShare(was.token, {
        manifest: { ...next.manifest },
        files: next.files,
      })
      keep(link)
      return { ok: true, link }
    })

  /** Stop sharing: the listing goes and the link finds nothing; books made from it keep theirs. */
  async function stop(kind: Template['kind'], id: string) {
    const was = linkOf(kind, id)
    if (!was) return
    busy.value = true
    try {
      await cloud!.api.stopTemplateShare(was.token)
      links.value = links.value.filter((l) => l.token !== was.token)
    } finally {
      busy.value = false
    }
  }

  /** What a link gives, with no account: the preview, and the template's plugin to take. */
  function preview(token: string): Promise<TemplateSharePreview> {
    if (!cloud) return Promise.reject(new Error('offline'))
    return cloud.api.templateShare(token)
  }

  return { links, busy, signedIn, load, linkOf, share, update, stop, preview }
})
