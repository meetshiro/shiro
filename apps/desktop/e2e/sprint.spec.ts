import { expect, test, type Page } from '@playwright/test'

const mod = process.platform === 'darwin' ? 'Meta' : 'Control'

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
  await page.clock.install()
})

const text = (page: Page) => page.getByRole('textbox', { name: /^Text of/ })
// At rest the sprint is in Focus's menu (its ⌄); the timer shows in the header while it is set up
// or running.
async function openSetup(page: Page) {
  await page.getByTestId('focus-more').click()
  await page.getByTestId('focus-menu-sprint').click()
}
// While a sprint runs the timer is a ring, named after the time left and the words.
const pill = (page: Page) => page.getByRole('button', { name: /^(\d+:\d\d left|Time is up), / })
const setup = (page: Page) => page.getByRole('dialog', { name: 'Writing sprint' })

async function startSprint(page: Page, opts: { target?: string; breaks?: boolean } = {}) {
  await expect(text(page)).toBeFocused()
  await openSetup(page)
  const pop = setup(page)
  // The dial: Home is 5 minutes, one step up is 10.
  const dial = pop.getByRole('slider', { name: 'Length' })
  await dial.focus()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowUp')
  await expect(dial).toHaveAttribute('aria-valuenow', '10')
  if (opts.target) await pop.getByRole('textbox', { name: 'Word target' }).fill(opts.target)
  if (opts.breaks) {
    await pop.getByRole('radio', { name: 'Cycle with breaks' }).click()
    await pop.getByRole('textbox', { name: 'Sprints in the cycle' }).fill('2')
  }
  // The chime is the bell in the corner: off for the tests.
  const bell = pop.getByTestId('sprint-chime')
  if ((await bell.getAttribute('aria-pressed')) === 'true') await bell.click()
  await pop.getByRole('button', { name: /^Start (10-minute sprint|2 × 10 minutes)/ }).click()
  await expect(pill(page)).toHaveAttribute('aria-label', /^(10:00|9:\d\d) left/)
}

test('a sprint counts the words typed, then sums up and shows in Home', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await startSprint(page, { target: '5' })
  await expect(page.getByTestId('sprint-ring')).toBeVisible()
  // The time left is in the window's title, so it shows from other apps.
  await expect(page).toHaveTitle(/^(10:00|9:\d\d) · /)

  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' Six more words for the sprint.')
  await expect(pill(page)).toHaveAttribute('aria-label', /6 of 5 words/)
  await pill(page).click()
  const running = page.getByRole('dialog').filter({ hasText: 'End sprint' })
  await expect(running).toContainText('6 of 5 words')
  await expect(running).toContainText(/words? ahead of pace/)
  await page.keyboard.press('Escape')

  await page.clock.fastForward('10:00')
  const summary = page.getByRole('dialog', { name: 'Sprint done' })
  await expect(summary).toContainText('6 words')
  await expect(summary.getByTestId('sprint-target')).toContainText('6 of 5 words')
  await expect(summary).toContainText('1 past the target.')
  await expect(summary.getByTestId('sprint-minutes')).toBeVisible()
  await expect(summary).toContainText(/Today: \d+ of [\d,]+ words/)
  // Where the writer stopped: the last sentence of the scene.
  await expect(summary.getByTestId('sprint-stopped')).toContainText(
    'Six more words for the sprint.',
  )
  await summary.getByRole('button', { name: 'Done' }).click()
  await expect(pill(page)).toHaveCount(0)
  await expect(page).not.toHaveTitle(/^\d+:\d\d · /)

  // Write's header names nothing: Home is the heron at the top of the rail.
  await page.getByTestId('rail-home').click()
  await page.getByRole('link', { name: 'See progress' }).click()
  await expect(page.getByText('words in sprints')).toBeVisible()
  await expect(page.getByText('10 min · 6 words')).toBeVisible()
})

test('time running out mid-sentence waits for the sentence to end', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await startSprint(page)
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  // To the last second or so: the time left is read off the ring, real time having passed too.
  await page.clock.fastForward('09:50')
  const label = (await pill(page).getAttribute('aria-label')) ?? ''
  const left = Number(/^0:(\d\d) left/.exec(label)?.[1] ?? '1')
  if (left > 1) await page.clock.fastForward((left - 1) * 1000)
  await page.keyboard.type(' And then the tide')
  await page.clock.runFor(2000)
  const summary = page.getByRole('dialog', { name: 'Sprint done' })
  await expect(pill(page)).toHaveAttribute('aria-label', /^Time is up, finish your sentence/)
  await expect(summary).toHaveCount(0)
  await page.keyboard.type(' turned.')
  await page.clock.runFor(1000)
  await expect(summary).toBeVisible()
  await expect(summary.getByTestId('sprint-stopped')).toContainText('And then the tide turned.')
})

test('the words a sprint missed carry into the next one', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await startSprint(page, { target: '50' })
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' Ten words and no more for this short sprint here.')
  await page.clock.fastForward('10:00')
  const summary = page.getByRole('dialog', { name: 'Sprint done' })
  await expect(summary.getByTestId('sprint-target')).toContainText('10 of 50 words')
  await expect(summary.getByTestId('sprint-carry')).toBeChecked()
  await summary.getByRole('button', { name: 'Another sprint, 40 words to go' }).click()
  await expect(pill(page)).toHaveAttribute('aria-label', /0 of 40 words/)
  // The plan keeps its own target: the next setup offers 50 again.
  await pill(page).click()
  await page.getByRole('dialog').getByRole('button', { name: 'End sprint' }).click()
  await page
    .getByRole('dialog', { name: 'Sprint done' })
    .getByRole('button', { name: 'Done' })
    .click()
  await openSetup(page)
  await expect(setup(page).getByRole('textbox', { name: 'Word target' })).toHaveValue('50')
})

test('with breaks, the summary counts down to the next sprint', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await startSprint(page, { breaks: true })

  await page.clock.fastForward('10:00')
  const summary = page.getByRole('dialog', { name: 'Sprint done' })
  await expect(summary).toContainText(/The next sprint starts in [45]:\d\d/)
  await summary.getByRole('button', { name: 'Skip break' }).click()

  await pill(page).click()
  // While a sprint runs the popover is named after the pill: the time left and the words.
  const pop = page.getByRole('dialog').filter({ hasText: 'End sprint' })
  await expect(pop).toContainText('Sprint 2 of 2')
  await pop.getByRole('button', { name: 'Pause' }).click()
  await expect(pill(page)).toHaveClass(/paused/)
  await expect(pop).toContainText('Paused')
  await pop.getByRole('button', { name: 'End sprint' }).click()
  await expect(page.getByRole('dialog', { name: 'Sprint done' })).toContainText('This cycle')
})

test('Stop during the break ends the cycle and closes the summary', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await startSprint(page, { breaks: true })
  await page.clock.fastForward('10:00')
  const summary = page.getByRole('dialog', { name: 'Sprint done' })
  await summary.getByRole('button', { name: 'Stop' }).click()
  await expect(summary).toHaveCount(0)
  // Nothing running: the timer leaves the line under the text.
  await expect(pill(page)).toHaveCount(0)
})

test('Cmd+K opens the sprint setup, from another lens too, and ends a sprint', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await expect(
    page.getByTestId('card-alternatives').or(page.getByText('Low Tide')).first(),
  ).toBeVisible()
  await page.keyboard.press(`${mod}+k`)
  await page.getByRole('combobox').fill('sprint')
  await page.getByRole('option', { name: /Writing sprint…/ }).click()
  await expect(page).toHaveURL(/\/write/)
  const pop = setup(page)
  await expect(pop.getByRole('slider', { name: 'Length' })).toHaveAttribute('aria-valuenow', '25')
  await pop.getByRole('button', { name: /^Start 25-minute sprint/ }).click()
  await expect(pill(page)).toHaveAttribute('aria-label', /^(25:00|24:\d\d) left/)
  await page.keyboard.press(`${mod}+k`)
  await page.getByRole('combobox').fill('sprint')
  await page.getByRole('option', { name: /End the sprint/ }).click()
  await expect(pill(page)).toHaveCount(0)
})

test('the Board shows no timer or goal ring, only a sprint already running', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await startSprint(page)
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('button', { name: /^Daily goal \d+%/ })).toHaveCount(0)
  // The running sprint follows the writer, so it can be paused or ended from here.
  await pill(page).click()
  await page.getByRole('dialog').getByRole('button', { name: 'End sprint' }).click()
  await page
    .getByRole('dialog', { name: 'Sprint done' })
    .getByRole('button', { name: 'Done' })
    .click()
  await expect(pill(page)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Writing sprint' })).toHaveCount(0)
})

test('the dial sets the length, the target takes digits only, and the plan comes back', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(text(page)).toBeFocused()
  await openSetup(page)
  const pop = setup(page)
  const dial = pop.getByRole('slider', { name: 'Length' })
  await expect(dial).toHaveAttribute('aria-valuenow', '25')
  await dial.focus()
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown')
  await expect(dial).toHaveAttribute('aria-valuetext', '10 minutes')
  await expect(pop.getByRole('button', { name: /^Start 10-minute sprint/ })).toBeVisible()

  // Letters are refused; a paste keeps its digits; the arrows step to round numbers.
  const field = pop.getByRole('textbox', { name: 'Word target' })
  await field.click()
  await page.keyboard.type('2a0b')
  await expect(field).toHaveValue('20')
  await expect(pop.getByRole('status')).toHaveText('Numbers only')
  await page.keyboard.press('ArrowUp')
  await expect(field).toHaveValue('50')
  await page.keyboard.press('Enter')
  await expect(pill(page)).toHaveAttribute('aria-label', /^(10:00|9:\d\d) left, 0 of 50 words/)

  await pill(page).click()
  await page.getByRole('dialog').getByRole('button', { name: 'End sprint' }).click()
  await page
    .getByRole('dialog', { name: 'Sprint done' })
    .getByRole('button', { name: 'Done' })
    .click()
  // Next time, the dial opens on 10 minutes and 50 words.
  await openSetup(page)
  await expect(pop.getByRole('slider', { name: 'Length' })).toHaveAttribute('aria-valuenow', '10')
  await expect(pop.getByRole('textbox', { name: 'Word target' })).toHaveValue('50')
})

test('a note left after a sprint greets the writer in the scene and on Home', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await startSprint(page)
  await text(page).click()
  await page.keyboard.press(`${mod}+End`)
  await page.keyboard.type(' A few words before the note.')
  await page.clock.fastForward('10:00')
  const summary = page.getByRole('dialog', { name: 'Sprint done' })
  await summary.getByTestId('sprint-add-note').click()
  await summary.getByTestId('sprint-note').fill('Mara opens the cabin. Not the dog yet.')
  await summary.getByRole('button', { name: 'Done' }).click()
  await expect(summary).toHaveCount(0)

  // Back to the scene later: the note is the first thing above the text, until dismissed.
  await page.goto('/#/p/sample/write?scene=SAMPLE0301')
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  const note = page.getByTestId('session-note')
  await expect(note).toContainText('Last time: Mara opens the cabin. Not the dog yet.')

  // Write's header names nothing: Home is the heron at the top of the rail.
  await page.getByTestId('rail-home').click()
  await expect(page.getByTestId('home-note')).toContainText('Mara opens the cabin')

  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await note.getByRole('button', { name: 'Dismiss' }).click()
  await expect(note).toHaveCount(0)
})

test('a sprint ended at once with nothing written is not kept, so it takes no note', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0303')
  await expect(page.getByRole('textbox', { name: 'Scene title' })).toHaveValue('Low Tide')
  await startSprint(page)
  await pill(page).click()
  await page.getByRole('dialog').getByRole('button', { name: 'End sprint' }).click()
  const summary = page.getByRole('dialog', { name: 'Sprint done' })
  await expect(summary).toContainText('0 words')
  await expect(summary.getByTestId('sprint-add-note')).toHaveCount(0)
  await expect(summary.getByTestId('sprint-note')).toHaveCount(0)
})
