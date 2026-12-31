import { expect, test } from '@playwright/test'

// By touch, small controls answer a finger anywhere in a 44px target around them, without growing
// (2026-12-30: "the outline and its chevrons, it's so hard to press").

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

test('on a phone, a tap near an outline chevron folds the chapter instead of opening it', async ({
  page,
}) => {
  await page.goto('/#/p/sample/write')
  await page.getByTestId('write-place').click()
  const fold = page.getByTestId('outline-fold').first()
  await expect(fold).toBeVisible()
  const was = await fold.getAttribute('aria-expanded')
  // The sheet slides up as it opens: tap once the arrow has stopped moving.
  let box = (await fold.boundingBox())!
  await expect
    .poll(async () => {
      const now = (await fold.boundingBox())!
      const still = now.y === box.y
      box = now
      return still
    })
    .toBe(true)
  const url = page.url()
  // Off the 22px arrow: to its left, near the sheet's edge, and below it, in the row's height.
  await page.touchscreen.tap(box.x - 6, box.y + box.height / 2 + 10)
  await expect(fold).not.toHaveAttribute('aria-expanded', was!)
  expect(page.url()).toBe(url)
})

test('on a phone, the Board chapter star and a card status take a finger beside them', async ({
  page,
}) => {
  await page.goto('/#/p/sample/board')
  const star = page.getByTestId('bookmark-chapter').first()
  const box = (await star.boundingBox())!
  // Above the star, past its own box, still lands on it.
  const hit = await page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest('[data-testid]')?.getAttribute('data-testid'),
    { x: box.x + box.width / 2, y: box.y - 4 },
  )
  expect(hit).toBe('bookmark-chapter')
  const status = page.getByTestId('card-status').first()
  const s = (await status.boundingBox())!
  const onStatus = await page.evaluate(
    ({ x, y }) =>
      document.elementFromPoint(x, y)?.closest('[data-testid]')?.getAttribute('data-testid'),
    { x: s.x + s.width / 2, y: s.y + s.height + 8 },
  )
  expect(onStatus).toBe('card-status')
})
