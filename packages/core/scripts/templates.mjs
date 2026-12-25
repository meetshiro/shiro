// Bundles the built-in templates (packages/core/templates/**) into
// src/templates/builtin-templates.ts, so every build carries them: the Vite apps, the CLI bundle
// and the server. Run after adding or editing a built-in template:
//   pnpm --filter @shiro/core templates
// A test fails when the generated file and the folder disagree.
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import * as prettier from 'prettier'

const root = new URL('../templates/', import.meta.url)
const out = {}
for (const f of (await readdir(root, { recursive: true })).sort())
  if (/\.(md|yaml|json)$/.test(f))
    out[f.split('\\').join('/')] = await readFile(new URL(f, root), 'utf8')
const body = `// Generated from packages/core/templates by \`pnpm --filter @shiro/core templates\`; do not edit by hand.

/** Shiro's own templates, by path: project templates are folders, the others one file each. */
export const BUILTIN_TEMPLATE_FILES: Record<string, string> = ${JSON.stringify(out, null, 2)}
`
const target = new URL('../src/templates/builtin-templates.ts', import.meta.url)
const options = await prettier.resolveConfig(fileURLToPath(target))
await writeFile(target, await prettier.format(body, { ...options, parser: 'typescript' }))
console.log(
  `${Object.keys(out).length} built-in template files written to src/templates/builtin-templates.ts`,
)
