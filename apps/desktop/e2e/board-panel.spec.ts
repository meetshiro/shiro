import { expect, test, type Page } from '@playwright/test'
import { boardView, filterBy, showField } from './board'
import { newWhiteboard } from './whiteboard'
import { clearText } from './clearText'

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
})

const card = (page: Page, title: string) =>
  page.getByRole('button', { name: new RegExp(`^${title}\\.`) })

test('the Board’s panel shows the whole project, and a card shows its scene in it', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await expect(card(page, 'Salt Flats')).toBeVisible()
  await expect(page.getByTestId('scene-page')).toHaveCount(0)

  // With no card picked, the button opens the whole project's panel, as outside the Board.
  await page.getByTestId('scene-page-toggle').click()
  await expect(page.getByTestId('scene-page').getByTestId('book-page')).toBeVisible()
  await expect(page.getByTestId('book-name-value')).toHaveText('Salt and Silence')
  await page.getByTestId('scene-page-toggle').click()
  await expect(page.getByTestId('scene-page')).toHaveCount(0)

  // A click shows the card's scene beside the Board, with its tools.
  await card(page, 'Salt Flats').click()
  const panel = page.getByTestId('scene-page')
  await expect(panel).toHaveAccessibleName('This scene')
  await expect(panel.getByTestId('scope-title')).toHaveValue('Salt Flats')
  await expect(panel.getByTestId('scene-card')).toBeVisible()
  await expect(card(page, 'Salt Flats')).toHaveAttribute('aria-current', 'true')

  // While it is open, it follows the keyboard from card to card.
  await card(page, 'Salt Flats').press('ArrowDown')
  await expect(panel.getByTestId('scope-title')).not.toHaveValue('Salt Flats')

  // Escape closes it, and so does the button in the sheet's corner, there only while it is open.
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await card(page, 'Salt Flats').click()
  await expect(panel).toBeVisible()
  await page.getByTestId('scene-page-toggle').click()
  await expect(panel).toHaveCount(0)

  // With the project's panel open, a card shows its scene, and Escape goes back to the project.
  await page.getByTestId('scene-page-toggle').click()
  await card(page, 'Salt Flats').click()
  await expect(panel.getByTestId('scope-title')).toHaveValue('Salt Flats')
  await page.keyboard.press('Escape')
  await expect(panel.getByTestId('book-page')).toBeVisible()
  await page.getByTestId('scene-page-toggle').click()
  await expect(panel).toHaveCount(0)

  // From the keyboard, through the card's menu.
  await card(page, 'Salt Flats').focus()
  await page.keyboard.press('Shift+F10')
  await page.getByTestId('card-in-panel').click()
  await expect(panel.getByTestId('scope-title')).toHaveValue('Salt Flats')

  // It follows its scene to another view, where the scene is marked.
  await boardView(page, 'List')
  await expect(panel.getByTestId('scope-title')).toHaveValue('Salt Flats')
  await expect(page.locator('tr[data-scene][aria-current="true"]')).toContainText('Salt Flats')
  // List's details show another scene there, with no dialog.
  await page.getByRole('button', { name: 'Edit details' }).nth(1).click()
  await expect(panel.getByTestId('scope-title')).not.toHaveValue('Salt Flats')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('tr[data-scene][aria-current="true"]')).not.toContainText('Salt Flats')
})

test('the panel slides in beside a card picked by the Board’s right edge, and the card stays in sight', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  // The Harbour's column is the last one in full sight at this width: the panel opens over it.
  const harbour = card(page, 'The Harbour')
  await expect(harbour).toBeVisible()
  // It slides in, rather than showing at its full width at once.
  await page.evaluate(() => {
    document.addEventListener('transitionrun', (e) => {
      const el = e.target as HTMLElement
      if (el.classList.contains('scene-drawer') && e.propertyName === 'width')
        document.body.dataset.drawerSlid = '1'
    })
  })
  await harbour.click()
  const drawer = page.locator('#sheet-side .scene-drawer')
  await expect(page.locator('body')).toHaveAttribute('data-drawer-slid', '1')
  await expect(drawer).not.toHaveClass(/scene-drawer-enter-active/)
  // The Board has moved along, so the card sits clear of the panel's edge.
  const cardBox = await harbour.boundingBox()
  const drawerBox = await drawer.boundingBox()
  expect(cardBox!.x + cardBox!.width).toBeLessThanOrEqual(drawerBox!.x)
  expect(cardBox!.x).toBeGreaterThan(0)
})

test('the Timeline and a whiteboard show a scene’s details in the panel', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await expect(card(page, 'Salt Flats')).toBeVisible()
  const panel = page.getByTestId('scene-page')

  // A new scene has no story time yet. On the Timeline it waits, dashed, after the scene before
  // it, and opens with the caret in its story time.
  const column = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  await column.getByRole('button', { name: 'New scene in Chapter 2' }).click()
  await page.getByTestId('scene-composer').fill('The station at night')
  await page.getByTestId('scene-composer').press('Enter')
  await expect(card(page, 'The station at night')).toBeVisible()
  await page.getByTestId('scene-composer').press('Escape')
  await boardView(page, 'Timeline')
  const placed = page.getByRole('button', {
    name: 'The station at night, no story time yet, after the scene before it in the book',
  })
  await placed.click()
  await expect(panel.getByTestId('scope-title')).toHaveValue('The station at night')
  const time = panel.getByRole('textbox', { name: 'Story time' })
  await expect(time).toBeFocused()
  await time.fill('Day 2, midnight')
  await time.press('Tab')
  await expect(page.getByTestId('timeline-placed')).toHaveCount(0)
  await expect(
    page.getByRole('button', { name: 'The station at night, Day 2, midnight' }),
  ).toBeVisible()

  // On a whiteboard, a scene card's Details: the Board, with the scene in the panel.
  const canvas = await newWhiteboard(page, true)
  await canvas.getByRole('button', { name: 'Lay out every scene' }).click()
  const flats = canvas.getByRole('button', { name: /^Salt Flats, scene/ })
  await flats.focus()
  await page.keyboard.press('Shift+F10')
  await page.getByRole('menuitem', { name: 'Details' }).click()
  await expect(page).toHaveURL(/\/board/)
  await expect(panel.getByTestId('scope-title')).toHaveValue('Salt Flats')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('a new scene is typed on its card, and its details are edited in the panel', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await expect(card(page, 'Salt Flats')).toBeVisible()
  const column = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  const before = await column.locator('[data-scene]').count()

  // The title is typed in place. Enter adds the scene and starts another.
  await column.getByRole('button', { name: 'New scene in Chapter 2' }).click()
  const composer = page.getByTestId('scene-composer')
  await expect(composer).toBeFocused()
  await composer.fill('The station at night')
  await composer.press('Enter')
  await expect(card(page, 'The station at night')).toBeVisible()
  await expect(column.locator('[data-scene]')).toHaveCount(before + 1)
  await expect(composer).toBeFocused()
  await expect(composer).toHaveValue('')

  // Escape cancels, and adds nothing.
  await composer.fill('Not this one')
  await composer.press('Escape')
  await expect(composer).toHaveCount(0)
  await expect(column.getByRole('button', { name: 'New scene in Chapter 2' })).toBeFocused()
  await expect(column.locator('[data-scene]')).toHaveCount(before + 1)

  // Shift and Enter add it and show it in the panel, with no dialog.
  await column.getByRole('button', { name: 'New scene in Chapter 2' }).click()
  await composer.fill('Hana reads the letter')
  await composer.press('Shift+Enter')
  await expect(composer).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const panel = page.getByTestId('scene-page')
  await expect(panel.getByTestId('scope-title')).toHaveValue('Hana reads the letter')
  await expect(card(page, 'Hana reads the letter')).toHaveAttribute('aria-current', 'true')

  // Each detail is saved as it changes.
  const details = panel.getByTestId('scene-details')
  // A new scene shows Status and offers the rest as chips, in three groups that fold.
  await expect(details.getByRole('combobox', { name: 'Place' })).toHaveCount(0)
  await showField(details, 'location')
  // Place lists World's places as it is typed, and creates one it does not have.
  const place = details.getByRole('combobox', { name: 'Place' })
  await expect(place).toBeFocused()
  await expect(details.getByRole('listbox')).toContainText('Île Basse')
  await place.fill('Rooftop')
  await expect(details.getByRole('option', { name: 'Create “Rooftop”' })).toBeVisible()
  await place.press('Enter')
  await expect(page.locator('[data-scene]', { hasText: 'Rooftop' })).toHaveCount(1)
  await expect(details.getByTestId('picker-place').locator('.tag')).toHaveText(['Rooftop'])

  // In the scene takes several names from World's characters, filtered as they are typed.
  await showField(details, 'cast')
  const cast = details.getByRole('combobox', { name: 'In the scene' })
  await cast.fill('tam')
  await expect(details.getByRole('option').first()).toHaveText('Joss Tamberlane')
  await cast.press('Enter')
  await cast.fill('Mar')
  await cast.press('Enter')
  const tags = details.getByTestId('picker-cast').locator('.tag')
  await expect(tags).toHaveText(['Joss Tamberlane', 'Mara Vey'])
  await cast.press('Backspace')
  await expect(tags).toHaveText(['Joss Tamberlane'])
  // Nothing typed and nothing highlighted: Enter leaves the field and adds nothing.
  await expect(details.getByRole('listbox')).toBeVisible()
  await cast.press('Enter')
  await expect(cast).not.toBeFocused()
  await expect(tags).toHaveText(['Joss Tamberlane'])
  // The point of view is not offered again in the cast, where choosing it would show nothing.
  await details.getByRole('button', { name: 'Add Point of view' }).click()
  const pov = details.getByRole('combobox', { name: 'Point of view' })
  await pov.fill('Mara')
  await pov.press('Enter')
  await expect(details.getByTestId('picker-pov').locator('.tag')).toHaveText(['Mara Vey'])
  await cast.click()
  await expect(details.getByRole('option', { name: 'Mara Vey' })).toHaveCount(0)
  // The list ends on New character: it asks for a name, and Enter creates and adds it.
  await details.getByRole('option', { name: 'New character' }).click()
  await expect(cast).toBeFocused()
  await expect(cast).toHaveAttribute('placeholder', 'New character: type its name')
  await cast.fill('Ines Arly')
  await expect(details.getByRole('option')).toHaveText(['Create “Ines Arly”'])
  await cast.press('Enter')
  await expect(tags).toHaveText(['Joss Tamberlane', 'Ines Arly'])
  await expect(tags.last()).not.toHaveClass(/loose/)
  // Escape leaves the field too, even with the list open.
  await cast.press('Escape')
  await expect(cast).not.toBeFocused()
  // Away from the field, the names keep to their line: no empty line is left under them.
  await details.getByTestId('synopsis-view').focus()
  const castBox = (await details.getByTestId('picker-cast').boundingBox())!
  const lastTag = (await tags.last().boundingBox())!
  expect(castBox.y + castBox.height - (lastTag.y + lastTag.height)).toBeLessThan(8)
  // The synopsis reads as a line until it is chosen, then is a text box.
  await expect(details.getByRole('textbox', { name: 'Description' })).toHaveCount(0)
  await details.getByTestId('synopsis-view').click()
  const synopsis = details.getByRole('textbox', { name: 'Description' })
  // Cancel drops what was typed.
  await synopsis.fill('Not this.')
  await details.getByTestId('synopsis-cancel').click()
  await expect(synopsis).toHaveCount(0)
  await expect(details.getByTestId('synopsis-view')).not.toHaveText('Not this.')
  // Ctrl/⌘+Enter saves.
  await details.getByTestId('synopsis-view').click()
  await synopsis.fill('She finally opens it.')
  await synopsis.press('ControlOrMeta+Enter')
  await expect(details.getByTestId('synopsis-view')).toHaveText('She finally opens it.')
  await expect(card(page, 'Hana reads the letter')).toHaveAccessibleName(
    'Hana reads the letter. She finally opens it.',
  )
  // @ offers the people in the book in the rich box too; Enter picks a name rather than saving.
  await page.evaluate(() => {
    const app = (
      document.querySelector('#app') as unknown as {
        __vue_app__: { config: { globalProperties: { $pinia: { _s: Map<string, unknown> } } } }
      }
    ).__vue_app__
    const presence = app.config.globalProperties.$pinia._s.get('presence') as {
      people: Map<string, { name: string; colour: string }>
    }
    presence.people = new Map([['u1', { name: 'Joss Tamberlane', colour: 'gray' }]])
  })
  await details.getByTestId('synopsis-view').click()
  await synopsis.press('ControlOrMeta+End')
  await synopsis.pressSequentially(' Ask @Jo')
  await expect(page.getByTestId('mention-menu')).toContainText('Joss Tamberlane')
  await synopsis.press('Enter')
  await expect(page.getByTestId('mention-menu')).toHaveCount(0)
  await expect(synopsis).toContainText('Ask @Joss')
  await synopsis.press('ControlOrMeta+Enter')
  await expect(synopsis).toHaveCount(0)
  await expect(details.getByTestId('synopsis-view')).toContainText('Ask @Joss')
  await showField(details, 'keywords')
  const keywords = details.getByRole('combobox', { name: 'Keywords' })
  await keywords.fill('letter')
  await keywords.press('Enter')
  await expect(details.getByTestId('scene-keywords')).toContainText('letter')

  // A target takes digits only, grouped as typed; the browser offers nothing to fill it.
  await showField(details, 'target')
  const target = details.getByRole('textbox', { name: 'Target words' })
  await expect(target).toHaveAttribute('autocomplete', 'off')
  await target.pressSequentially('1k5o00')
  await expect(target).toHaveValue('1,500')
  // Enter keeps the value and leaves the field.
  await target.press('Enter')
  await expect(target).not.toBeFocused()
  // Escape leaves it as well, keeping what was typed.
  await target.fill('1800')
  await target.press('Escape')
  await expect(target).not.toBeFocused()
  await expect(panel).toBeVisible()
  // The scene's words are a row of Writing, measured against the target; nothing to fill in.
  await expect(details.getByTestId('scene-words')).toContainText(/^Words\s*\d[\d,]* \/ 1,800$/)
  await expect(details.getByTestId('add-words')).toHaveCount(0)
  // A group folds away.
  await details.getByTestId('group-writing').click()
  await expect(target).toBeHidden()
  await expect(details.getByTestId('group-writing')).toHaveAttribute('aria-expanded', 'false')
  await details.getByTestId('group-writing').click()
  await expect(target).toBeVisible()

  // The heading renames the scene.
  const title = panel.getByTestId('scope-title')
  await title.fill('Hana finds the letter')
  await title.press('Enter')
  await expect(card(page, 'Hana finds the letter')).toBeVisible()
  await expect(card(page, 'Hana reads the letter')).toHaveCount(0)
})

test('the header filters from one menu, keeps other views under More, and has no search', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await expect(card(page, 'Salt Flats')).toBeVisible()
  const all = await page.locator('[data-scene]').count()

  // Finding a scene by its words is the project's search, in the rail.
  await expect(page.getByRole('searchbox')).toHaveCount(0)
  await expect(page.getByTestId('project-search')).toBeVisible()

  const pov = await filterBy(page, 'pov')
  await pov.getByRole('menuitemcheckbox').first().click()
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-filter="menu"]')).toContainText('1')
  await expect.poll(() => page.locator('[data-scene]').count()).toBeLessThan(all)

  await boardView(page, 'Grid')
  await expect(page.getByTestId('board-more')).toHaveText(/Grid/)
  await expect(page.getByRole('radio', { name: 'Cards' })).toHaveAttribute('aria-checked', 'false')
  await boardView(page, 'Cards')
  await expect(page.getByTestId('board-more')).toHaveText(/Tools/)
})

test('every chapter column has the width the writer sets from any column edge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 2400, height: 900 })
  await page.goto('/#/p/sample/board')
  const column = page.locator('.columns > .column').first()
  await expect(column).toBeVisible()
  expect((await column.boundingBox())!.width).toBe(272)
  // A narrow window keeps the width: the columns scroll.
  await page.setViewportSize({ width: 1000, height: 900 })
  await expect.poll(async () => (await column.boundingBox())!.width).toBe(272)
  // The grip on a heading's edge widens every column, by keyboard or drag.
  const grip = page.getByTestId('column-grip').first()
  await grip.focus()
  await grip.press('ArrowRight')
  await expect.poll(async () => (await column.boundingBox())!.width).toBe(296)
  const b = (await grip.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2 + 40, b.y + b.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect.poll(async () => (await column.boundingBox())!.width).toBe(336)
  // Remembered on this device.
  await page.reload()
  await expect.poll(async () => (await column.boundingBox())!.width).toBe(336)
  // A double-click puts it back.
  await page.getByTestId('column-grip').first().dblclick()
  await expect.poll(async () => (await column.boundingBox())!.width).toBe(272)
})

test('the description sits under the details, and a long one fades out until it is opened', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  const column = page.getByRole('listitem', { name: 'Chapter 2', exact: true })
  await column.getByRole('button', { name: 'New scene in Chapter 2' }).click()
  const composer = page.getByTestId('scene-composer')
  await composer.fill('The Monoprix')
  await composer.press('Shift+Enter')
  const details = page.getByTestId('scene-page').getByTestId('scene-details')

  // Under the groups, so a long description never moves Status or Label.
  const lead = details.getByTestId('scene-lead')
  const organise = details.getByTestId('group-organise')
  expect((await lead.boundingBox())!.y).toBeGreaterThan((await organise.boundingBox())!.y)

  // A short one shows whole, with nothing to open.
  const view = details.getByTestId('synopsis-view')
  await view.click()
  const box = details.getByRole('textbox', { name: 'Description' })
  await box.fill('Chloé leaves him in a Monoprix.')
  await box.press('ControlOrMeta+Enter')
  await expect(view).toHaveText('Chloé leaves him in a Monoprix.')
  await expect(details.getByTestId('synopsis-more')).toHaveCount(0)

  // A long one shows five whole lines, fading out, and Show all opens the rest to read.
  const long = Array.from(
    { length: 12 },
    (_, i) =>
      `Line ${i + 1}: between the yogurts and the cheese, he leaves the Comté on the shelf.`,
  ).join('\n')
  await view.click()
  await clearText(box)
  await box.fill(long)
  await box.press('ControlOrMeta+Enter')
  const more = details.getByTestId('synopsis-more')
  await expect(more).toHaveText('Show all')
  await expect(more).toHaveAttribute('aria-expanded', 'false')
  const shut = (await view.boundingBox())!.height
  expect(shut).toBeLessThanOrEqual(5 * 20 + 6 + 1)
  await more.click()
  await expect(more).toHaveText('Show less')
  expect((await view.boundingBox())!.height).toBeGreaterThan(shut * 2)
  await more.click()
  await expect(more).toHaveText('Show all')

  // Chosen, it opens whole as a box to edit, with no Show all under it.
  await view.click()
  await expect(box).toHaveText(long, { useInnerText: true })
  await expect(more).toHaveCount(0)
  expect((await box.boundingBox())!.height).toBeGreaterThan(shut * 2)
  await details.getByTestId('synopsis-cancel').click()
  await expect(more).toHaveText('Show all')
})
