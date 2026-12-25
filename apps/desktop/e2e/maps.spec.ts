import { expect, test, type Page } from '@playwright/test'
import { pickOption } from './select'

// Story analysis, phase 6 (docs/analysis section 19): a media board becomes a map with pins,
// zones and routes; maps nest; Journeys draw a character's path; a place's entry shows On map;
// and the travel-time check finds someone who rides 300 km of road in a day at 40 km a day.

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

const go = (page: Page, hash: string) =>
  page.evaluate((h) => {
    location.hash = h
  }, hash)

/** Another app writes a file of a project or of the series around it. */
const outside = (page: Page, id: string, path: string, text: string) =>
  page.evaluate(
    ([id, path, text]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: string) => Promise<void>
        }
      ).__shiroOutside(id, path, text),
    [id, path, text] as const,
  )

/** Another app changes lines of a scene's front matter. */
const scene = (page: Page, path: string, lines: Record<string, string>) =>
  page.evaluate(
    ([path, lines]) =>
      (
        window as unknown as {
          __shiroOutside: (id: string, p: string, t: (old: string) => string) => Promise<void>
        }
      ).__shiroOutside('sample', path, (old) => {
        let out = old
        for (const [k, v] of Object.entries(lines))
          out = new RegExp(`^${k}: .*$`, 'm').test(out)
            ? out.replace(new RegExp(`^${k}: .*$`, 'm'), `${k}: ${v}`)
            : out.replace(/^---\n/, `---\n${k}: ${v}\n`)
        return out
      }),
    [path, lines] as const,
  )

const place = (id: string, name: string, extra = '') =>
  `---\nid: ${id}\ntype: place\n${extra}---\n\n${name}.\n`
const IMAGE = 'World/Media/assets/Map of Port Laurent.svg'

test('a rider who covers 300 km of road in one day at 40 km a day gets a finding', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('radio', { name: 'List' })).toBeVisible()
  await outside(page, 'tide-keepers', 'World/Places/Carrow.md', place('SAMPLEW080', 'Carrow'))
  await outside(page, 'tide-keepers', 'World/Places/Hollin.md', place('SAMPLEW081', 'Hollin'))
  // A road map: 840 km across, the road from Carrow to Hollin 300 km long.
  const b = 0.1 + 300 / 840
  await outside(
    page,
    'tide-keepers',
    'World/Media/The Road North.board.json',
    JSON.stringify({
      id: 'SAMPLEMAP01',
      name: 'The Road North',
      links: [],
      items: [{ id: 'i1', file: IMAGE, caption: 'The Road North', type: 'image', w: 2, h: 2 }],
      map: {
        v: 1,
        image: IMAGE,
        aspect: 1,
        scale: { width: 840, unit: 'km' },
        pins: [
          { id: 'p1', entry: 'SAMPLEW080', x: 0.1, y: 0.5 },
          { id: 'p2', entry: 'SAMPLEW081', x: b, y: 0.5 },
        ],
        zones: [],
        routes: [
          {
            id: 'r1',
            ends: ['SAMPLEW080', 'SAMPLEW081'],
            points: [
              [0.1, 0.5],
              [b, 0.5],
            ],
            mode: 'road',
          },
        ],
      },
    }),
  )
  // Publish › Story time: 40 km a day by road.
  await go(page, '#/p/sample/publish?section=storyTime')
  const speeds = page.getByTestId('travel-speeds')
  await speeds.getByRole('textbox', { name: 'Kind of route' }).fill('road')
  await speeds.getByRole('spinbutton', { name: 'Distance a day' }).fill('40')
  await speeds.getByRole('button', { name: 'Add' }).click()
  await expect(speeds.getByRole('spinbutton', { name: 'Speed by road' })).toHaveValue('40')

  // Mara rides from Carrow on day 1 and is in Hollin on day 2.
  await scene(page, 'Manuscript/01 Chapter 1/01 Salt Flats.md', {
    location: '"[[Carrow]]"',
    story_time: 'Day 1',
  })
  await scene(page, 'Manuscript/01 Chapter 1/02 The Ferry.md', {
    location: '"[[Hollin]]"',
    story_time: 'Day 2',
  })

  await go(page, '#/p/sample/world?view=continuity')
  await expect(page.getByRole('heading', { name: 'Checks', level: 1 })).toBeVisible()
  const finding = page.getByTestId('continuity-finding').filter({ hasText: 'Carrow to Hollin' })
  await expect(finding).toHaveCount(1)
  await expect(finding).toContainText(
    'Mara Vey gets from Carrow to Hollin in 1 day. 300 km by road, at 40 km a day, takes 7.5 days.',
  )

  // A week between the two scenes is time enough.
  await scene(page, 'Manuscript/01 Chapter 1/02 The Ferry.md', { story_time: 'Day 9' })
  await expect(finding).toHaveCount(0)
})

test('a media board becomes a map: pins, a zone, a route and measuring', async ({ page }) => {
  await page.goto('/#/p/sample/world?board=SAMPLEB001')
  await page.getByRole('button', { name: 'Use Map of Port Laurent as a map' }).click()
  const map = page.getByTestId('map-view')
  await expect(map).toBeVisible()
  await expect(page.getByTestId('media-layout-map')).toHaveAttribute('aria-checked', 'true')
  const stage = map.getByTestId('map-stage')
  const box = (await stage.boundingBox())!
  const at = (x: number, y: number) => ({ position: { x: box.width * x, y: box.height * y } })

  // Pin two places: choose one, click where it is.
  await map.getByTestId('map-tool-pin').click()
  await pickOption(map.getByRole('combobox', { name: 'Place' }), { label: 'Port Laurent' })
  await stage.click(at(0.3, 0.4))
  await pickOption(map.getByRole('combobox', { name: 'Place' }), { label: 'Île Basse' })
  await stage.click(at(0.7, 0.4))
  await expect(map.getByTestId('map-pin')).toHaveCount(2)

  // A scale: the map is 100 km across.
  await map.getByText('Scale and place').click()
  await map.getByRole('spinbutton', { name: 'Width of the map' }).fill('100')
  await map.getByRole('button', { name: 'Save scale' }).click()

  // A road from Port Laurent to Île Basse, by way of a bend.
  await map.getByTestId('map-tool-route').click()
  await map.locator('[data-testid="map-pin"][data-entry="Port Laurent"]').click()
  await stage.click(at(0.5, 0.4))
  await map.locator('[data-testid="map-pin"][data-entry="Île Basse"]').click()
  await expect(map.getByTestId('map-route')).toHaveCount(1)
  await expect(map.getByTestId('map-route')).toHaveAttribute('data-mode', 'road')
  await expect(map).toContainText('Port Laurent – Île Basse · road · 40 km')

  // Measure between the two pins.
  await map.getByTestId('map-tool-measure').click()
  await map.locator('[data-testid="map-pin"][data-entry="Port Laurent"]').click()
  await map.locator('[data-testid="map-pin"][data-entry="Île Basse"]').click()
  await expect(map.getByTestId('measure-result')).toHaveText('Distance: 40 km')

  // A zone for The Lantern Inn, three corners.
  await map.getByTestId('map-tool-zone').click()
  await pickOption(map.getByRole('combobox', { name: 'Place' }), { label: 'The Lantern Inn' })
  await stage.click(at(0.25, 0.6))
  await stage.click(at(0.35, 0.6))
  await stage.click(at(0.3, 0.7))
  await map.getByTestId('map-zone-finish').click()
  await expect(map.locator('[data-testid="map-zone"][data-entry="The Lantern Inn"]')).toHaveCount(1)

  // Reshape the road: drag its bend down, and it gets longer.
  await map.getByTestId('map-tool-select').click()
  const settings = map.locator('details.settings')
  if ((await settings.getAttribute('open')) === null) await map.getByText('Scale and place').click()
  await settings
    .getByRole('listitem')
    .filter({ hasText: 'Port Laurent – Île Basse' })
    .getByRole('button', { name: 'Reshape' })
    .click()
  const shape = map.getByTestId('shape-panel')
  await expect(shape).toContainText('Route from Port Laurent to Île Basse')
  const bend = map.getByRole('button', {
    name: 'Point 2 of Route from Port Laurent to Île Basse',
    exact: true,
  })
  await expect(map.getByTestId('map-handle')).toHaveCount(1)
  await bend.scrollIntoViewIfNeeded()
  const b = (await bend.boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + box.height * 0.3, { steps: 4 })
  await page.mouse.up()
  await expect(map).not.toContainText('Port Laurent – Île Basse · road · 40 km')

  // Reshape the zone: a point added between two, moved with the keys, then deleted.
  await settings
    .getByRole('listitem')
    .filter({ hasText: 'Zone of The Lantern Inn' })
    .getByRole('button', { name: 'Reshape' })
    .click()
  await expect(shape).toContainText('The Lantern Inn')
  await expect(map.getByTestId('map-handle')).toHaveCount(3)
  await map
    .getByRole('button', { name: 'Add a point after point 1 of Zone of The Lantern Inn' })
    .click()
  await expect(map.getByTestId('map-handle')).toHaveCount(4)
  const added = map.getByRole('button', { name: 'Point 2 of Zone of The Lantern Inn', exact: true })
  const before = await map.locator('[data-testid="map-zone"]').getAttribute('points')
  await added.focus()
  await page.keyboard.press('Shift+ArrowUp')
  await expect(map.locator('[data-testid="map-zone"]')).not.toHaveAttribute('points', before!)
  await page.keyboard.press('Delete')
  await expect(map.getByTestId('map-handle')).toHaveCount(3)
  await map.getByRole('button', { name: 'Point 1 of Zone of The Lantern Inn', exact: true }).focus()
  await page.keyboard.press('Delete')
  await expect(map.getByTestId('map-handle')).toHaveCount(3)
  await shape.getByRole('button', { name: 'Done' }).click()
  await expect(map.getByTestId('map-handle')).toHaveCount(0)

  // A pin is selected, and can be removed.
  await map.locator('[data-testid="map-pin"][data-entry="Île Basse"]').click()
  await expect(map.getByTestId('pin-panel')).toContainText('Île Basse')
  await map.getByTestId('pin-remove').click()
  await expect(map.getByTestId('map-pin')).toHaveCount(1)
  await expect(map.getByTestId('map-route')).toHaveCount(0)
})

test('nested maps, a journey through the book, and On map', async ({ page }) => {
  await page.goto('/#/p/sample/board')
  await expect(page.getByRole('radio', { name: 'List' })).toBeVisible()
  const board = (id: string, name: string, map: Record<string, unknown>) =>
    outside(
      page,
      'tide-keepers',
      `World/Media/${name}.board.json`,
      JSON.stringify({
        id,
        name,
        links: [],
        items: [{ id: 'i1', file: IMAGE, caption: name, type: 'image' }],
        map: { v: 1, image: IMAGE, aspect: 1, zones: [], routes: [], ...map },
      }),
    )
  await board('SAMPLEMAP10', 'The Coast', {
    scale: { width: 200, unit: 'km' },
    pins: [
      { id: 'pl', entry: 'SAMPLEW010', x: 0.3, y: 0.3 },
      { id: 'ib', entry: 'SAMPLEW012', x: 0.7, y: 0.6 },
    ],
  })
  await board('SAMPLEMAP11', 'Port Laurent streets', {
    parent: { board: 'SAMPLEMAP10', pin: 'pl' },
    pins: [{ id: 'inn', entry: 'SAMPLEW011', x: 0.5, y: 0.5 }],
  })
  // Mara starts on Île Basse (Salt Flats) and is at the Lantern Inn, in Port Laurent, in
  // What Joss Kept: the sample's own locations.

  await go(page, '#/p/sample/world?board=SAMPLEMAP10')
  const map = page.getByTestId('map-view')
  const pl = map.locator('[data-testid="map-pin"][data-entry="Port Laurent"]')
  await expect(pl).toHaveAttribute('aria-label', 'Port Laurent, with a map of its own')
  await pl.click()
  await map.getByTestId('pin-open-map').click()
  await expect(page.getByTestId('map-crumb')).toHaveText('The Coast')
  await expect(map.locator('[data-testid="map-pin"][data-entry="The Lantern Inn"]')).toBeVisible()
  await page.getByTestId('map-crumb').click()
  await expect(map.locator('[data-testid="map-pin"][data-entry="Port Laurent"]')).toBeVisible()

  // Journey: Mara, from Île Basse to the inn, which is drawn at its town.
  await pickOption(map.getByRole('combobox', { name: 'Journey' }), { label: 'Mara Vey' })
  const steps = map.getByTestId('journey-step')
  await expect(steps.first()).toHaveText('Salt Flats: Île Basse')
  await expect(steps.filter({ hasText: 'What Joss Kept: The Lantern Inn' })).toHaveCount(1)
  await expect(map.getByTestId('journey-path')).toBeAttached()
  // On the streets map, the step on Île Basse is on The Coast, and opens it.
  await map.locator('[data-testid="map-pin"][data-entry="Port Laurent"]').dblclick()
  await expect(page.getByTestId('map-crumb')).toHaveText('The Coast')
  await expect(steps.first()).toContainText('Salt Flats: Île Basse')
  await steps.first().getByTestId('journey-elsewhere').click()
  await expect(page.getByTestId('map-crumb')).toHaveCount(0)
  await expect(map.getByTestId('pin-panel')).toContainText('Île Basse')
  await expect(steps.filter({ hasText: 'What Joss Kept: The Lantern Inn' })).toHaveCount(1)

  // As of the first scene, the journey has one step.
  await map.getByTestId('map-slider').fill('0')
  await expect(steps).toHaveCount(1)

  // Port Laurent's entry shows the maps it is on, and opens one at its pin.
  await go(page, '#/p/sample/world?entry=SAMPLEW010')
  const on = page.getByTestId('on-map')
  await expect(on).toContainText('The Coast')
  await on.getByRole('button', { name: 'Open The Coast at Port Laurent' }).click()
  await expect(map.getByTestId('pin-panel')).toContainText('Port Laurent')
})
