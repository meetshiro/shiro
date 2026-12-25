import {
  createMemoryHistory,
  createRouter,
  createWebHashHistory,
  type LocationQuery,
  type RouteLocationRaw,
  type Router,
} from 'vue-router'
import { preloadLens } from './views/lenses/load'

/** A book's own settings: they live in its Publish lens, beside its other project sections. */
export const BOOK_SETTINGS = ['labels', 'structure', 'grammar', 'analysis'] as const
// A book setting that moved under another Publish section keeps its old link.
const PUBLISH_SECTION: Partial<Record<string, string>> = { analysis: 'ai' }

// You opens over the page it was opened from, so its route is a child of Home and of a book's lens:
// the page stays where it is behind, and closing You lands back on it. The child draws nothing;
// App draws the You dialog while one of these routes is current.
const nothing = { render: () => null }

export function createShiroRouter(
  history = typeof window === 'undefined' ? createMemoryHistory() : createWebHashHistory(),
): Router {
  const router = createRouter({
    history,
    routes: [
      {
        path: '/',
        component: () => import('./views/HomeView.vue'),
        children: [
          { path: '', name: 'home', component: nothing },
          { path: 'settings/:section?', name: 'settings', component: nothing },
        ],
      },
      {
        path: '/p/:projectId',
        redirect: (to) => ({
          name: 'lens',
          params: { projectId: to.params.projectId, lens: 'write' },
        }),
      },
      {
        path: '/p/:projectId/:lens',
        component: () => import('./views/ProjectView.vue'),
        // The lens the address names is fetched beside the project view, not after it.
        beforeEnter: (to) => preloadLens(to.params.lens),
        children: [
          { path: '', name: 'lens', component: nothing },
          { path: 'settings/:section?', name: 'lens-settings', component: nothing },
        ],
      },
      // Shiro Decks (docs/decks.md): a box's link adds its deck; a deck opens over the whole window.
      {
        path: '/decks/add',
        name: 'decks-add',
        component: () => import('./views/DeckAddView.vue'),
      },
      // A deck's sale page sends its buyers here (docs/decks.md, "Buying a deck").
      {
        path: '/decks/:deckId/buy',
        name: 'deck-buy',
        component: () => import('./views/DeckBuyView.vue'),
        props: true,
      },
      {
        path: '/decks/:deckId',
        name: 'deck',
        component: () => import('./views/DeckView.vue'),
        props: true,
      },
      // Shiro Courses (docs/courses.md): every course, and one course's page with its player.
      {
        path: '/courses',
        name: 'courses',
        component: () => import('./views/CoursesView.vue'),
      },
      {
        path: '/courses/:courseId',
        name: 'course',
        component: () => import('./views/CourseView.vue'),
        props: true,
      },
      // The Inbox page (inbox pick 1B): everything caught, outside any book, over what it was opened
      // from (`?from=`), which Back and Esc return to.
      { path: '/inbox', name: 'inbox', component: () => import('./views/InboxView.vue') },
      // Where an account is required (the web and the phone), a guest lands here.
      { path: '/sign-in', name: 'sign-in', component: () => import('./views/SignInView.vue') },
      // A chat app asking to reach the books (the web): Shiro Cloud's authorization endpoint sends
      // its window here. A guest signs in on the same page, so the web's guard lets them in.
      { path: '/connect', name: 'connect', component: () => import('./views/ConnectView.vue') },
      // A passkey handed over by an app that cannot run one itself (the desktop app, the
      // extension): the web app's page runs it, signed in or out, and signs nobody in.
      {
        path: '/passkey/:id',
        name: 'passkey',
        component: () => import('./views/PasskeyHandoffView.vue'),
        props: true,
      },
      { path: '/:pathMatch(.*)*', redirect: '/' },
    ],
  })

  // Links name 'settings' wherever they are. From a book (or with `?from=` a project id), You opens
  // over that book; a book's own settings open in its Publish lens.
  router.beforeEach((to, from): RouteLocationRaw | undefined => {
    if (to.name !== 'settings' && to.name !== 'lens-settings') return
    const { from: fromId, ...query } = to.query
    const inBook = from.name === 'lens' || from.name === 'lens-settings'
    const projectId =
      to.name === 'lens-settings'
        ? String(to.params.projectId)
        : typeof fromId === 'string'
          ? fromId
          : inBook
            ? String(from.params.projectId)
            : null
    const section = typeof to.params.section === 'string' ? to.params.section : ''
    if ((BOOK_SETTINGS as readonly string[]).includes(section))
      return projectId
        ? {
            name: 'lens',
            params: { projectId, lens: 'publish' },
            query: { section: PUBLISH_SECTION[section] ?? section },
          }
        : { name: 'settings' }
    if (to.name === 'lens-settings' || !projectId) return
    const same = inBook && from.params.projectId === projectId
    return {
      name: 'lens-settings',
      params: {
        projectId,
        lens: same ? String(from.params.lens) : 'write',
        ...(section ? { section } : {}),
      },
      // The book's own place comes along, not a modal open over it: Extras left open there
      // would sit under You and take no clicks (a gallery link opens it again, over You).
      query: { ...(same ? withoutExtras(from.query) : {}), ...query },
    }
  })
  return router
}

/**
 * The writing desk's two small windows (docs/desk): the capture window a system shortcut opens,
 * and the pill that shows a sprint over other apps. Only the desktop app has a desk, so only it
 * has these pages: on the web and the phones the addresses lead Home like any unknown one.
 */
export function addDeskRoutes(router: Router) {
  router.addRoute({
    path: '/capture',
    name: 'capture',
    component: () => import('./views/CaptureView.vue'),
  })
  router.addRoute({ path: '/pill', name: 'pill', component: () => import('./views/PillView.vue') })
}

function withoutExtras(query: LocationQuery): LocationQuery {
  const { extras: _e, ...rest } = query
  void _e
  return rest
}
