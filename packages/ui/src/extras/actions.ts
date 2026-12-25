import {
  readStyle,
  structureBeatsOf,
  TEMPLATE_DIRS,
  type BookStructure,
  type SceneStructure,
} from '@shiro/core'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useBackend } from '../backend/types'
import { DICTIONARIES } from '../dictionaries/store'
import { InstallError, type GallerySource } from '../focus/gallery'
import { useCheckoutStore } from '../stores/checkout'
import { useDictionariesStore } from '../stores/dictionaries'
import { useExtrasStore } from '../stores/extras'
import { useFocusStore } from '../stores/focus'
import { usePluginsStore } from '../stores/plugins'
import { usePublishStore } from '../stores/publish'
import { useSkillsStore } from '../stores/skills'
import { useStructuresStore } from '../stores/structures'
import { useTemplatesStore } from '../stores/templates'
import { useUiStore } from '../stores/ui'
import { useWorkspaceStore } from '../stores/workspace'
import { formatMoney } from '@shiro/core'
import { canBuy, canJoin, hasUpdate, type ExtraItem } from './catalogue'

/** One thing a card or a detail can do with an item. */
export interface ExtraAction {
  id: string
  label: string
  primary?: boolean
  /** Why it cannot be done now; the button is disabled and says so. */
  blocked?: string
  /** Done: shown as a quiet state, not a button. */
  done?: boolean
  run?: () => unknown
}

/** Where a plugin or skill goes when the writer is in a project (the existing scopes). */
export type Scope = 'project' | 'all'

/**
 * What can be done with each item in Extras, through each gallery's own install code (docs/extras):
 * focus's installer for retreats, the plugins store for plugins and their templates and structures,
 * the skills store for skills, the publish store for styles, the dictionaries store for languages.
 * Nothing here writes a second install path.
 */
export function useExtrasActions(close: () => void) {
  const { t } = useI18n()
  const router = useRouter()
  const backend = useBackend()
  const cloud = backend.cloud ?? null
  const extras = useExtrasStore()
  const workspace = useWorkspaceStore()
  const ui = useUiStore()
  const pay = useCheckoutStore()

  const busy = ref<Record<string, string>>({})
  const failed = ref<Record<string, string>>({})
  const scope = ref<Scope>('all')

  const inProject = computed(() => !!workspace.vault)
  const signedIn = computed(() => !!cloud?.state.account)
  const reachable = computed(() => !!cloud && cloud.state.online && extras.state !== 'offline')

  const source: GallerySource | null = cloud
    ? {
        collection: (id) => cloud.api.focusCollection(id),
        fileUrl: (sha) => cloud.api.focusFileUrl(sha),
      }
    : null
  /** A paid nook's files come from the signed route, for its owner only. */
  const ownedSource: GallerySource | null =
    cloud && source ? { ...source, file: (sha) => cloud.api.ownedFocusFile(sha) } : null

  // ---------------------------------------------------------------- buying once

  /** What a paid item costs in the writer's currency, as their locale writes it. */
  const priceOf = (x: ExtraItem) =>
    x.offer ? formatMoney(x.offer.prices[extras.currency], extras.currency, extras.locale) : ''
  /** Signed out, Buy opens the sign-in in place; once signed in, checkout follows. */
  const wantBuy = ref<ExtraItem | null>(null)
  /** Sent to checkout this time: when the window comes back, what they hold is read again. */
  const checkingOut = ref<ExtraItem | null>(null)

  async function checkout(x: ExtraItem) {
    if (!cloud || !x.offer || backend.store) return
    await guard(x, async () => {
      // In a browser, the tab is taken during the click: after the request it would be blocked.
      const at = pay.reserve()
      const r = await cloud.api.checkoutItem(x.offer!.sku, extras.currency).catch((e) => {
        at.drop()
        throw e
      })
      checkingOut.value = x
      // The waiting sheet reads what they hold until the item is theirs, then says so.
      pay.start(
        {
          kind: 'item',
          name: x.title,
          url: r.url,
          check: async () => {
            await extras.loadOwned()
            if (!extras.owned.includes(x.offer!.sku)) return null
            const installing = cameBack()
            const nook = x.kind === 'retreat'
            return {
              kind: 'item',
              name: x.title,
              nook,
              action: nook
                ? { label: t('pay.item.step'), run: () => installing.then(() => stepIn(x)) }
                : undefined,
            }
          },
        },
        at,
      )
    })
  }
  /** A nook just bought: picked, and in a book, focus mode opens in it. */
  function stepIn(x: ExtraItem) {
    const focus = useFocusStore()
    const rec = focus.installed.find((i) => i.rec.id === x.id || i.rec.listing === x.listing?.id)
    if (!rec) return
    focus.pickCollection(rec.rec.id)
    close()
    if (inProject.value) ui.setFocus(true)
  }
  watch(signedIn, (yes) => {
    const x = wantBuy.value
    if (!yes || !x) return
    wantBuy.value = null
    void extras.loadOwned().then(() => {
      if (!extras.owned.includes(x.offer!.sku)) void checkout(x)
    })
  })
  async function cameBack() {
    const x = checkingOut.value
    if (!x?.offer) return
    await extras.loadOwned()
    // The window's return and the waiting sheet may both ask: the first one installs.
    if (!extras.owned.includes(x.offer.sku) || checkingOut.value !== x) return
    checkingOut.value = null
    // A plugin goes into the library, now that Cloud will hand it over.
    if (x.kind !== 'retreat') {
      await pluginGet(x).run?.()
      return
    }
    // Bought: the rest of the nook comes down now, from the owners' route.
    const focus = useFocusStore()
    if (ownedSource && x.listing)
      await guard(x, () =>
        focus.install(ownedSource, x.listing!, (done, of) => {
          busy.value = { ...busy.value, [x.key]: t('focus.gallery.progress', { done, of }) }
        }),
      )
  }
  onMounted(() => window.addEventListener('focus', cameBack))
  onBeforeUnmount(() => window.removeEventListener('focus', cameBack))

  async function guard(x: ExtraItem, f: () => Promise<unknown>, starting?: string) {
    if (busy.value[x.key]) return
    failed.value = { ...failed.value, [x.key]: '' }
    busy.value = { ...busy.value, [x.key]: starting ?? t('extras.working') }
    try {
      await f()
    } catch (e) {
      failed.value = {
        ...failed.value,
        [x.key]:
          e instanceof InstallError
            ? t(`focus.gallery.failed.${e.reason}`)
            : t('extras.failed', { error: e instanceof Error ? e.message : String(e) }),
      }
    } finally {
      const next = { ...busy.value }
      delete next[x.key]
      busy.value = next
    }
  }

  // ---------------------------------------------------------------- each kind

  function retreat(x: ExtraItem): ExtraAction[] {
    const focus = useFocusStore()
    const rec = focus.installed.find((i) => i.rec.id === x.id || i.rec.listing === x.listing?.id)
    const id = rec?.rec.id ?? (x.installed ? x.id : null)
    // A paid nook the writer does not hold: only its free part comes down.
    const freeOnly = x.offer && !x.owned ? x.offer.freePaths : undefined
    const get = (label: string, actionId = 'get'): ExtraAction => ({
      id: actionId,
      label,
      primary: true,
      blocked: !reachable.value ? t('extras.offlineAction') : undefined,
      run: () =>
        guard(x, async () => {
          const src = x.offer && x.owned ? ownedSource : source
          if (!src || !x.listing) return
          await focus.install(
            src,
            x.listing,
            (done, of) => {
              busy.value = { ...busy.value, [x.key]: t('focus.gallery.progress', { done, of }) }
            },
            freeOnly,
          )
          if (signedIn.value) void cloud!.api.countFocusInstall(x.listing.id).catch(() => {})
        }),
    })
    const buy = buyAction(x)
    // Nothing of it is free: buying is the only way in.
    if (!id && x.offer && !x.owned && !x.offer.freePart) return buy
    if (!id) {
      const first = get(freeOnly ? t('extras.getFree') : t('extras.get'))
      return [...buy, buy.length ? { ...first, primary: false } : first]
    }
    const out: ExtraAction[] = [...buy]
    if (x.offer && x.owned && x.partial) out.push(get(t('extras.getRest'), 'get-rest'))
    const current = focus.collection?.id === id
    if (inProject.value)
      out.push({
        id: 'use-now',
        label: t('extras.useNow'),
        primary: !buy.length,
        run: () => {
          focus.pickCollection(id)
          close()
          ui.setFocus(true)
        },
      })
    else
      out.push(
        current
          ? { id: 'use', label: t('extras.inUse'), done: true }
          : {
              id: 'use',
              label: t('extras.use'),
              primary: !buy.length,
              run: () => focus.pickCollection(id),
            },
      )
    if (hasUpdate(x)) out.push(get(t('extras.update')))
    if (!x.builtIn)
      out.push({
        id: 'remove',
        label: t('extras.remove'),
        run: () => guard(x, () => focus.remove(id)),
      })
    return out
  }

  /**
   * Buy, for an item sold once that the writer does not hold; See plans, for one Shiro Cloud
   * plans include. Never on a phone store build (D10).
   */
  function buyAction(x: ExtraItem): ExtraAction[] {
    if (canJoin(x, !!backend.store))
      return [
        {
          id: 'plans',
          label: t('extras.seePlans'),
          primary: true,
          run: () => {
            close()
            ui.plans = {}
          },
        },
      ]
    if (!canBuy(x, !!backend.store)) return []
    if (!signedIn.value)
      return [
        {
          id: 'buy',
          label: t('extras.buy', { price: priceOf(x) }),
          primary: true,
          run: () => {
            wantBuy.value = x
          },
        },
      ]
    return [
      {
        id: 'buy',
        label: t('extras.buy', { price: priceOf(x) }),
        primary: true,
        blocked: !reachable.value ? t('extras.offlineAction') : undefined,
        run: () => checkout(x),
      },
    ]
  }

  function template(x: ExtraItem): ExtraAction[] {
    if (!x.installed) return [pluginGet(x)]
    const tpl = useTemplatesStore()
    const [kind, ...rest] = x.id.split(':')
    const id = rest.join(':')
    if (kind === 'book')
      return [
        {
          id: 'start',
          label: t('extras.startProject'),
          primary: true,
          run: () => {
            close()
            void router.push({ name: 'home', query: { do: 'new-project', template: id } })
          },
        },
      ]
    if (!inProject.value) return [{ id: 'open', label: t('extras.openProjectFirst'), done: true }]
    const here = tpl.available.find((a) => a.kind === kind && a.id === id)
    if (here?.where === 'own') return [{ id: 'in', label: t('extras.inThisProject'), done: true }]
    return [
      {
        id: 'use',
        label: t('extras.useInProject'),
        primary: true,
        run: () =>
          guard(x, async () => {
            const fs = workspace.vault?.fs
            const src = tpl.available.find((a) => a.kind === kind && a.id === id)
            if (!fs || !src || src.kind === 'book') return
            const dir = TEMPLATE_DIRS[src.kind]
            await fs.mkdir(dir)
            await fs.write(`${dir}/${id}.md`, src.source)
            await tpl.reload()
          }),
      },
    ]
  }

  function structure(x: ExtraItem): ExtraAction[] {
    if (!x.installed) return [pluginGet(x)]
    if (!inProject.value) return [{ id: 'open', label: t('extras.openProjectFirst'), done: true }]
    const st = useStructuresStore()
    const [kind, ...rest] = x.id.split(':')
    const id = rest.join(':')
    const s = st.available.find((a) => a.kind === kind && a.id === id)
    const current = kind === 'book' ? st.book?.id === id : st.defaultScene?.id === id
    if (current) return [{ id: 'in', label: t('extras.inThisProject'), done: true }]
    return [
      {
        id: 'set',
        label: t('extras.setForProject'),
        primary: true,
        run: () => {
          if (!s) return
          if (kind === 'scene') return void st.setDefaultScene(s as SceneStructure)
          // A book with beats tagged asks first, on its Structure page, as it does today.
          const tagged = workspace.vault?.scenes().some((n) => structureBeatsOf(n).length) ?? false
          if (st.book && tagged) {
            close()
            return void router.push({ name: 'settings', params: { section: 'structure' } })
          }
          void st.setBook(s as BookStructure)
        },
      },
    ]
  }

  function style(x: ExtraItem): ExtraAction[] {
    const pub = usePublishStore()
    if (!inProject.value)
      return x.installed
        ? [{ id: 'open', label: t('extras.openProjectFirst'), done: true }]
        : [
            {
              id: 'get',
              label: t('extras.get'),
              primary: true,
              blocked: t('extras.styleNeedsProject'),
            },
          ]
    if (x.installed) {
      const chosen = pub.style.style.id === x.id
      return [
        chosen
          ? { id: 'in', label: t('extras.inThisProject'), done: true }
          : {
              id: 'use',
              label: t('extras.useInProject'),
              primary: true,
              run: () => pub.chooseStyle(x.id),
            },
      ]
    }
    return [
      accountAction(x, {
        id: 'get',
        label: t('extras.useInProject'),
        primary: true,
        run: () =>
          guard(x, async () => {
            // As the style gallery does: saved to the book or the series, then chosen.
            const l = x.listing!
            const r = await cloud!.api.installStyle(l.id)
            const st = readStyle(r.style)
            if (!st) throw new Error(t('extras.invalid'))
            const taken = pub.styles.map((s) => s.style.id)
            const id = taken.includes(st.id) ? `${st.id}-${l.id.slice(-4).toLowerCase()}` : st.id
            await pub.saveStyle({ ...st, id, gallery: { listing: l.id, version: l.version } })
            pub.chooseStyle(id)
          }),
      }),
    ]
  }

  function dictionary(x: ExtraItem): ExtraAction[] {
    const dict = useDictionariesStore()
    const d = DICTIONARIES.find((y) => y.id === x.id)
    if (!d) return []
    const p = dict.progress[d.id]
    if (p && p !== 'error')
      return [{ id: 'loading', label: t('extras.downloading', { percent: pct(p) }), done: true }]
    if (x.installed) return [{ id: 'remove', label: t('extras.remove'), run: () => dict.remove(d) }]
    return [
      {
        id: 'get',
        label: t('extras.get'),
        primary: true,
        blocked:
          backend.cloud && !backend.cloud.state.online ? t('extras.offlineAction') : undefined,
        run: () => dict.download(d),
      },
    ]
  }
  const pct = (p: { done: number; total: number }) =>
    p.total ? Math.round((p.done / p.total) * 100) : 0

  function plugin(x: ExtraItem): ExtraAction[] {
    const plugins = usePluginsStore()
    // A plugin Shiro sells comes down only once it is held.
    if (x.offer && !x.owned && !x.installed) return buyAction(x)
    if (x.builtIn) return [{ id: 'builtin', label: t('extras.builtIn'), done: true }]
    if (!x.installed) return [pluginGet(x)]
    const id = x.id
    const out: ExtraAction[] = []
    if (inProject.value) {
      const here = plugins.inProject.some((p) => p.manifest.id === id)
      out.push(
        here
          ? { id: 'in', label: t('extras.inThisProject'), done: true }
          : {
              id: 'add',
              label: t('extras.useInProject'),
              primary: true,
              run: () => guard(x, () => plugins.addToProject(id)),
            },
      )
    }
    if (hasUpdate(x))
      out.push({
        id: 'update',
        label: t('extras.update'),
        run: () => guard(x, () => plugins.update(id)),
      })
    out.push({
      id: 'remove',
      label: t('extras.remove'),
      run: () => guard(x, () => plugins.remove(id)),
    })
    return out
  }

  function skill(x: ExtraItem): ExtraAction[] {
    if (x.builtIn) return [{ id: 'builtin', label: t('extras.builtIn'), done: true }]
    const skills = useSkillsStore()
    if (!x.installed)
      return [
        accountAction(x, {
          id: 'get',
          label: t('extras.get'),
          primary: true,
          // Skills are always the writer's: into the library, wherever Extras was opened.
          run: () => guard(x, () => skills.install(x.listing!)),
        }),
      ]
    const s = skills.installed.find((y) => y.gallery?.listing === x.listing?.id || y.name === x.id)
    const out: ExtraAction[] = []
    if (s && hasUpdate(x))
      out.push({
        id: 'update',
        label: t('extras.update'),
        run: () => guard(x, () => skills.update(s)),
      })
    if (s)
      out.push({
        id: 'remove',
        label: t('extras.remove'),
        run: () => guard(x, () => skills.remove(s)),
      })
    return out
  }

  /** A plugin listing (a plugin, or the templates or structures one brings), into the library. */
  function pluginGet(x: ExtraItem): ExtraAction {
    const plugins = usePluginsStore()
    return accountAction(x, {
      id: 'get',
      label: t('extras.get'),
      primary: true,
      run: () =>
        guard(x, async () => {
          const l = x.listing!
          await plugins.installListing(l)
          if (plugins.error?.id === l.id) throw new Error(plugins.error.message)
          // This project: a copy goes in the project too, so co-authors get it (plugins spec 3.2).
          if (inProject.value && scope.value === 'project' && l.pluginId)
            await plugins.addToProject(l.pluginId)
        }),
    })
  }

  /** Needs an account and the network: signed out, it leads to sign-in instead. */
  function accountAction(x: ExtraItem, a: ExtraAction): ExtraAction {
    if (!x.listing) return { ...a, blocked: t('extras.offlineAction') }
    if (!signedIn.value)
      return {
        id: 'sign-in',
        label: t('extras.signInToGet'),
        primary: true,
        run: () => {
          close()
          void router.push({ name: 'settings', params: { section: 'profile' } })
        },
      }
    if (!reachable.value) return { ...a, blocked: t('extras.offlineAction') }
    return a
  }

  function actionsFor(x: ExtraItem): ExtraAction[] {
    switch (x.kind) {
      case 'retreat':
        return retreat(x)
      case 'template':
        return template(x)
      case 'structure':
        return structure(x)
      case 'style':
        return style(x)
      case 'dictionary':
        return dictionary(x)
      case 'plugin':
        return plugin(x)
      case 'skill':
        return skill(x)
    }
  }

  /** Plugins and skills from Cloud can go in this project only, or in every project. */
  const scoped = (x: ExtraItem) =>
    inProject.value &&
    !x.installed &&
    !!x.listing &&
    (x.kind === 'plugin' ||
      x.kind === 'skill' ||
      ((x.kind === 'template' || x.kind === 'structure') && !!x.listing.pluginId))

  return {
    actionsFor,
    busy,
    failed,
    scope,
    scoped,
    signedIn,
    reachable,
    inProject,
    priceOf,
    wantBuy,
  }
}
