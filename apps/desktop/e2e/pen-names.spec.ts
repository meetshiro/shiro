import { expect, test } from '@playwright/test'
import { pickOption, expectValue } from './select'

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNgYGD4DwABBAEAwS2OUAAAAABJRU5ErkJggg==',
  'base64',
)

// Pen names (docs/pen-names): made in Settings, given to a book in Publish › Details, and followed
// by the book's details when they change.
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

test('a pen name made in Settings becomes the book’s author and follows a rename', async ({
  page,
}) => {
  await page.goto('/#/settings/penNames')
  const you = page.getByTestId('you')
  await expect(you.getByTestId('pen-names-empty')).toBeVisible()
  await you.getByTestId('pen-name-new').click()
  const name = you.getByTestId('pen-name-name')
  await expect(name).toBeFocused()
  await name.fill('Mara Vell')
  await name.blur()
  // Details rest as text, as in Publish › Details, and turn into a field when clicked.
  await you.getByTestId('pen-name-bio-value').click()
  await you.getByTestId('pen-name-bio').fill('Mara Vell writes by the sea.')
  await you.getByTestId('pen-name-bio').blur()
  await expect(you.getByTestId('pen-name-item')).toHaveText(/Mara Vell/)
  await expect(you).toContainText('Saved on this computer.')

  // The book takes it in Details.
  await page.goto('/#/p/sample/publish?section=details')
  const select = page.getByTestId('publish-pen-select')
  await pickOption(select, { label: 'Mara Vell' })
  await expect(page.getByTestId('publish-pen-name')).toContainText('Chosen for this book')
  const about = page.getByTestId('publish-about')
  await expect(about).toContainText('Mara Vell writes by the sea.')
  await expect(about).toContainText('Mara Vell’s English bio')
  await expect(page.getByTestId('publish-copyright')).toContainText('Mara Vell')

  // A bio for this book only.
  await about.getByTestId('publish-bio-value').click()
  await about.getByTestId('publish-bio').fill('Written for this book.')
  await about.getByTestId('publish-bio').blur()
  await expect(about).toContainText('Set for this book')

  // A rename in Settings reaches the open book.
  await page.getByRole('button', { name: 'Edit pen name' }).click()
  await expect(you.getByTestId('pen-name-name-value')).toHaveText('Mara Vell')
  await you.getByTestId('pen-name-name-value').click()
  await you.getByTestId('pen-name-name').fill('Mara Vell-Ross')
  await you.getByTestId('pen-name-name').blur()
  await expect(you.getByTestId('pen-name-tab-books')).toHaveText('Books (1)')
  await expect(you.getByTestId('pen-name-delete')).toBeDisabled()
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('publish-copyright')).toContainText('Mara Vell-Ross')
  await expect(page.getByTestId('publish-about').getByTestId('publish-bio-value')).toHaveText(
    'Written for this book.',
  )
})

test('a series’ pen name reaches its books', async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('pens')) return
    sessionStorage.setItem('pens', '1')
    localStorage.setItem(
      'shiro.penNames',
      JSON.stringify({
        list: [
          {
            id: 'pn_AAAAAAAAAAAAAAAA',
            name: 'J. K. Ashdown',
            bio: {},
            alsoBy: ['The Grey Tower'],
            links: [],
            rev: 1,
          },
        ],
      }),
    )
  })
  await page.goto('/#/p/sample/publish?section=series')
  await pickOption(page.getByTestId('series-pen-select'), { label: 'J. K. Ashdown' })
  await expect(page.getByTestId('series-pen-select')).toBeEnabled()
  await page.goto('/#/p/sample/publish?section=details')
  await expectValue(page.getByTestId('publish-pen-select'), 'pn_AAAAAAAAAAAAAAAA')
  await expect(page.getByTestId('publish-pen-name')).toContainText('From the series')
  await expect(page.getByTestId('publish-authored')).toContainText('The Grey Tower')
})

test('the first pen name is typed on the empty page and keeps that name', async ({ page }) => {
  await page.goto('/#/settings/penNames')
  const you = page.getByTestId('you')
  const empty = you.getByTestId('pen-names-empty')
  await expect(empty).toContainText('One writer, many names')
  await empty.getByTestId('pen-name-first').fill('Elsa Brune')
  // The empty card in the fan takes the name as it is typed.
  await expect(empty).toContainText('Elsa Brune')
  await empty.getByTestId('pen-name-first').press('Enter')
  await expect(you.getByTestId('pen-name-item')).toHaveText(/Elsa Brune/)
  await expect(you.getByTestId('pen-name-name-value')).toHaveText('Elsa Brune')
})

test('a pen name’s empty details wait as chips until they are added', async ({ page }) => {
  await page.goto('/#/settings/penNames')
  const you = page.getByTestId('you')
  await you.getByTestId('pen-names-empty').getByTestId('pen-name-first').fill('Elsa Brune')
  await you.getByTestId('pen-name-first').press('Enter')
  // The sort name is worked out from the name until one is given.
  await expect(you.getByTestId('pen-name-sort-value')).toHaveText('Brune, Elsa')

  // The copyright holder waits as a chip, and its row stays once it has a value.
  await expect(you.getByTestId('pen-name-copyright-value')).toHaveCount(0)
  await you.getByTestId('pen-name-add-copyright').click()
  await you.getByTestId('pen-name-copyright').fill('Brune Books Ltd')
  await you.getByTestId('pen-name-copyright').press('Enter')
  await expect(you.getByTestId('pen-name-copyright-value')).toHaveText('Brune Books Ltd')
  await expect(you.getByTestId('pen-name-add-copyright')).toHaveCount(0)

  // A chip left empty goes back to being a chip.
  await you.getByTestId('pen-name-add-also-by').click()
  await you.getByTestId('pen-name-also-by').press('Escape')
  await expect(you.getByTestId('pen-name-add-also-by')).toBeVisible()

  // A link is a row of its own, its address shown without the https.
  await you.getByTestId('pen-name-add-link').click()
  await you.getByTestId('pen-name-link-url').fill('elsabrune.com')
  await you.getByTestId('pen-name-link-url').press('Enter')
  const row = you.getByTestId('pen-name-link-row')
  await expect(row).toHaveCount(1)
  await expect(row).toContainText('Website')
  await expect(row).toContainText('elsabrune.com')
  await row.getByRole('button', { name: 'Remove https://elsabrune.com' }).click()
  await expect(row).toHaveCount(0)
})

test('a pen name’s photo is shown as the cover is: a card to click or drop on', async ({
  page,
}) => {
  await page.goto('/#/settings/penNames')
  const you = page.getByTestId('you')
  await you.getByTestId('pen-name-new').click()
  await you.getByTestId('pen-name-name').fill('Mara Vell')
  await you.getByTestId('pen-name-name').blur()

  // Empty, the whole card is the button, with no separate Add under it.
  const choose = you.getByTestId('pen-name-photo-upload')
  await expect(choose).toContainText('No photo yet')
  await expect(choose).toContainText('Drop an image or click to choose')
  await expect(you.getByRole('button', { name: 'Add a photo' })).toHaveCount(0)

  await you.getByTestId('pen-name-photo-input').setInputFiles({
    name: 'mara.png',
    mimeType: 'image/png',
    buffer: PNG,
  })
  const photo = you.getByRole('img', { name: 'Photo of Mara Vell' })
  await expect(photo).toBeVisible()
  await expect(you.getByTestId('pen-name-photo-upload')).toHaveAccessibleName('Replace')

  await you.locator('.photo').getByRole('button', { name: 'Remove' }).click()
  await expect(photo).toHaveCount(0)
  await expect(you.getByTestId('pen-name-photo-upload')).toContainText('No photo yet')
})
