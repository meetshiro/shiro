import { mergeSkills, BUILTIN_SKILLS } from '@shiro/ai'
import { CloudApi, type LibrarySkill, type LibrarySkillInput } from '@shiro/core'
import { describe, expect, it } from 'vitest'
import {
  AGENT_NEW_MS,
  agentNew,
  librarySkill,
  seenKey,
  SkillLibrary,
  updatesFor,
} from '../src/skills/library'

const text = (name: string, body = 'Short sentences.') =>
  `---\nname: ${name}\ntitle: ${name}\ndescription: Use when it fits.\nkind: style\nlanguages: [en]\n---\n\n${body}\n`

/** A stand-in for Shiro Cloud's library routes, and a counter of calls. */
function cloud() {
  let rows: LibrarySkill[] = []
  let n = 0
  const calls: string[] = []
  const json = (v: unknown, status = 200) =>
    new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
  const fetch = (async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname.replace('/v1', '')
    const method = init?.method ?? 'GET'
    calls.push(`${method} ${path}`)
    const body = init?.body ? (JSON.parse(String(init.body)) as LibrarySkillInput) : null
    const name = (t: string) => /name: (\S+)/.exec(t)![1]!
    if (path === '/skills' && method === 'GET') return json(rows)
    if (path === '/skills' && method === 'POST') {
      if (rows.some((r) => r.name === name(body!.text)))
        return json({ code: 'exists', message: 'exists' }, 409)
      const r: LibrarySkill = {
        id: `s${++n}`,
        name: name(body!.text),
        text: body!.text,
        files: body!.files ?? {},
        installed: body!.installed ?? null,
        createdAt: '2026-10-29T00:00:00Z',
        updatedAt: '2026-10-29T00:00:00Z',
      }
      rows.push(r)
      return json(r, 201)
    }
    const m = /^\/skills\/(\w+)$/.exec(path)
    if (m && method === 'PUT') {
      rows = rows.map((r) =>
        r.id === m[1] ? { ...r, text: body!.text, name: name(body!.text), installed: null } : r,
      )
      return json(rows.find((r) => r.id === m[1]))
    }
    if (m && method === 'DELETE') {
      rows = rows.filter((r) => r.id !== m[1])
      return new Response(null, { status: 204 })
    }
    return json({ code: 'not_found', message: path }, 404)
  }) as typeof globalThis.fetch
  return { api: new CloudApi({ base: 'https://api.test', fetch, token: () => 'tok' }), calls }
}

function memoryStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    m,
  }
}

describe('the account library on a device', () => {
  it('saves to Cloud, keeps a copy per account, and reads it offline', async () => {
    const c = cloud()
    const storage = memoryStorage()
    let online = true
    let account: string | null = 'u1'
    const lib = new SkillLibrary({
      api: () => c.api,
      account: () => account,
      reachable: () => online,
      storage,
    })
    expect(await lib.load()).toEqual([])
    const made = await lib.save({ text: text('noir') })
    await lib.save({ text: text('blurb') })
    expect(lib.items.map((r) => r.name)).toEqual(['blurb', 'noir'])
    await lib.save({ text: text('noir', 'Shorter.') }, made.id)
    expect(lib.byName('noir')!.text).toContain('Shorter.')

    // Offline: the cached copy loads without a request, and changes wait for a connection.
    online = false
    const before = c.calls.length
    const fresh = new SkillLibrary({
      api: () => c.api,
      account: () => account,
      reachable: () => online,
      storage,
    })
    expect((await fresh.load()).map((r) => r.name)).toEqual(['blurb', 'noir'])
    expect(c.calls.length).toBe(before)
    await expect(fresh.save({ text: text('later') })).rejects.toThrow('offline')

    // Another account on the same device sees its own library, not this one.
    account = 'u2'
    expect(await fresh.load()).toEqual([])
    account = null
    expect(await fresh.load()).toEqual([])

    online = true
    account = 'u1'
    await lib.remove(made.id)
    expect((await fresh.load()).map((r) => r.name)).toEqual(['blurb'])
  })

  it('turns rows into skills, gallery copies marked as such, and the book’s own win on a name', async () => {
    const own = librarySkill({
      id: 'a',
      name: 'kdp-blurb',
      text: text('kdp-blurb'),
      files: { 'examples.md': 'One.' },
      installed: null,
      createdAt: '',
      updatedAt: '',
    })!
    const copy = librarySkill({
      id: 'b',
      name: 'noir',
      text: text('noir'),
      files: {},
      installed: { listing: 'L1', version: 2, hash: 'h' },
      createdAt: '',
      updatedAt: '',
    })!
    expect(own).toMatchObject({ where: 'account', files: { 'examples.md': 'One.' } })
    expect(own.gallery).toBeUndefined()
    expect(copy.gallery).toEqual({ listing: 'L1', version: 2, hash: 'h' })

    const project = { ...own, where: 'project' as const, body: 'Project rules.' }
    const all = mergeSkills([project], [own, copy], BUILTIN_SKILLS)
    expect(all.find((s) => s.name === 'kdp-blurb')!.body).toBe('Project rules.')
    expect(all.filter((s) => s.name === 'kdp-blurb')).toHaveLength(1)
  })
})

describe('signed out', () => {
  it('keeps the writer’s skills on the device, then moves them into the library at sign-in', async () => {
    const c = cloud()
    const storage = memoryStorage()
    let account: string | null = null
    const lib = new SkillLibrary({
      api: () => c.api,
      account: () => account,
      reachable: () => true,
      storage,
    })
    expect(await lib.load()).toEqual([])
    const made = await lib.save({ text: text('noir') })
    await lib.save({ text: text('blurb') })
    await lib.save({ text: text('noir', 'Shorter.') }, made.id)
    expect(lib.items.map((r) => r.name)).toEqual(['blurb', 'noir'])
    expect(lib.byName('noir')!.text).toContain('Shorter.')
    await expect(lib.save({ text: text('noir') })).rejects.toThrow('exists')
    // Nothing went to Cloud, and the device keeps them across a reload.
    expect(c.calls).toEqual([])
    const fresh = new SkillLibrary({
      api: () => c.api,
      account: () => account,
      reachable: () => true,
      storage,
    })
    expect((await fresh.load()).map((r) => r.name)).toEqual(['blurb', 'noir'])
    await fresh.remove(fresh.byName('blurb')!.id)
    expect((await fresh.load()).map((r) => r.name)).toEqual(['noir'])

    // Signing in: one the account has already stays out, the rest join the library, once.
    account = 'u1'
    const own = new SkillLibrary({
      api: () => c.api,
      account: () => 'u1',
      reachable: () => true,
      storage: memoryStorage(),
    })
    await own.save({ text: text('mine') })
    const rows = await fresh.load()
    expect(rows.map((r) => r.name)).toEqual(['mine', 'noir'])
    expect(rows.find((r) => r.name === 'noir')!.text).toContain('Shorter.')
    expect(storage.m.has('shiro.skills.device')).toBe(false)
    account = null
    expect(await fresh.load()).toEqual([])
  })
})

describe('updates', () => {
  it('offers updates for newer live versions only, never for removed listings', () => {
    const installed = [
      { listing: 'L1', version: 1, hash: 'a' },
      { listing: 'L2', version: 3, hash: 'b' },
      { listing: 'L3', version: 1, hash: 'c' },
    ]
    expect(
      updatesFor(installed, [
        { id: 'L1', version: 2, hash: 'a2', status: 'community' },
        { id: 'L2', version: 3, hash: 'b', status: 'official' },
        { id: 'L3', version: 4, hash: 'c4', status: 'removed' },
      ]),
    ).toEqual([{ listing: 'L1', from: 1, to: 2 }])
  })
})

describe('a skill an agent saves from outside the app', () => {
  it('appears on refresh, marked New with who added it, until the writer opens it', async () => {
    const rows: LibrarySkill[] = []
    const fetch = (async () =>
      new Response(JSON.stringify(rows), {
        headers: { 'content-type': 'application/json' },
      })) as unknown as typeof globalThis.fetch
    const lib = new SkillLibrary({
      api: () => new CloudApi({ base: 'https://api.test', fetch, token: () => 'tok' }),
      account: () => 'u1',
      reachable: () => true,
      storage: memoryStorage(),
    })
    await lib.load()
    expect(await lib.refresh()).toBe(false)
    // Claude saves "My voice" over the connector: the server's list has it, the app's not yet.
    const at = new Date().toISOString()
    rows.push({
      id: 's1',
      name: 'my-voice',
      text: text('my-voice'),
      files: {},
      installed: null,
      by: 'Claude',
      createdAt: at,
      updatedAt: at,
    })
    expect(await lib.refresh()).toBe(true)
    expect(lib.byName('my-voice')).toMatchObject({ by: 'Claude' })
    expect(await lib.refresh()).toBe(false)

    const r = lib.byName('my-voice')!
    const seen = new Set<string>()
    expect(agentNew(r, seen)).toBe(true)
    seen.add(seenKey(r))
    expect(agentNew(r, seen)).toBe(false)
    // The writer's own skills, and an agent's from days ago, are not news.
    expect(agentNew({ ...r, by: null }, new Set())).toBe(false)
    expect(agentNew(r, new Set(), Date.parse(at) + AGENT_NEW_MS + 1)).toBe(false)
  })
})
