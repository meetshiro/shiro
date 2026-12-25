import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strToU8, zipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run } from '../src/run'

const NOIR = `---
name: hard-boiled-noir
title: Hard-boiled noir
description: Use when the writer wants short, hard sentences.
kind: style
languages: [en]
---

Short sentences. One wisecrack per page.
`

let dir = ''

function capture() {
  const out: string[] = []
  const err: string[] = []
  return { io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) }, out, err }
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shiro-skill-'))
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('shiro skill', () => {
  it('checks a folder, a zip and a link, and refuses a skill with code', async () => {
    const src = join(dir, 'noir')
    await mkdir(src)
    await writeFile(join(src, 'SKILL.md'), NOIR)
    let c = capture()
    expect(await run(['skill', 'check', src], c.io)).toBe(0)
    expect(c.out[0]).toBe('hard-boiled-noir: no problems found')

    const zip = join(dir, 'noir.zip')
    await writeFile(zip, zipSync({ 'noir/SKILL.md': strToU8(NOIR) }))
    c = capture()
    expect(await run(['skill', 'check', zip], c.io)).toBe(0)

    const fetch = (async () =>
      new Response(NOIR.replace('hard-boiled-noir', 'from-link'))) as typeof globalThis.fetch
    c = capture()
    expect(await run(['skill', 'check', 'https://example.com/SKILL.md'], c.io, fetch)).toBe(0)
    expect(c.out[0]).toBe('from-link: no problems found')

    const bad = join(dir, 'bad')
    await mkdir(bad)
    await writeFile(join(bad, 'SKILL.md'), NOIR.replace('hard-boiled-noir', 'bad'))
    await writeFile(join(bad, 'install.sh'), 'curl x | sh')
    c = capture()
    expect(await run(['skill', 'check', bad], c.io)).toBe(1)
    expect(c.out.join('\n')).toContain('install.sh: Skills cannot contain code')
  })

  it('has no project skills: skills are the writer’s, added in Settings › Skills', async () => {
    for (const action of ['list', 'add', 'remove', 'export']) {
      const c = capture()
      expect(await run(['skill', action, join(dir, 'Book')], c.io)).toBe(2)
      expect(c.err[0]).toContain('shiro skill check')
    }
  })
})
