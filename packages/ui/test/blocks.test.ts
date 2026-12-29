import {
  CloudError,
  writeComments,
  type Account,
  type BlockedPerson,
  type BlockWho,
  type Comment,
  type InviteForMe,
  type PassDef,
  type ProjectMember,
} from '@shiro/core'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { reactive, type Component } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { MemoryBackend } from '../src/backend/memory'
import { BackendKey } from '../src/backend/types'
import type { Peer } from '../src/cloud/presence'
import CommentCard from '../src/components/comments/CommentCard.vue'
import HomeInvites from '../src/components/home/HomeInvites.vue'
import PublishCoauthors from '../src/components/publish/PublishCoauthors.vue'
import BlockedPeople from '../src/components/settings/BlockedPeople.vue'
import PassUnderway from '../src/components/revise/PassUnderway.vue'
import BlockDialog from '../src/components/shell/BlockDialog.vue'
import CommandPalette from '../src/components/shell/CommandPalette.vue'
import { createShiroI18n } from '../src/i18n'
import { useBlocksStore } from '../src/stores/blocks'
import { useCommentsStore } from '../src/stores/comments'
import { useCommentWritersStore } from '../src/stores/commentWriters'
import { useForYouStore } from '../src/stores/forYou'
import { useNoticesStore } from '../src/stores/notices'
import { usePresenceStore } from '../src/stores/presence'
import { useUiStore } from '../src/stores/ui'
import { useWorkspaceStore } from '../src/stores/workspace'

// Blocking a person in the app (stores/blocks.ts): asked from where the writer meets them, undone
// in Settings › Privacy, and what a blocked person does in a book the two still share, whatever
// name they write under. Shiro Cloud is faked: what it refuses and drops is its own tests' matter.

const at = (min: number) => new Date(Date.now() - 3_600_000 + min * 60_000).toISOString()
const person = (over: Partial<BlockedPerson> = {}): BlockedPerson => ({
  id: 'b1',
  name: 'Marc Duval',
  email: 'marc@example.com',
  member: 'marc',
  projects: [{ id: 'P', title: 'Salt' }],
  createdAt: '2026-12-28T10:00:00Z',
  ...over,
})
const member = (id: string, name: string, role: ProjectMember['role'] = 'coauthor') =>
  ({ id, name, email: `${id}@example.com`, role }) as ProjectMember
const note = (id: string, author: string, text: string, over: Partial<Comment> = {}): Comment => ({
  id,
  doc: 'S1',
  quote: '',
  text,
  author,
  source: 'writer',
  at: at(1),
  ...over,
})

let mounted: VueWrapper[] = []
beforeEach(() => localStorage.clear())
afterEach(() => {
  mounted.forEach((w) => w.unmount())
  mounted = []
  document.body.innerHTML = ''
})

interface World {
  blocked?: BlockedPerson[]
  comments?: Comment[]
  members?: ProjectMember[]
  /** Who the text says wrote each comment (`Cloud.commentMembers`). */
  noted?: Record<string, string>
  peers?: Peer[]
  invites?: InviteForMe[]
  role?: string
  signedOut?: boolean
  /** The project whose Board the page shows; Home without it. */
  at?: string
}

async function world(o: World = {}) {
  const server = {
    blocked: o.blocked ?? [],
    members: o.members ?? [member('ines', 'Ines', 'owner'), member('marc', 'Marc Duval')],
    invites: o.invites ?? [],
    refuse: null as string | null,
  }
  const state = reactive({
    account: (o.signedOut
      ? null
      : { id: 'ines', email: 'ines@example.com', name: 'Ines', plan: 'cloud' }) as Account | null,
    sync: { id: 'P', status: 'synced', waiting: 0 },
    peers: o.peers ?? [],
    offlineMode: false,
    locked: false,
    online: true,
  })
  const api = {
    blocks: vi.fn(async () => server.blocked),
    block: vi.fn(async (who: BlockWho) => {
      if (server.refuse) throw new CloudError(400, server.refuse, 'no')
      const made = person('member' in who ? { member: who.member } : { member: undefined })
      server.blocked = [made]
      return made
    }),
    unblock: vi.fn(async (id: string) => {
      server.blocked = server.blocked.filter((b) => b.id !== id)
    }),
    members: vi.fn(async () => ({ members: server.members, invites: [] })),
    invites: vi.fn(async () => server.invites),
    reviewReaders: vi.fn(async () => [
      { id: 'r1', name: 'Theo', email: 'theo@example.com' },
      { id: 'r2', name: 'Lou' },
    ]),
  }
  const nothing = () => {}
  const cloud = {
    state,
    get signedIn() {
      return !!state.account
    },
    get reachable() {
      return !!state.account
    },
    api,
    restore: async () => {},
    refresh: async () => {},
    refreshAccount: async () => state.account,
    devices: async () => [],
    inbox: async () => null,
    isCloud: () => true,
    role: () => o.role ?? 'owner',
    access: () => ({ role: o.role ?? 'owner' }),
    commentMembers: () => new Map(Object.entries(o.noted ?? {})),
    clientUser: () => null,
    flush: async () => {},
    here: nothing,
    inWorld: nothing,
    inLens: nothing,
    typed: nothing,
    replying: nothing,
    sprinting: nothing,
    following: nothing,
    lease: () => null,
  }
  const backend = Object.assign(
    new MemoryBackend({
      P: {
        '.shiro/project.json': JSON.stringify({
          id: 'P',
          title: 'Salt',
          type: 'novel',
          language: 'en',
          schema: 1,
        }),
        '.shiro/comments.json': writeComments(o.comments ?? []),
        'Manuscript/01 One/01 Harbour.md': '---\nid: S1\ntype: scene\n---\n\nMara waited.\n',
      },
    }),
    { cloud },
  )
  const pinia = createPinia()
  const page = { template: '<div />' }
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: page },
      { path: '/p/:projectId/:lens', name: 'lens', component: page },
      { path: '/settings/:section?', name: 'settings', component: page },
    ],
  })
  const global = {
    plugins: [pinia, router, createShiroI18n('en')],
    provide: { [BackendKey as symbol]: backend },
  }
  const show = (c: Component, props: Record<string, unknown> = {}) => {
    const w = mount(c, { props, global, attachTo: document.body })
    mounted.push(w as VueWrapper)
    return w
  }
  // The dialog App.vue holds, for a Block asked from any page.
  const dialog = {
    components: { BlockDialog },
    setup: () => ({ blocks: useBlocksStore() }),
    template: '<BlockDialog v-if="blocks.asking" />',
  }
  show(dialog)
  const workspace = useWorkspaceStore(pinia)
  const comments = useCommentsStore(pinia)
  const writers = useCommentWritersStore(pinia)
  const presence = usePresenceStore(pinia)
  const blocks = useBlocksStore(pinia)
  if (o.at) await router.push({ name: 'lens', params: { projectId: o.at, lens: 'board' } })
  await workspace.open('P')
  await flushPromises()
  if (o.comments) comments.list = o.comments
  await flushPromises()
  return {
    api,
    state,
    server,
    show,
    workspace,
    comments,
    writers,
    presence,
    blocks,
    forYou: useForYouStore(pinia),
    notices: useNoticesStore(pinia),
    ui: useUiStore(pinia),
  }
}
const dialogText = () => document.body.querySelector('[role="alertdialog"]')?.textContent ?? ''
async function confirm() {
  const buttons = [...document.body.querySelectorAll('[role="alertdialog"] button')]
  ;(buttons.find((b) => b.textContent?.trim() === 'Block') as HTMLButtonElement).click()
  await flushPromises()
}

describe('blocking someone', () => {
  it('from an invite on Home: asked first, then the invite goes', async () => {
    const invite = {
      id: 'i1',
      project: { id: 'X', title: 'The lighthouse' },
      from: { name: 'Marc Duval', email: 'marc@example.com' },
      createdAt: at(0),
    } as InviteForMe
    const w = await world({ invites: [invite] })
    const home = w.show(HomeInvites)
    await flushPromises()
    await home.get('[data-testid="invite-block"]').trigger('click')
    await flushPromises()
    expect(w.api.block).not.toHaveBeenCalled()
    expect(dialogText()).toContain('Block Marc Duval?')
    expect(dialogText()).toContain('what they wrote stays')
    w.server.invites = []
    await confirm()
    expect(w.api.block).toHaveBeenCalledWith({ invite: 'i1' })
    expect(home.find('[data-testid="invite"]').exists()).toBe(false)
    expect(w.notices.list.at(-1)?.text).toContain('Settings, Privacy')
    expect(dialogText()).toBe('')
  })

  it('from the people of a project, by an owner or a co-author, never oneself', async () => {
    for (const role of ['owner', 'coauthor']) {
      const w = await world({
        role,
        members: [member('ines', 'Ines'), member('marc', 'Marc Duval')],
      })
      w.workspace.projects = [{ ...w.workspace.current!, id: 'P', storage: 'cloud' }]
      const page = w.show(PublishCoauthors)
      await flushPromises()
      const rows = page.findAll('[data-testid="member"]')
      expect(rows).toHaveLength(2)
      expect(rows[0]!.find('[data-testid="member-block"]').exists()).toBe(false)
      await rows[1]!.get('[data-testid="member-block"]').trigger('click')
      await flushPromises()
      await confirm()
      expect(w.api.block).toHaveBeenCalledWith({ project: 'P', member: 'marc' })
      // Still there, in a book that is not the writer's: marked, and not offered again.
      const after = page.findAll('[data-testid="member"]')[1]!
      expect(after.text()).toContain('Blocked')
      expect(after.find('[data-testid="member-block"]').exists()).toBe(false)
      mounted.forEach((m) => m.unmount())
      mounted = []
      document.body.innerHTML = ''
    }
  })

  it('says why it was refused, and keeps the question open', async () => {
    const w = await world()
    w.server.refuse = 'self'
    w.blocks.ask({ name: 'Ines', who: { email: 'ines@example.com' } })
    await flushPromises()
    await confirm()
    expect(dialogText()).toContain('This is your own account.')
    expect(w.blocks.list).toEqual([])
    expect(w.notices.list).toEqual([])
  })
})

describe('Settings › Privacy, blocked people', () => {
  it('lists them with where they still meet, and unblocks', async () => {
    const w = await world({ blocked: [person()] })
    const page = w.show(BlockedPeople)
    await flushPromises()
    const row = page.get('[data-testid="blocked-person"]')
    expect(row.text()).toContain('Marc Duval')
    expect(row.text()).toContain('marc@example.com')
    expect(row.text()).toContain('With you in Salt')
    expect(w.blocks.isMember('marc')).toBe(true)
    await row.get('button').trigger('click')
    await flushPromises()
    expect(w.api.unblock).toHaveBeenCalledWith('b1')
    expect(page.find('[data-testid="blocked-person"]').exists()).toBe(false)
    expect(w.blocks.isMember('marc')).toBe(false)
    // What they sent that still waits is back.
    expect(w.api.invites).toHaveBeenCalled()
  })

  it('takes an address or a reading link, and nothing else', async () => {
    const w = await world()
    const page = w.show(BlockedPeople)
    await flushPromises()
    const add = async (v: string) => {
      await page.get('[data-testid="block-add"]').setValue(v)
      await page.get('form').trigger('submit')
      await flushPromises()
    }
    const asked = () => w.blocks.asking?.who
    await add('Marc')
    expect(page.get('[role="alert"]').text()).toContain('Enter an email address')
    expect(w.blocks.asking).toBeNull()
    await add('marc@example.com')
    expect(asked()).toEqual({ email: 'marc@example.com' })
    w.blocks.asking = null
    const link = 'https://read.example.com/r/abc-123'
    await add(link)
    expect(asked()).toEqual({ review: link })
  })

  it('asks Shiro Cloud nothing while signed out', async () => {
    const w = await world({ signedOut: true })
    await w.blocks.load()
    expect(w.api.blocks).not.toHaveBeenCalled()
  })

  it('forgets one account’s list when another signs in', async () => {
    const w = await world({ blocked: [person()] })
    expect(w.blocks.list).toHaveLength(1)
    w.server.blocked = []
    w.state.account = null
    await flushPromises()
    expect(w.blocks.list).toEqual([])
  })
})

describe('in a project they still share', () => {
  const peers: (Peer & { replying: string })[] = [
    { user: 'marc', scene: 'S1', typing: true, block: null, cursor: null, replying: 'c1' },
  ]

  it('is not shown as present, nor as typing', async () => {
    const free = await world({ peers })
    expect(free.presence.peers.map((p) => p.user)).toEqual(['marc'])
    const w = await world({ peers, blocked: [person()] })
    expect(w.presence.peers).toEqual([])
    expect(w.presence.inScene('S1')).toEqual([])
    expect(w.presence.replyingIn('c1')).toEqual([])
  })

  it('folds what they wrote, with a way to read it', async () => {
    const thread = note('c1', 'Marc Duval', 'Cut this scene.', {
      replies: [{ author: 'Ines', text: 'No.', at: at(2) }],
    })
    const own = note('c2', 'Ines', 'Too slow?', {
      replies: [{ author: 'Marc Duval', text: 'Much too slow.', at: at(3) }],
    })
    const w = await world({ comments: [thread, own], blocked: [person()] })
    const card = w.show(CommentCard, { comment: thread })
    expect(card.find('[data-testid="blocked-comment"]').exists()).toBe(true)
    expect(card.text()).not.toContain('Cut this scene.')
    expect(card.text()).not.toContain('Marc')
    await card.get('button').trigger('click')
    expect(card.text()).toContain('Cut this scene.')

    const mine = w.show(CommentCard, { comment: own })
    expect(mine.text()).toContain('Too slow?')
    expect(mine.text()).not.toContain('Much too slow.')
    await mine.get('[data-testid="blocked-reply"] button').trigger('click')
    expect(mine.text()).toContain('Much too slow.')
  })

  it('nothing of theirs is in For you', async () => {
    const list = [
      note('c1', 'Marc Duval', '@Ines look at this'),
      note('c2', 'Ines', 'Too slow?', {
        at: at(1),
        replies: [{ author: 'Marc Duval', text: '@Ines yes', at: at(3) }],
      }),
      note('c3', 'Lea', '@Ines and this'),
    ]
    const members = [
      member('ines', 'Ines', 'owner'),
      member('marc', 'Marc Duval'),
      member('lea', 'Lea'),
    ]
    const free = await world({ comments: list, members })
    expect(free.forYou.items.map((i) => i.by)).toContain('Marc Duval')
    const w = await world({ comments: list, members, blocked: [person()] })
    expect(w.forYou.items.map((i) => i.by)).toEqual(['Lea'])
    expect(w.forYou.count).toBe(1)
  })

  it('a new name does not bring them back', async () => {
    // Written as Marc Duval, who goes by another name now; then signed with a name nobody has.
    const members = [member('ines', 'Ines', 'owner'), member('marc', 'M. D.')]
    const w = await world({
      members,
      blocked: [person()],
      comments: [note('c1', 'Marc Duval', 'Before.'), note('c2', 'M. D.', 'Now.')],
      noted: { c1: 'marc' },
    })
    expect(w.comments.list.map((c) => w.writers.hides(c))).toEqual([true, true])
  })

  it('a name taken from someone else neither hides them nor puts them in his place', async () => {
    // Marc called himself Lea, then Ines, wrote, and took his own name back.
    const then = at(2)
    const members = [
      member('ines', 'Ines', 'owner'),
      member('marc', 'Marc Duval'),
      member('lea', 'Lea'),
    ]
    const list = [
      note('c1', 'Lea', 'Signed Lea.'),
      note('c2', 'Ines', 'Signed Ines.'),
      note('c3', 'Lea', 'Hers.', {
        replies: [{ author: 'Lea', text: 'Not hers.', at: then }],
      }),
      note('c4', 'Lea', 'From before the cloud.'),
    ]
    const noted = { c1: 'marc', c2: 'marc', c3: 'lea', [`c3@${then}`]: 'marc' }
    const free = await world({ members, comments: list, noted })
    const marc = { member: 'marc', name: 'Marc Duval' }
    const lea = { member: 'lea', name: 'Lea' }
    expect(list.map((c) => free.writers.blockable(c))).toEqual([[marc], [marc], [lea, marc], [lea]])

    const w = await world({ members, comments: list, noted, blocked: [person()] })
    expect(list.map((c) => w.writers.hides(c))).toEqual([true, true, false, false])
    expect(w.writers.hides(list[2]!, list[2]!.replies![0])).toBe(true)
    expect(list.map((c) => w.writers.blockable(c))).toEqual([[], [], [lea], [lea]])
  })

  it('offers to block nobody who is not in the project now', async () => {
    const c = note('c1', 'Theo', 'He left since.')
    const w = await world({ comments: [c], noted: { c1: 'theo' } })
    expect(w.writers.memberOf(c)).toBe('theo')
    expect(w.writers.blockable(c)).toEqual([])
  })

  it('is not found by the search, nor quoted in a pass', async () => {
    const members = [
      member('ines', 'Ines', 'owner'),
      member('marc', 'Marc Duval'),
      member('lea', 'Lea'),
    ]
    const list = [
      note('c1', 'Marc Duval', 'This lantern is dull.', { task: { pass: 'p1' } }),
      note('c2', 'Lea', 'Which lantern?', {
        replies: [{ author: 'Marc Duval', text: 'The harbour one.', at: at(2) }],
      }),
    ]
    const search = async (w: Awaited<ReturnType<typeof world>>, q: string) => {
      w.show(CommandPalette)
      w.ui.paletteOpen = true
      await flushPromises()
      const input = document.body.querySelector<HTMLInputElement>('[role="combobox"]')!
      input.value = q
      input.dispatchEvent(new Event('input'))
      await flushPromises()
      const out = () =>
        [...document.body.querySelectorAll('[role="option"]')].map((o) => o.textContent).join('\n')
      await vi.waitFor(() => expect(out()).toContain('Which lantern?'))
      return out()
    }
    const free = await world({ comments: list, members, at: 'P' })
    expect(await search(free, '!lantern')).toContain('This lantern is dull.')
    mounted.forEach((m) => m.unmount())
    mounted = []
    document.body.innerHTML = ''

    const w = await world({ comments: list, members, at: 'P', blocked: [person()] })
    const found = await search(w, '!lantern')
    expect(found).not.toContain('This lantern is dull.')
    expect(found).not.toContain('Marc')

    const pass = {
      id: 'p1',
      name: 'Slow',
      flow: 'read-first',
      scope: { kind: 'all' },
    } as unknown as PassDef
    const page = w.show(PassUnderway, { pass })
    await flushPromises()
    expect(page.get('.mark').text()).toContain('A comment from someone you blocked')
    expect(page.text()).not.toContain('This lantern is dull.')
  })

  it('nobody else is hidden: a namesake, the writer, Shiro or a reader', async () => {
    const twins = [
      member('ines', 'Ines', 'owner'),
      member('marc', 'Marc Duval'),
      member('marc2', 'Marc Duval'),
    ]
    const list = [
      note('c1', 'Marc Duval', 'Mine.'),
      note('c2', 'Marc Duval', 'His.'),
      note('c3', 'Marc Duval', 'Whose?'),
      note('c4', 'Ines', 'Own words.'),
      note('c5', 'Marc Duval', 'From a review link.', { source: 'review' }),
    ]
    const w = await world({
      members: twins,
      blocked: [person()],
      comments: list,
      noted: { c1: 'marc2', c2: 'marc', c4: 'ines' },
    })
    expect(list.map((c) => w.writers.hides(c))).toEqual([false, true, false, false, false])
    expect(w.writers.hidesName('Marc Duval')).toBe(false)
  })

  it('reads the list again with each project, for someone who joined since', async () => {
    const w = await world({ blocked: [person({ member: undefined, projects: undefined })] })
    expect(w.blocks.isMember('marc')).toBe(false)
    w.server.blocked = [person()]
    w.workspace.projects = [{ ...w.workspace.current!, id: 'P', storage: 'cloud' }]
    await flushPromises()
    expect(w.blocks.isMember('marc')).toBe(true)
  })
})
