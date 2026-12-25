import { readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const src = resolve(__dirname, '../src')
function vueFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return vueFiles(path)
    return path.endsWith('.vue') ? [path] : []
  })
}

describe('shared controls', () => {
  // A section title is one shared style. These headings are the writer's own words or a page's
  // title, which keep a look of their own; anything new takes the shared styles.
  const OWN_LOOK = new Set([
    'BoardTimeline.vue .lane h3',
    'CanvasBinder.vue h3',
    'CanvasCommit.vue .chapter h3',
    'HomeToday.vue h2',
    'NewProjectDialog.vue .detail h3',
    'ShiroTask.vue h3',
    'StructurePicker.vue .detail h3',
    'EntryPanel.vue .head h2',
    'MapFocusPanel.vue .who h2',
    'BesidePane.vue .head h2',
    'MarkersPanel.vue h3',
    'MarkersPanel.vue h3 small',
    'ScenePage.vue .head h2',
    'publish.css .pub h2',
    'AiHistoryPage.vue .day-head h3',
    'AiHistoryDrawer.vue .head h2',
    // A note's own headings, written in its card, at the card's size (the writer's words).
    'NoteCardText.vue .note-text :deep(.scene-editor .manuscript h2)',
    'NoteCardText.vue .note-text :deep(.scene-editor .manuscript h3)',
    // Headings Shiro writes in a chat reply, in the reply's own type.
    'ChatText.vue h3',
    'ChatText.vue h4',
    // The manuscript report's editorial letter, read like a letter in the manuscript's serif.
    'ReportSheet.vue .letter h2',
    // A course's pages and its player, read like a book (docs/courses.md).
    'CoursePlayer.vue h2',
    // The welcome checklist's header, on the Practice Deck's night (docs/onboarding/checklist.md).
    'HomeWelcome.vue .title h2',
    // A deck's own pages, in the deck's serif and its own colours (docs/decks.md).
    'DeckMap.vue .col h3',
    'DeckMap.vue .col h3 small',
    'DeckPlay.vue .intro h2',
    'DeckPlay.vue .ring h3',
    'DeckPlay.vue .ring h3 small',
    'DeckPractice.vue .ask h3',
  ])
  it('gives section headings the shared style, not a font of their own', () => {
    const files = [...vueFiles(src), join(src, 'components/publish/publish.css')]
    const found: string[] = []
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      const css = file.endsWith('.vue') ? text.slice(Math.max(text.indexOf('<style'), 0)) : text
      for (const [, selector, body] of css.matchAll(/(?:^|\n)([^{}\n@][^{}]*)\{([^{}]*)\}/g)) {
        if (!/(^|\s)(font|font-size|letter-spacing|text-transform):/.test(body!)) continue
        for (const one of selector!.split(',').map((s) => s.trim().replace(/\s+/g, ' '))) {
          if (!/(^|[\s>])(h[2-5]|legend)\b/.test(one)) continue
          const name = `${basename(file)} ${one}`
          if (!OWN_LOOK.has(name)) found.push(name)
        }
      }
    }
    expect(found).toEqual([])
  })

  it('draws every select itself, never the operating system’s', () => {
    const native = vueFiles(src).filter((f) => /<select[\s>]/.test(readFileSync(f, 'utf8')))
    expect(native).toEqual([])
  })
})
