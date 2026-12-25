import { expect, test, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { boardView, fieldsFilter } from './board'
import { pickOption } from './select'

// Story analysis, phase 7 (docs/analysis section 20): a plugin brings a tracker, a script check
// and a view (the Mystery plugin), and another a calendar its own engine reads (stardates).

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.clear()
      localStorage.setItem(
        'shiro.ui',
        JSON.stringify({
          locale: 'en',
          theme: 'paper',
          editor: { view: 'scene', viewChosen: true },
        }),
      )
      sessionStorage.setItem('seeded', '1')
    }
  })
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
})

const example = (name: string) =>
  fileURLToPath(new URL(`../../../examples/plugins/${name}`, import.meta.url))

async function install(page: Page, name: string) {
  await page.goto('/#/settings/plugins')
  await page.getByTestId('plugin-folder').setInputFiles(example(name))
  await page.getByRole('dialog').getByRole('button', { name: 'Install' }).click()
  await expect(page.getByTestId('plugin-installed').first()).toBeVisible()
}

const go = (page: Page, hash: string) =>
  page.evaluate((h) => {
    location.hash = h
  }, hash)

/** Another app changes a file of a project or of the series around it. */
const outside = (page: Page, id: string, path: string, edit: (old: string) => string) =>
  page.evaluate(
    ([id, path, edit]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
        }
      ).__shiroOutside(id, path, new Function('old', `return (${edit})(old)`) as never),
    [id, path, edit.toString()] as const,
  )

test('the Mystery plugin: its tracker, a clue cited before it is found, and the clue board', async ({
  page,
}) => {
  await install(page, 'mystery')
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('radio', { name: 'List' })).toBeVisible()

  // World › Trackers lists the Mystery tracker as the plugin's.
  await go(page, '#/p/sample/world?view=trackers')
  const tracker = page.locator('section, article').filter({ hasText: 'Clues and the reveal' })
  await expect(tracker.getByTestId('tracker-plugin').first()).toHaveText('From Mystery')

  // The reader finds the torn glove in Low Tide; Joss cites it earlier, in What Joss Kept.
  await outside(page, 'tide-keepers', 'World/Characters/Rousse.md', (old) =>
    old.replace(
      /^type: character\n/m,
      'type: character\nclue:\n  - { value: torn glove, from: "[[Low Tide]]" }\n',
    ),
  )
  await outside(page, 'tide-keepers', 'World/Characters/Joss Tamberlane.md', (old) =>
    old.replace(
      /^type: character\n/m,
      'type: character\ncites:\n  - { value: torn glove, from: "[[What Joss Kept]]" }\n',
    ),
  )

  await go(page, '#/p/sample/world?view=continuity')
  await expect(page.getByRole('heading', { name: 'Checks', level: 1 })).toBeVisible()
  const finding = page.getByTestId('continuity-finding').filter({ hasText: 'torn glove' })
  await expect(finding).toHaveCount(1)
  await expect(finding).toContainText(
    'Joss Tamberlane cites “torn glove” in What Joss Kept, before the reader finds it in Low Tide.',
  )

  // Board › Charts › Clue board draws the table from the same facts.
  await go(page, '#/p/sample/board')
  await boardView(page, 'Charts')
  await pickOption(page.getByRole('combobox', { name: 'View' }), 'Clue board')
  const board = page.getByTestId('plugin-view')
  await expect(board.getByRole('row', { name: /torn glove/ })).toContainText('Rousse')
  await expect(board.getByRole('row', { name: /torn glove/ })).toContainText('Low Tide')

  // Edit fields offers the plugin's Reveal field, which becomes the project's own.
  await boardView(page, 'List')
  await fieldsFilter(page)
  await page.getByTestId('field-filter').getByRole('button', { name: 'Edit fields' }).click()
  const fields = page.getByTestId('edit-fields')
  await fields.getByRole('button', { name: 'New field' }).click()
  const offered = fields.getByTestId('plugin-fields')
  await expect(offered).toContainText('From Mystery')
  await offered.getByRole('button', { name: 'Add Reveal' }).click()
  await expect(fields.locator('[data-field="reveal"]')).toBeVisible()
  await expect(fields.getByTestId('plugin-fields')).toHaveCount(0)
})

test('a calendar read by a plugin: stardates', async ({ page }) => {
  await install(page, 'stardate')
  await page.goto('/#/p/sample/publish?section=storyTime')
  const offered = page.getByTestId('plugin-calendars')
  await expect(offered).toContainText('From Stardates')
  await offered.getByRole('button', { name: 'Add to World' }).click()
  await expect(offered).toContainText('In the World')
  await pickOption(page.getByRole('combobox', { name: 'Calendar' }), 'Stardates')
  await expect(page.getByRole('status')).toContainText('Story times are read in Stardates.')

  // The engine reads stardates. The Timeline takes the axis most scenes use, so every scene
  // moves to stardates.
  const scenes = [
    '01 Chapter 1/01 Salt Flats',
    '01 Chapter 1/02 The Ferry',
    '02 Chapter 2/01 Rousse',
    '02 Chapter 2/02 Night Crossing',
    '02 Chapter 2/03 The Letter',
    '03 Chapter 3/01 The Harbour',
    '03 Chapter 3/02 What Joss Kept',
    '03 Chapter 3/03 Low Tide',
    '04 Chapter 4/01 The Wreck',
  ]
  for (const [i, s] of scenes.entries())
    await page.evaluate(
      ([path, time]) =>
        (
          window as unknown as {
            __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
          }
        ).__shiroOutside('sample', path, (old) =>
          old.replace(/^story_time: .*$/m, `story_time: ${time}`),
        ),
      [`Manuscript/${s}.md`, `SD ${4153 + i}.7`] as const,
    )
  await go(page, '#/p/sample/board')
  await boardView(page, 'Timeline')
  await expect(page.getByRole('button', { name: 'Salt Flats, SD 4153.7' })).toBeVisible()
})

test('a plugin hears story events, and its check is told what changed', async ({ page }) => {
  await page.goto('/#/settings/plugins')
  await page
    .getByTestId('plugin-folder')
    .setInputFiles(fileURLToPath(new URL('./fixtures/story-probe', import.meta.url)))
  await page.getByRole('dialog').getByRole('button', { name: 'Install' }).click()
  await expect(page.getByTestId('plugin-installed').first()).toBeVisible()
  await page.goto('/#/p/sample/board')
  await boardView(page, 'Charts')
  const view = page.getByRole('combobox', { name: 'View' })
  const probe = page.getByTestId('plugin-view')
  const look = async () => {
    await pickOption(view, 'Appearances by chapter')
    await pickOption(view, 'Probe')
  }
  // Its first run is told every scene of the series changed.
  await expect(async () => {
    await look()
    await expect(probe).toContainText(/Changed: 12 scenes, \d+ entries/, { timeout: 1000 })
  }).toPass()

  // The Letter moves to the next day: Mara is no longer in two places at once.
  await page.evaluate(() =>
    (
      window as unknown as {
        __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
      }
    ).__shiroOutside('sample', 'Manuscript/02 Chapter 2/03 The Letter.md', (old) =>
      old.replace(/^story_time: .*$/m, 'story_time: Day 3, dawn'),
    ),
  )
  await expect(async () => {
    await look()
    await expect(probe).toContainText('Changed: 1 scenes, 0 entries', { timeout: 1000 })
    await expect(probe).toContainText('data-changed, findings-changed', { timeout: 1000 })
  }).toPass()
})
