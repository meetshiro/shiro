import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

// Nothing a writer or a third party made may run script in a page on Shiro's own origin: script
// there could ask the browser for one of the writer's passkeys. Plugin panels, MCP Apps pages,
// previews and nooks run in frames that keep it away. A frame that may run script with
// `allow-same-origin` beside `allow-scripts` can take its sandbox off, and one with no sandbox at
// all (filled from `srcdoc` or a `blob:` address) runs on the page's own origin. So every frame
// in a template has a sandbox that never holds both, and a frame made in script is allowed only
// where it is named here.

const SRC = join(__dirname, '../src')

/** Frames made in script, each with why it is safe. */
const FRAMES_MADE_IN_SCRIPT: Record<string, string> = {
  // The recovery code's print frame: it holds Shiro's own text, never the writer's or anyone's.
  'components/encryption/EncryptionDialogs.vue': 'print',
  // The recovery codes' print frame: Shiro's own codes and text, and the account's email, escaped.
  'components/settings/RecoveryCodes.vue': 'print',
}

function files(dir: string, out: string[] = []) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f)
    if (statSync(p).isDirectory()) files(p, out)
    else if (/\.(vue|ts|js)$/.test(f)) out.push(p)
  }
  return out
}

/** Each `<iframe …>` opening tag in a template, read to its closing `>` outside quotes. */
function iframeTags(source: string): string[] {
  const tags: string[] = []
  const re = /<iframe\b/gi
  for (let m = re.exec(source); m; m = re.exec(source)) {
    let quote: string | null = null
    let i = m.index + m[0].length
    for (; i < source.length; i++) {
      const c = source[i]!
      if (quote) {
        if (c === quote) quote = null
      } else if (c === '"' || c === "'") quote = c
      else if (c === '>') break
    }
    tags.push(source.slice(m.index, i + 1))
  }
  return tags
}

/** What is wrong with a frame's tag, or null when its sandbox keeps script off the page. */
function frameProblem(tag: string): string | null {
  // A spread could carry any attribute, a sandbox taken off among them.
  if (/\sv-bind\s*=/.test(tag)) return 'attributes spread in'
  if (/\s(:|v-bind:)sandbox\b/.test(tag)) return 'a sandbox worked out at run time'
  const m = /\ssandbox(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?(?=[\s/>])/.exec(tag)
  if (!m) return 'no sandbox'
  const words = (m[1] ?? m[2] ?? '').split(/\s+/)
  if (words.includes('allow-scripts') && words.includes('allow-same-origin'))
    return 'allow-scripts with allow-same-origin'
  return null
}

describe('frames in the app', () => {
  const sources = files(SRC).map((p) => ({ path: relative(SRC, p), text: readFileSync(p, 'utf8') }))

  it('reads a frame’s sandbox the way the browser does', () => {
    expect(frameProblem('<iframe sandbox="allow-scripts" :srcdoc="x" />')).toBeNull()
    expect(frameProblem('<iframe sandbox="" src="a.pdf">')).toBeNull()
    expect(frameProblem('<iframe sandbox src="a.pdf">')).toBeNull()
    expect(frameProblem('<iframe :srcdoc="doc" />')).toBe('no sandbox')
    expect(frameProblem('<iframe data-sandbox="allow-scripts" />')).toBe('no sandbox')
    expect(frameProblem('<iframe sandbox="allow-same-origin allow-scripts" />')).toBe(
      'allow-scripts with allow-same-origin',
    )
    expect(frameProblem('<iframe :sandbox="rules" />')).toBe('a sandbox worked out at run time')
    expect(frameProblem('<iframe sandbox="" v-bind="attrs" />')).toBe('attributes spread in')
    expect(iframeTags('<iframe :title="a > b" sandbox="" />x')).toEqual([
      '<iframe :title="a > b" sandbox="" />',
    ])
  })

  it('give every frame in a template a sandbox that never holds both allow-scripts and allow-same-origin', () => {
    const found: string[] = []
    const bad: string[] = []
    for (const { path, text } of sources) {
      if (!path.endsWith('.vue')) continue
      const template = text
        .replace(/<script[\s\S]*?<\/script>/g, '')
        .replace(/<!--[\s\S]*?-->/g, '')
      for (const tag of iframeTags(template)) {
        found.push(path)
        const problem = frameProblem(tag)
        if (problem) bad.push(`${path}: ${problem}`)
      }
    }
    expect(bad).toEqual([])
    // The six frames there are today: a reader that found none would pass for nothing.
    expect(found.length).toBeGreaterThanOrEqual(6)
  })

  it('makes a frame in script only where it is named', () => {
    const made: string[] = []
    for (const { path, text } of sources)
      made.push(...Array.from(text.matchAll(/createElement\(\s*['"`]iframe['"`]/gi), () => path))
    expect(made.sort()).toEqual(Object.keys(FRAMES_MADE_IN_SCRIPT).sort())
  })
})
