import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { unzipSync } from 'fflate'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { run } from '../src/run'

let dir = ''
let project = ''

function capture() {
  const out: string[] = []
  const err: string[] = []
  return { io: { out: (l: string) => out.push(l), err: (l: string) => err.push(l) }, out, err }
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'shiro-plugin-'))
  project = join(dir, 'Salt and Silence')
  await mkdir(join(project, 'Manuscript'), { recursive: true })
  await writeFile(join(project, 'Manuscript', '01 Scene.md'), 'Words.\n')
})

afterEach(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('shiro plugin', () => {
  it('makes a plugin with each layer, and each passes the gallery’s checks', async () => {
    for (const l of ['action', 'skill', 'structure', 'template', 'script', 'panel']) {
      const c = capture()
      const folder = join(dir, `my-${l}`)
      expect(await run(['plugin', 'new', `my-${l}`, '--layer', l, '--out', folder], c.io)).toBe(0)
      const check = capture()
      expect(await run(['plugin', 'check', folder], check.io), check.out.join('\n')).toBe(0)
      expect(check.out.at(-1)).toMatch(/would list it|would send it/)
    }
  })

  it('still takes the flag’s old name, --template, and names the layers on a wrong one', async () => {
    const folder = join(dir, 'old')
    expect(
      await run(['plugin', 'new', 'old', '--template', 'skill', '--out', folder], capture().io),
    ).toBe(0)
    expect(await readFile(join(folder, 'skills', 'old', 'SKILL.md'), 'utf8')).toMatch(/name: old/)
    const c = capture()
    expect(
      await run(['plugin', 'new', 'odd', '--layer', 'theme', '--out', join(dir, 'odd')], c.io),
    ).toBe(2)
    expect(c.err.join('\n')).toMatch(/Unknown layer: theme\. Layers: action, skill/)
  })

  it('refuses code that reaches the network on its own', async () => {
    const folder = join(dir, 'bad')
    await run(['plugin', 'new', 'bad', '--layer', 'script', '--out', folder], capture().io)
    await writeFile(join(folder, 'main.js'), "fetch('https://evil.example.com')\n")
    const c = capture()
    expect(await run(['plugin', 'check', folder], c.io)).toBe(1)
    expect(c.out.join('\n')).toMatch(/blocked:fetch|use shiro.fetch/)
    expect(c.out.at(-1)).toMatch(/would refuse it/)
  })

  it('packs a plugin and adds it to a project', async () => {
    const folder = join(dir, 'noir')
    await run(['plugin', 'new', 'noir', '--out', folder], capture().io)
    const out = join(dir, 'out.zip')
    expect(await run(['plugin', 'pack', folder, '--out', out], capture().io)).toBe(0)
    const zip = unzipSync(new Uint8Array(await readFile(out)))
    expect(Object.keys(zip).sort()).toEqual(['README.md', 'actions/noir.md', 'shiro-plugin.json'])
    expect(await run(['plugin', 'add', project, folder], capture().io)).toBe(0)
    const m = JSON.parse(
      await readFile(join(project, '.shiro/plugins/com.example.noir/shiro-plugin.json'), 'utf8'),
    )
    expect(m.actions).toEqual(['actions/noir.md'])
  })

  it('reads a bare skill folder as a plugin with one skill', async () => {
    const folder = join(dir, 'just-a-skill')
    await mkdir(folder)
    await writeFile(
      join(folder, 'SKILL.md'),
      '---\nname: hard-boiled\ndescription: Use when the writer wants short sentences.\nkind: style\n---\n\nShort sentences.\n',
    )
    const c = capture()
    expect(await run(['plugin', 'check', folder], c.io)).toBe(0)
    expect(c.out.at(-1)).toMatch(/^hard-boiled 1\.0\.0: skills/)
  })

  it('dev says the app waits for the writer, and what the writer decided', async () => {
    const folder = join(dir, 'noir')
    await run(['plugin', 'new', 'noir', '--out', folder], capture().io)
    const was = { token: process.env.SHIRO_TOKEN, once: process.env.SHIRO_ONCE }
    process.env.SHIRO_TOKEN = 'tok'
    process.env.SHIRO_ONCE = '1'
    try {
      const reply = (status: number, body: unknown) =>
        (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch
      const waiting = capture()
      await run(['plugin', 'dev', folder], waiting.io, reply(202, { waiting: 'Noir' }))
      expect(waiting.out.join('\n')).toMatch(/Waiting for you to approve .* in Shiro/)
      expect(waiting.out.join('\n')).not.toMatch(/Loaded/)
      const no = capture()
      await run(
        ['plugin', 'dev', folder],
        no.io,
        reply(403, { error: 'The writer did not install Noir. Nothing was installed.' }),
      )
      expect(no.err.join('\n')).toMatch(/did not install Noir/)
      const yes = capture()
      await run(['plugin', 'dev', folder], yes.io, reply(200, { loaded: 'Noir' }))
      expect(yes.out.join('\n')).toMatch(/Loaded .* into Shiro/)
    } finally {
      for (const [k, v] of [
        ['SHIRO_TOKEN', was.token],
        ['SHIRO_ONCE', was.once],
      ] as const)
        if (v === undefined) delete process.env[k]
        else process.env[k] = v
    }
  })
})
