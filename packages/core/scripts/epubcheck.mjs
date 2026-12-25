// Compiles sample books to EPUB and checks each with EPUBCheck (W3C):
//   EPUBCHECK_JAR=/path/to/epubcheck.jar pnpm --filter @shiro/core epubcheck
// Exits non-zero when EPUBCheck reports an error or a warning.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createJiti } from 'jiti'

const jar = process.env.EPUBCHECK_JAR
if (!jar) {
  console.error('Set EPUBCHECK_JAR to the path of epubcheck.jar.')
  process.exit(2)
}
const jiti = createJiti(import.meta.url)
const core = await jiti.import('../src/index.ts')
const { sampleVault } = await jiti.import('../test/fixtures/book.ts')

// A 1 x 1 PNG stands in for a cover.
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  ),
  (c) => c.charCodeAt(0),
)
const dir = mkdtempSync(join(tmpdir(), 'shiro-epub-'))
const cases = [
  { name: 'kdp-en', lang: 'en', preset: 'kdp-ebook', cover: true, notes: 'chapter' },
  { name: 'ebook-fr', lang: 'fr', preset: 'ebook', cover: false, notes: 'book' },
]
let failed = 0
for (const c of cases) {
  const vault = await sampleVault(c.lang)
  const settings = { ...core.presetSettings(c.preset, c.lang), notes: c.notes, dropCaps: true }
  const book = core.buildBook({
    vault,
    settings,
    publish: {
      author: 'Ada Lark',
      ebookIsbn: '978-0-306-40615-7',
      dedication: 'For *M.*',
      aboutAuthor: 'Ada Lark lives by the sea.',
      newsletter: { url: 'https://example.com/news' },
      alsoBy: ['The Drowned Bell'],
      description: 'A storm, a ferry, a woman waiting.',
      keywords: ['sea', 'storm'],
    },
    series: {
      name: 'The Tide Keepers',
      number: 2,
      books: [{ title: 'The Drowned Bell' }, { title: vault.project.title, current: true }],
    },
  })
  const bytes = core.toEpub(
    book,
    settings,
    c.cover ? { cover: { data: PNG, type: 'image/png' } } : {},
  )
  const file = join(dir, `${c.name}.epub`)
  writeFileSync(file, bytes)
  try {
    const out = execFileSync('java', ['-jar', jar, file, '--failonwarnings'], {
      encoding: 'utf8',
      stdio: 'pipe',
    })
    console.log(`pass  ${c.name}\n${out.trim().split('\n').slice(-2).join('\n')}`)
  } catch (e) {
    failed++
    console.error(`FAIL  ${c.name}\n${e.stdout ?? ''}${e.stderr ?? ''}`)
  }
}
process.exit(failed ? 1 : 0)
