import { expect, test } from '@playwright/test'

// Under one scene alone, the scenes before and after it in the book, across chapters.

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({ editor: { view: 'scene', viewChosen: true } }),
    )
    // The reminder offer would stand over the steps on a phone.
    localStorage.setItem('shiro.reminders', JSON.stringify({ state: { offered: true } }))
    sessionStorage.setItem('seeded', '1')
  })
})

test('the first scene goes forward, to the next scene of its chapter', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const nav = page.getByTestId('scene-stepper')
  await expect(nav).toBeVisible()
  // A dot per scene, grouped by chapter, this one lit; read out as a position.
  await expect(nav.locator('.group')).toHaveCount(4)
  await expect(nav.locator('.group i')).toHaveCount(9)
  await expect(nav.locator('.group').first().locator('i').first()).toHaveClass(/on/)
  await expect(nav.getByTestId('step-where')).toHaveText('Scene 1 of 9')
  // The dots sit right above the word count, whatever the outline beside the text.
  const middle = async (el: import('@playwright/test').Locator) => {
    const b = (await el.boundingBox())!
    return b.x + b.width / 2
  }
  await expect
    .poll(async () =>
      Math.abs(
        (await middle(nav.locator('.dots'))) - (await middle(page.getByTestId('word-count'))),
      ),
    )
    .toBeLessThan(2)
  const next = nav.getByTestId('step-next')
  await expect(next).toHaveAccessibleName('Next scene: The Ferry')
  await next.click()
  await expect(page).toHaveURL(/scene=SAMPLE0102/)
  await expect(page.getByRole('textbox', { name: 'Text of The Ferry' })).toBeVisible()
})

test('the first scene goes back to the title page, in the whole book', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const prev = page.getByTestId('scene-stepper').getByTestId('step-prev')
  await expect(prev).toHaveText('Title page')
  await expect(prev).toHaveAccessibleName('Previous: Title page')
  await prev.click()
  await expect(page).toHaveURL(/scope=book/)
  await expect(page.getByTestId('book-title-page')).toBeInViewport()
})

test('the pages before the story come between the title page and the first scene', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('navigation', { name: 'Outline' }).hover()
  await page.getByRole('button', { name: 'Show as a tree' }).click()
  await page.getByTestId('outline-new').click()
  await page.getByTestId('outline-new-pages-front').click()
  await page.getByTestId('outline-new-page-dedication').click()
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  const nav = page.getByTestId('scene-stepper')
  const prev = nav.getByTestId('step-prev')
  await expect(prev).toHaveAccessibleName('Previous scene: Dedication')
  await prev.click()
  await expect(nav.getByTestId('step-next')).toHaveAccessibleName(
    'Next scene: Salt Flats, in Chapter 1',
  )
  await expect(prev).toHaveAccessibleName('Previous: Title page')
  // A page before the story is none of its scenes: no dot lit.
  await expect(nav.locator('.group i.on')).toHaveCount(0)
})

test('the next scene opens at its top', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const nav = page.getByTestId('scene-stepper')
  const box = page.locator('.ms-wrap > .ms')
  const top = () => box.evaluate((el) => el.scrollTop)
  // Both scenes long enough to scroll.
  for (const name of ['The Ferry', 'Salt Flats']) {
    const text = page.getByRole('textbox', { name: `Text of ${name}` })
    await text.click()
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.insertText(' The salt went on.'.repeat(200))
    if (name === 'The Ferry') await nav.getByTestId('step-prev').click()
  }
  // Down the scene a way, then on to the next one: it opens at its top.
  await box.evaluate((el) => (el.scrollTop = el.scrollHeight))
  expect(await top()).toBeGreaterThan(0)
  // Every place the sheet passes on its way up, to see it glide rather than jump.
  await box.evaluate((el) => {
    const w = window as unknown as { passed: number[] }
    w.passed = []
    el.addEventListener('scroll', () => w.passed.push(el.scrollTop))
  })
  await nav.getByTestId('step-next').click()
  await expect(page).toHaveURL(/scene=SAMPLE0102/)
  await expect(page.getByRole('textbox', { name: 'Text of The Ferry' })).toBeVisible()
  await expect.poll(top).toBe(0)
  await page.waitForTimeout(300)
  expect(await top()).toBe(0)
  const passed = await page.evaluate(() => (window as unknown as { passed: number[] }).passed)
  expect(passed.filter((y) => y > 0).length).toBeGreaterThan(2)
})

test('at a chapter’s end, the buttons lead into the next and previous chapters', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const nav = page.getByTestId('scene-stepper')
  await expect(nav.getByTestId('step-prev')).toHaveAccessibleName('Previous scene: Salt Flats')
  const next = nav.getByTestId('step-next')
  await expect(next).toContainText('Chapter 2')
  await expect(next).toHaveAccessibleName('Next scene: Rousse, in Chapter 2')
  await next.click()
  await expect(page).toHaveURL(/scene=SAMPLE0201/)
  const prev = nav.getByTestId('step-prev')
  await expect(prev).toContainText('Chapter 1')
  await expect(prev).toHaveAccessibleName('Previous scene: The Ferry, in Chapter 1')
  await prev.click()
  await expect(page).toHaveURL(/scene=SAMPLE0102/)
})

test('the last scene of the book only goes back', async ({ page }) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0401')
  const nav = page.getByTestId('scene-stepper')
  await expect(nav.getByTestId('step-next')).toHaveCount(0)
  await expect(nav.getByTestId('step-prev')).toHaveAccessibleName(
    'Previous scene: Low Tide, in Chapter 3',
  )
})

test('on a phone, a long run of dots scrolls in its own row and never widens the page', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await page.getByRole('navigation', { name: 'Outline' }).hover()
  await page.getByRole('button', { name: 'Show as a tree' }).click()
  // Enough scenes in the book that its dots are far wider than a phone.
  // A novel numbers its new scenes and puts the caret in the text, not in the title
  // (docs/specs/2026-11-22-scene-names.md): each one is waited for by its dot.
  const nav = page.getByTestId('scene-stepper')
  await expect(nav.locator('.group i')).toHaveCount(9)
  for (let i = 0; i < 30; i++) {
    await page.getByTestId('outline-new').click()
    await page.getByTestId('outline-new-scene').click()
    await expect(nav.locator('.group i')).toHaveCount(10 + i)
  }
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  await expect(nav).toBeVisible()
  const sizes = () =>
    page.evaluate(() => ({
      page: document.documentElement.scrollWidth,
      screen: innerWidth,
      nav: document.querySelector('[data-testid="scene-stepper"]')!.getBoundingClientRect().right,
    }))
  await expect.poll(async () => (await sizes()).page).toBeLessThanOrEqual(390)
  expect((await sizes()).nav).toBeLessThanOrEqual(390)
  // Both steps stay on screen, and the lit dot is in sight inside the row.
  for (const id of ['step-prev', 'step-next']) {
    const b = (await nav.getByTestId(id).boundingBox())!
    expect(b.x).toBeGreaterThanOrEqual(0)
    expect(b.x + b.width).toBeLessThanOrEqual(390)
  }
  const row = (await nav.getByTestId('step-where').boundingBox())!
  const lit = (await nav.locator('.group i.on').boundingBox())!
  expect(lit.x).toBeGreaterThanOrEqual(row.x)
  expect(lit.x + lit.width).toBeLessThanOrEqual(row.x + row.width)
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true })

  test('a scene opens at its top, without the keyboard, and one come back to opens where it was left', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    const nav = page.getByTestId('scene-stepper')
    const box = page.locator('.ms-wrap > .ms')
    const text = page.getByRole('textbox', { name: 'Text of Salt Flats' })
    await expect(text).toBeVisible()
    // A scene long enough to scroll on a phone.
    await text.tap()
    await page.keyboard.press('ControlOrMeta+End')
    await page.keyboard.insertText(' The salt went on.'.repeat(120))
    await text.blur()
    const top = () => box.evaluate((el) => el.scrollTop)
    // Down the first scene a way, then on to the next one.
    await box.evaluate((el) => (el.scrollTop = Math.min(300, el.scrollHeight - el.clientHeight)))
    const left = await top()
    expect(left).toBeGreaterThan(0)
    await nav.getByTestId('step-next').tap()
    await expect(page).toHaveURL(/scene=SAMPLE0102/)
    await expect(page.getByRole('textbox', { name: 'Text of The Ferry' })).toBeVisible()
    await expect.poll(top).toBe(0)
    // Nothing took the focus: a phone would have brought its keyboard up.
    await expect(page.getByRole('textbox', { name: 'Text of The Ferry' })).not.toBeFocused()
    await nav.getByTestId('step-prev').tap()
    await expect(page).toHaveURL(/scene=SAMPLE0101/)
    await expect.poll(top).toBe(left)
  })

  test('a scene turns like a page: forward to the next, back to the one before', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    const nav = page.getByTestId('scene-stepper')
    await expect(page.getByRole('textbox', { name: 'Text of Salt Flats' })).toBeVisible()
    await page.evaluate(() => {
      const w = window as unknown as { turns: string[] }
      w.turns = []
      const root = document.documentElement
      let last: string | undefined
      new MutationObserver(() => {
        const now = root.dataset.viewChange === 'scene-turn' ? root.dataset.turn : undefined
        if (now && now !== last) w.turns.push(now)
        last = now
      }).observe(root, { attributes: true })
    })
    const turns = () => page.evaluate(() => (window as unknown as { turns: string[] }).turns)
    await nav.getByTestId('step-next').tap()
    await expect(page.getByRole('textbox', { name: 'Text of The Ferry' })).toBeVisible()
    await expect.poll(turns).toEqual(['next'])
    // Settled: nothing is left named for the turn.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.turn))
      .toBe(undefined)
    await nav.getByTestId('step-prev').tap()
    await expect(page.getByRole('textbox', { name: 'Text of Salt Flats' })).toBeVisible()
    await expect.poll(turns).toEqual(['next', 'prev'])
  })

  test('the scene’s menu is a sheet at the foot of the screen, its rows a thumb tall', async ({
    page,
  }) => {
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await page.getByRole('button', { name: 'Scene options' }).tap()
    const menu = page.getByRole('menu')
    await expect(menu).toBeVisible()
    // Once it has slid in.
    await expect
      .poll(async () => {
        const b = (await menu.boundingBox())!
        return Math.round(b.y + b.height)
      })
      .toBe(800)
    const b = (await menu.boundingBox())!
    expect(b.x).toBe(0)
    expect(b.width).toBe(390)
    const row = (await menu.getByRole('menuitem').first().boundingBox())!
    expect(row.height).toBeGreaterThanOrEqual(44)
  })
})

test('beside the outline as a tree, the next scene keeps its chapter and its name', async ({
  page,
}) => {
  // The tree pushes the text off the sheet's middle, and the dots stay above the word count. The
  // row once made room for that on both sides of the dots, and at a larger interface size the
  // chapter and the scene were both cut short: "C… R…".
  await page.addInitScript(() => {
    localStorage.setItem(
      'shiro.ui',
      JSON.stringify({
        locale: 'en',
        theme: 'paper',
        uiScale: 125,
        shiroOpen: false,
        editor: { view: 'scene', viewChosen: true, size: 24, outline: 'tree' },
      }),
    )
  })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto('/#/p/sample/write?scene=SAMPLE0102')
  const nav = page.getByTestId('scene-stepper')
  const next = nav.getByTestId('step-next')
  await expect(next).toHaveText(/Chapter 2 ·\s*Rousse/)
  const whole = (part: string) =>
    next.locator(part).evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
  await expect.poll(() => whole('.chapter')).toBe(true)
  await expect.poll(() => whole('.title')).toBe(true)
  // And the dots are still right above the word count.
  const middle = async (testid: string, part = '') => {
    const box = (await page
      .getByTestId(testid)
      .locator(part || ':scope')
      .boundingBox())!
    return box.x + box.width / 2
  }
  await expect
    .poll(async () =>
      Math.abs((await middle('scene-stepper', '.dots')) - (await middle('word-count'))),
    )
    .toBeLessThan(2)
})
