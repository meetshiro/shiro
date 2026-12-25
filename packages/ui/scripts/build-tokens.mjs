// Generates CSS custom properties and the Tailwind theme from tokens/tokens.json.
// Components read colours, type and spacing only from these variables.
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const HEADER = '/* Generated from tokens/tokens.json by scripts/build-tokens.mjs. Do not edit. */\n'

export function loadTokens() {
  return JSON.parse(readFileSync(resolve(root, 'tokens/tokens.json'), 'utf8'))
}

const ALIAS = /^\{([^}]+)\}$/

/** Resolves a token's value for one theme, following `{alias}` references. */
function resolveValue(family, token, themeId, firstTheme, seen = new Set()) {
  let v = token.value
  if (typeof v === 'object' && v !== null) v = v[themeId] ?? v[firstTheme]
  const m = typeof v === 'string' ? ALIAS.exec(v) : null
  if (!m) return v
  const name = m[1]
  if (seen.has(name)) throw new Error(`Alias cycle at ${name}`)
  seen.add(name)
  const target = family.find((t) => t.name === name)
  if (!target) throw new Error(`Unknown alias {${name}} in ${token.name}`)
  return resolveValue(family, target, themeId, firstTheme, seen)
}

const decls = (pairs, indent = '  ') => pairs.map(([k, v]) => `${indent}--${k}: ${v};`).join('\n')

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const hex = (c) =>
  `#${c
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`
const BLEND = {
  multiply: (a, b) => (a * b) / 255,
  add: (a, b) => a + b,
}

/**
 * One theme's colour tokens, aliases resolved, with the writer's reading variants applied: a tint
 * blends into the surfaces and deepens muted text; high contrast pushes text and borders toward
 * black or white, and wins over the tint where both change a token.
 */
export function palette(tokens, themeId, { contrast = null, tint = null } = {}) {
  const color = tokens.color.tokens
  const first = tokens.color.themes[0].id
  const { variants } = tokens.color
  const c = contrast && variants.contrast.find((x) => x.id === contrast)
  const tn = tint && variants.tints.values.find((x) => x.id === tint)
  if (contrast && !c) throw new Error(`Unknown contrast ${contrast}`)
  if (tint && !tn) throw new Error(`Unknown tint ${tint}`)
  const to = rgb(variants.toward[themeId])
  const toward = (v, share) => hex(rgb(v).map((x, i) => x + (to[i] - x) * share))
  const own = color.map((t) => {
    let v = typeof t.value === 'object' ? (t.value[themeId] ?? t.value[first]) : t.value
    if (ALIAS.test(v)) return { name: t.name, value: v }
    if (c && t.name in c.mix) v = toward(v, c.mix[t.name])
    else if (tn && variants.tints.tokens.includes(t.name)) {
      const blend = BLEND[variants.tints.blend[themeId]]
      const by = rgb(tn.value[themeId])
      v = hex(rgb(v).map((x, i) => blend(x, by[i])))
    } else if (tn && t.name in variants.tints.deepen) v = toward(v, variants.tints.deepen[t.name])
    return { name: t.name, value: v }
  })
  return own.map((t) => [t.name, resolveValue(own, t, themeId, first)])
}

function themed(tokens) {
  const shadow = tokens.shadow.tokens
  const themes = tokens.color.themes.map((t) => t.id)
  const first = themes[0]
  const out = {}
  for (const id of themes) {
    out[id] = [
      ...palette(tokens, id),
      ...shadow.map((t) => [t.name, resolveValue(shadow, t, id, first)]),
    ]
  }
  return { themes, out }
}

/**
 * The reading variants as attributes on the root, over either theme: `data-tint` and
 * `data-contrast`. Each block holds only the tokens it changes. Contrast comes last, so where a
 * tint and high contrast change the same token, contrast wins, as in `palette`.
 */
function variantCss(tokens) {
  const [light, dark] = tokens.color.themes.map((t) => t.id)
  const { variants } = tokens.color
  const bases = Object.fromEntries(
    [light, dark].map((id) => [id, Object.fromEntries(palette(tokens, id))]),
  )
  const all = [
    ...variants.tints.values.map((t) => ['tint', t.id, { tint: t.id }]),
    ...variants.contrast.map((c) => ['contrast', c.id, { contrast: c.id }]),
  ]
  return all
    .map(([attr, id, opts]) => {
      const per = Object.fromEntries([light, dark].map((th) => [th, palette(tokens, th, opts)]))
      const names = new Set()
      for (const th of [light, dark])
        for (const [k, v] of per[th]) if (bases[th][k] !== v) names.add(k)
      const pick = (th) => per[th].filter(([k]) => names.has(k))
      const sel = `[data-${attr}='${id}']`
      return `${sel}:not([data-theme='${dark}']) {
${decls(pick(light))}
}

[data-theme='${dark}']${sel} {
${decls(pick(dark))}
}

@media (prefers-color-scheme: dark) {
  [data-theme='system']${sel} {
${decls(pick(dark), '    ')}
  }
}`
    })
    .join('\n\n')
}

export function tokensCss(tokens) {
  const { themes, out } = themed(tokens)
  const [light, dark] = themes
  const fam = tokens.type.families
  const constant = [
    ...Object.entries(fam).map(([k, v]) => [`font-${k}`, v]),
    ...tokens.spacing.tokens.map((t) => [t.name, t.value]),
    ...tokens.radius.tokens.map((t) => [t.name, t.value]),
    ...tokens.layout.tokens.map((t) => [t.name, t.value]),
  ]
  const typeVars = []
  const typeClasses = []
  for (const g of tokens.type.groups) {
    for (const s of g.styles) {
      const style = s.fontStyle ?? 'normal'
      const font = `${style} ${s.fontWeight} ${s.fontSize}/${s.lineHeight} var(--font-${g.family})`
      typeVars.push([`type-${s.name}`, font])
      const extra = []
      if (s.letterSpacing) extra.push(`letter-spacing: ${s.letterSpacing};`)
      if (s.textTransform) extra.push(`text-transform: ${s.textTransform};`)
      typeClasses.push(
        `.t-${s.name} {\n  font: var(--type-${s.name});${extra.map((e) => `\n  ${e}`).join('')}\n}`,
      )
    }
  }
  return `${HEADER}
:root {
${decls(constant)}
${decls(typeVars)}
}

:root,
[data-theme='${light}'] {
  color-scheme: light;
${decls(out[light])}
}

[data-theme='${dark}'] {
  color-scheme: dark;
${decls(out[dark])}
}

@media (prefers-color-scheme: dark) {
  [data-theme='system'] {
    color-scheme: dark;
${decls(out[dark], '    ')}
  }
}

${variantCss(tokens)}

${typeClasses.join('\n\n')}
`
}

/** Tailwind v4 theme: utilities resolve to the same variables, so the two never disagree. */
export function tailwindTheme(tokens) {
  const colors = tokens.color.tokens.map((t) => [`color-${t.name}`, `var(--${t.name})`])
  const shadows = tokens.shadow.tokens.map((t) => [
    `shadow-${t.name.replace(/^shadow-/, '')}`,
    `var(--${t.name})`,
  ])
  const fonts = ['serif', 'sans', 'mono'].map((f) => [`font-${f}`, tokens.type.families[f]])
  const radius = tokens.radius.tokens.map((t) => [
    `radius-${t.name.replace(/^radius-/, '')}`,
    t.value,
  ])
  const spacing = tokens.spacing.tokens.map((t) => [
    `spacing-${t.name.replace(/^space-/, 's')}`,
    t.value,
  ])
  return `${HEADER}
@theme inline {
  --color-*: initial;
${decls(colors)}
${decls(shadows)}
}

@theme {
  --font-*: initial;
  --radius-*: initial;
${decls(fonts)}
${decls(radius)}
${decls(spacing)}
}
`
}

export function build() {
  const tokens = loadTokens()
  const files = {
    'src/styles/tokens.css': tokensCss(tokens),
    'src/styles/tailwind-theme.css': tailwindTheme(tokens),
  }
  for (const [path, text] of Object.entries(files)) writeFileSync(resolve(root, path), text)
  return files
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  build()
  console.log('tokens: wrote src/styles/tokens.css and src/styles/tailwind-theme.css')
}
