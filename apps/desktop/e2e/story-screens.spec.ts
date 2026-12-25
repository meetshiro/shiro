import { expect, test, type Page } from '@playwright/test'

// Story screens (docs/write/screens.md): drawn like their apps in Write, typed into field by field,
// and text messages with a button per sender. SCREENS_SHOTS=dir saves a picture of each.
const OUT = process.env.SCREENS_SHOTS
const MD = `She looked at her phone.

> [!post] Pinwheel
> name: Maya Sorel
> handle: @maya.sorel
> place: Harbour pier
> time: 2h
> photo: the pier at dusk, her shoes in the frame
>
> first swim of the year. *nobody* tell my mother
>
> likes: 212 likes
> comments: View all 14 comments
>
> from: samwrites
> comment: you said you hated the sea
>
> from: maya.sorel
> comment: people change

> [!profile] Moonmatch
> name: Theo
> age: 31
> job: Bookbinder
> distance: 4 km away
> photo: grinning on a ladder in a library
>
> Will fix your spine.
>
> interests: Sea swimming, Old maps, Bad puns
>
> prompt: My most irrational fear
> answer: Hotel bedspreads.

> [!email] Postbox
> from: Inès Laurent
> to: Maya Sorel
> date: 12 March, 02:14
> subject: About the house
>
> Maya, I found the letters. All of them. Call me when you can.

> [!search] Seekwell
> query: how long can you hold your breath underwater
>
> site: health.example › breathing
> title: How long can a person hold their breath?
> snippet: Most people can hold their breath for 30 to 90 seconds…
>
> site: forum.example › freediving
> title: I held mine for four minutes. AMA

> [!news] The Harbour Gazette
> section: Local
> headline: Lights seen beneath the bay for a third night
> standfirst: Fishermen say the glow moves against the tide.
> byline: By Ada Lark
> date: 3 March 2027
> photo: the bay at night, a green glow under the water
>
> Residents of the old port gathered on the sea wall on Tuesday night.

> [!review] Starling
> place: The Salt Room
> stars: 2
> reviewer: Joss P.
> date: last week
>
> The oysters were fine. The waiter knew my name, and I never told him.

> [!notifications] Maya's phone
> clock: 02:14
> date: Friday 12 March
>
> app: Messages
> time: now
> sender: Joss
> message: Where are you?
>
> app: Pinwheel
> time: 3m
> sender: samwrites
> message: liked your photo

> [!thread] Harbour Talk
> topic: Lights on the water?
>
> user: throwaway_7731
> time: 4h
> post: Anyone else see the lights last night?
>
> reply: harbourdad
> time: 3h
> post: Fishing boats.
>
> reply2: throwaway_7731
> time: 3h
> post: Boats don't go under.

> [!texts] Maya
> **Joss:** Where are you?
>
> Answer me.
>
> **Maya:** At the harbour.

The shoes were hers.
`

async function seed(page: Page, locale: string, theme: string) {
  await page.addInitScript(
    ({ locale, theme }) => {
      if (!sessionStorage.getItem('seeded')) {
        localStorage.clear()
        localStorage.setItem(
          'shiro.ui',
          JSON.stringify({ locale, theme, editor: { view: 'scene', viewChosen: true } }),
        )
        sessionStorage.setItem('seeded', '1')
      }
    },
    { locale, theme },
  )
}

async function paste(page: Page, md: string) {
  await page.keyboard.press('ControlOrMeta+a')
  await page.evaluate((md) => {
    const dt = new DataTransfer()
    dt.setData('text/plain', md)
    document.activeElement!.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }),
    )
  }, md)
}

for (const [locale, theme] of [
  ['en', 'paper'],
  ['fr', 'ink'],
] as const)
  test(`story screens are drawn like their apps (${locale} ${theme})`, async ({ page }) => {
    await seed(page, locale, theme)
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(page.locator('.ProseMirror').first()).toBeFocused()
    await paste(page, MD)
    await expect(page.locator('.screen')).toHaveCount(8)
    const post = page.locator('.screen[data-kind="post"]')
    await expect(post.locator('[data-field="handle"]')).toHaveText('@maya.sorel')
    await expect(post.locator('.screen-app')).toHaveValue('Pinwheel')
    await expect(page.locator('.screen[data-kind="review"] [data-field="stars"]')).toHaveAttribute(
      'data-stars',
      '2',
    )
    await expect(page.locator('.screen[data-kind="profile"] .sf-chip')).toHaveCount(3)
    if (!OUT) return
    for (const k of [
      'post',
      'profile',
      'email',
      'search',
      'news',
      'review',
      'notifications',
      'thread',
    ]) {
      const s = page.locator(`.screen[data-kind="${k}"]`)
      await s.evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.mouse.move(0, 0)
      await page.waitForTimeout(150)
      await s.screenshot({ path: `${OUT}/${locale}-${theme}-${k}.png` })
    }
    const texts = page.locator('.callout[data-family="texts"]')
    await texts.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await page.waitForTimeout(150)
    await texts.screenshot({ path: `${OUT}/${locale}-${theme}-texts.png` })
  })

test('a screen from the slash menu, typed into field by field', async ({ page }) => {
  await seed(page, 'en', 'paper')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.locator('.ProseMirror').first()).toBeFocused()
  await paste(page, 'She looked.')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('/dating')
  await page.keyboard.press('Enter')
  const profile = page.locator('.screen[data-kind="profile"]')
  await expect(profile).toBeVisible()
  await page.keyboard.type('Theo')
  await page.keyboard.press('Enter')
  await page.keyboard.type('31')
  await expect(profile.locator('[data-field="name"]')).toHaveText('Theo')
  await expect(profile.locator('[data-field="age"]')).toHaveText('31')
  await expect(profile.locator('[data-field="job"]')).toHaveAttribute('data-placeholder', 'Job')
})

test('text messages: a new message from any sender, and the sender changed', async ({ page }) => {
  await seed(page, 'en', 'paper')
  await page.goto('/#/p/sample/write?scene=SAMPLE0101')
  await expect(page.locator('.ProseMirror').first()).toBeFocused()
  await paste(page, '> [!texts] Maya\n> **Joss:** Where are you?\n>\n> **Maya:** At the harbour.')
  const box = page.locator('.callout[data-family="texts"]')
  await expect(box.locator('.msg-add-who')).toHaveText(['Maya', 'Joss'])
  await box.locator('.msg-add-who', { hasText: 'Joss' }).click()
  await page.keyboard.type('Stay there.')
  await expect(box.locator('p.msg').last()).toHaveText('Joss: Stay there.')
  await box.locator('p.msg').last().locator('.msg-from').first().click()
  await page.locator('.msg-menu button', { hasText: 'Maya' }).click()
  await expect(box.locator('p.msg').last()).toHaveText('Maya: Stay there.')
  await expect(box.locator('p.msg').last()).toHaveClass(/\bme\b/)
})

const CHAT = (look: string) =>
  `> [!texts${look === 'bubbles' ? '' : `|${look}`}] Maya\n> **Joss:** Where are you?\n>\n> Answer me.\n>\n> **Maya:** At the harbour.\n>\n> Don't come.\n>\n> **Joss:** Too late.`

for (const [locale, theme] of [
  ['en', 'paper'],
  ['fr', 'ink'],
] as const)
  test(`text messages come in four looks, blue bubbles first (${locale} ${theme})`, async ({
    page,
  }) => {
    await seed(page, locale, theme)
    await page.goto('/#/p/sample/write?scene=SAMPLE0101')
    await expect(page.locator('.ProseMirror').first()).toBeFocused()
    const looks = ['bubbles', 'cards', 'gradient', 'green']
    await paste(page, looks.map(CHAT).join('\n\nThen.\n\n'))
    const boxes = page.locator('.callout[data-family="texts"]')
    await expect(boxes).toHaveCount(4)
    for (const [i, look] of looks.entries()) {
      await expect(boxes.nth(i)).toHaveAttribute('data-look', look)
      if (!OUT) continue
      await boxes.nth(i).evaluate((el) => el.scrollIntoView({ block: 'center' }))
      await page.mouse.move(0, 0)
      await page.waitForTimeout(150)
      await boxes.nth(i).screenshot({ path: `${OUT}/${locale}-${theme}-texts-${look}.png` })
    }
    // The look menu changes it.
    await boxes.nth(0).locator('.callout-look').selectOption('green')
    await expect(boxes.nth(0)).toHaveAttribute('data-look', 'green')
  })
