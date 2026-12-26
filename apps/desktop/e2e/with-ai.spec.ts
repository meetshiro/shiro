import { expect, test } from '@playwright/test'
import { CORS, REPLIES, mockModel, picture, seed, spark } from './with-ai.helpers'
import { LINE_END } from './keys'

// With AI (docs/start-with-ai): from New project's door, through the steps Shiro writes on the
// template's setup screen, to a book on its Board with the outline waiting, and back to the step it
// was left on. A model server on this computer stands in for
// Shiro, answering each call by the name of its schema.

test('With AI: the idea read, Shiro’s steps answered and changed, the book made with its outline waiting', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await seed(page)
  const asked: string[] = []
  let drafting = false
  const calls: string[] = []
  // The chapter check finds one thing in the first chapter's first scene, the first time only.
  let checks = 0
  const continuity = (body: string) => {
    const fog = body.match(/\[([^\]\s]+)\] Fog/)?.[1]
    return checks++ === 0 && fog
      ? {
          findings: [
            {
              scene: fog,
              quote: 'The drawer stuck, then gave.',
              message: 'The drawer was already open in the scene before.',
              other_scene: '',
              other_quote: '',
            },
          ],
        }
      : { findings: [] }
  }
  // Prose waits while the test holds it, to see the first draft being written.
  let hold: Promise<void> | null = null
  let release = () => {}
  const holdOn = () => {
    hold = new Promise((r) => (release = r))
  }
  await mockModel(page, asked, {
    prose: () => drafting,
    calls,
    replies: {
      continuity,
      steer: { notes: [{ comment: 1, rule: 'Keep Maëlle tired from here on.' }] },
    },
    holdProse: () => hold ?? Promise.resolve(),
    holdOutline: () => outlineHeld,
    holdComment: () => commentHeld,
  })
  let letComment = () => {}
  let commentHeld = Promise.resolve()
  // The outline waits while the test holds it, to see the sheet while Shiro writes it; the first
  // one then fails, the second comes.
  let letOutline = (_ok: boolean) => {}
  let outlineHeld = new Promise<boolean>((r) => (letOutline = r))
  const sheet = await spark(page, 'The Island Not There')
  await expect(page).toHaveURL(/\/board/)
  // The template's own setup screen, with the steps Shiro wrote after its own first: The book.
  const screen = sheet.getByTestId('setup-screen')
  await expect(screen).toBeVisible({ timeout: 20_000 })
  await expect(sheet.getByTestId('setup-step-book')).toHaveAttribute('aria-current', 'step')
  await expect(screen).toContainText('Maëlle and Yann')
  await expect(screen.getByTestId('setup-kind-fiction')).toHaveAttribute('aria-checked', 'true')
  // One question at a time: the kind, the template it is built on, the length, then the cast.
  // The kind showing picked, picked again, goes on as Next does (docs/design, "Steppers: when a
  // pick goes on").
  const next = sheet.getByTestId('setting-up-next')
  await screen.getByTestId('setup-kind-fiction').click()
  await expect(sheet.getByTestId('setup-crumb')).toContainText('2 of 3')
  // Shiro's pick ticked, the others that fit beside it, and none.
  await expect(screen.getByTestId('setup-template-horror')).toHaveAttribute('aria-checked', 'true')
  await expect(screen.getByTestId('setup-template-none')).toHaveText(/No template/)
  await next.click()
  await expect(sheet.getByTestId('setup-step-book')).toHaveAttribute('aria-current', 'step')
  await expect(sheet.getByTestId('setup-crumb')).toContainText('3 of 3')
  // The length, and beside it the chapters it makes: set by hand, each chapter's words follow.
  const chapters = screen.getByTestId('setup-chapters')
  await expect(chapters).toHaveValue(/^\d+$/)
  await chapters.fill('20')
  await chapters.press('Tab')
  await expect(chapters).toHaveValue('20')
  await expect(screen).toContainText(/about [\d,]+ words a chapter/)
  await next.click()
  // The cast: the writer's own, one left out.
  await expect(sheet.getByTestId('setup-step-the-cast')).toHaveAttribute('aria-current', 'step')
  const cards = screen.getByTestId('setup-who-is-in-it-card')
  await expect(cards).toHaveCount(2)
  await cards.nth(1).getByTestId('setup-who-is-in-it-keep').click()
  await expect(cards.nth(1).getByTestId('setup-who-is-in-it-keep')).toHaveAttribute(
    'aria-checked',
    'false',
  )
  await next.click()
  // The story: the logline as Shiro wrote it, whose words are whose said beside it, changed by
  // the writer.
  const logline = screen.getByTestId('setup-the-book-in-one-sentence').getByRole('textbox')
  await expect(logline).toHaveValue('A mapmaker tests her husband’s impossible map.')
  await expect(sheet.getByTestId('setup-legend')).toBeVisible()
  await logline.fill('A widow tests the impossible map her husband left.')
  await next.click()
  await expect(screen.getByTestId('setup-how-it-goes-row')).toHaveCount(2)
  await expect(sheet.getByTestId('setup-legend')).toHaveCount(0)
  await next.click()
  // How it reads: Shiro's two styles and its own, each with the book's first lines in it, its
  // pick ticked; the writer picks the other by reading.
  await expect(sheet.getByTestId('setup-step-style')).toHaveAttribute('aria-current', 'step')
  const styles = screen.getByTestId('setup-style')
  await expect(styles.getByRole('radio')).toHaveCount(3)
  await expect(styles.getByTestId('setup-style-style-salt-and-hush')).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(styles.getByTestId('setup-style-style-salt-and-hush')).toContainText('Shiro’s pick')
  await expect(styles.getByTestId('setup-style-style-gothic-tide')).toContainText(
    'the way grief comes',
  )
  // A screen that came in with a pick showing: a click only moves the pick, and stays.
  await styles.getByTestId('setup-style-style-gothic-tide').click()
  await expect(styles.getByTestId('setup-style-style-gothic-tide')).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await expect(sheet.getByTestId('setup-step-style')).toHaveAttribute('aria-current', 'step')
  // Picked again, it goes on.
  await styles.getByTestId('setup-style-style-gothic-tide').click()
  // The last look: every answer on the book's page, then Make the book.
  await expect(screen.getByTestId('setup-look')).toBeVisible()
  await expect(screen.getByTestId('setup-page')).toContainText('A widow tests the impossible map')
  // On the back cover, what making the book puts inside it; the outline after, with comments.
  const makes = screen.getByTestId('setup-makes')
  await expect(makes).toContainText('Inside the book')
  await expect(makes.locator('[data-makes="goal"]')).toContainText('A goal of')
  await expect(makes.locator('[data-makes="outline"]')).toContainText('Then an outline of about')
  await expect(makes.locator('[data-makes="style"]')).toContainText('Written in Gothic tide')
  // A line changes where it is: Enter keeps it (and does not make the book), Escape puts it back.
  const page2 = screen.getByTestId('setup-page')
  await page2.getByRole('button', { name: /A widow tests/ }).click()
  const field = page2.getByRole('textbox')
  await expect(field).toBeFocused()
  await field.fill('A widow sails the impossible map her husband left.')
  await field.press('Enter')
  await expect(page2.getByRole('textbox')).toHaveCount(0)
  await expect(page2).toContainText('A widow sails the impossible map')
  await expect(screen.getByTestId('setup-look')).toBeVisible()
  await page2.getByRole('button', { name: /A widow sails/ }).click()
  await page2.getByRole('textbox').fill('Something else entirely.')
  await page2.getByRole('textbox').press('Escape')
  await expect(page2).toContainText('A widow sails the impossible map')
  await expect(sheet).toBeVisible()
  await expect(sheet.getByTestId('setting-up-skip-rest')).toHaveCount(0)
  await expect(next).toHaveText('Make the outline')
  await next.click()
  // While Shiro writes it, the sheet says so in its middle, as at every stage: never "no outline".
  const waiting = sheet.getByTestId('setting-up-outline-waiting')
  await expect(waiting).toContainText('Writing the outline from your answers', {
    timeout: 20_000,
  })
  await expect(sheet).not.toContainText('No outline')
  await expect(sheet.getByTestId('setting-up-beats')).toBeDisabled()
  // Stop ends it there: said, with the way to ask again.
  await waiting.getByTestId('setting-up-outline-stop').click()
  await expect(waiting).toContainText('You stopped the outline.')
  await expect(waiting.getByTestId('setting-up-outline-stop')).toHaveCount(0)
  letOutline(false)
  outlineHeld = new Promise<boolean>((r) => (letOutline = r))
  await waiting.getByTestId('setting-up-outline-again').click()
  await expect(waiting.getByTestId('setting-up-outline-stop')).toBeVisible()
  letOutline(false)
  // It failed: why, and Try again, as the other stages say it.
  await expect(waiting.getByTestId('error-retry')).toBeVisible()
  await expect(waiting).toContainText('Shiro couldn’t write the outline.')
  outlineHeld = Promise.resolve(true)
  await waiting.getByTestId('error-retry').click()
  // The outline waits on the same sheet, no chat beside it and not under a veil: no rail, no
  // strip, no closing, no Keep on its chapters, no "Suggested by Shiro", and nothing of the
  // template's own outline in the book.
  const outline = sheet.getByTestId('setting-up-outline')
  await expect(outline).toBeVisible({ timeout: 20_000 })
  await expect(sheet.getByTestId('with-ai-stage-title')).toHaveText('Outline')
  // The outline was asked for the writer's chapters, each as long as the length makes it.
  expect(calls.some((c) => c.includes('exactly 20 chapters of about'))).toBe(true)
  // And it read the style picked on the last step: a skill of the book now.
  expect(calls.some((c) => c.includes('Dread before every reveal.'))).toBe(true)
  // The rail: the stages behind ticked, this one lit.
  await expect(sheet.getByTestId('with-ai-stage-outline')).toHaveAttribute('aria-current', 'step')
  await expect(outline.getByTestId('draft-column')).toHaveCount(2)
  // Its cards are the Board's: the label, where it happens, the template's Dread.
  const opening = outline.getByTestId('draft-column').first()
  await expect(opening).toContainText('Dread')
  await expect(opening).toContainText('The quay')
  await expect(outline.getByTestId('draft-keep')).toHaveCount(0)
  await expect(outline.getByTestId('outline-discuss')).toHaveCount(0)
  // A ✕ in the sheet's corner closes it, to Home; nothing at the foot but the way on.
  await expect(sheet.getByTestId('setting-up-close')).toHaveAttribute('aria-label', 'Close')
  await expect(page.locator('.shiro-overlay')).toHaveCount(0)
  await expect(page.locator('.shell .rail')).toHaveCount(0)
  await expect(page.getByTestId('setting-up-strip')).toHaveCount(0)
  // Comments are the one way to talk to Shiro here (1A): no chat, no Ask Shiro bubble.
  await expect(page.getByTestId('shiro-panel')).toHaveCount(0)
  await expect(page.getByTestId('shiro-ask')).toHaveCount(0)
  // Shiro's line stays on the sheet (5A).
  const voice = sheet.getByTestId('shiro-voice')
  await expect(voice).toBeVisible()
  const line = (await voice.innerText()).trim()
  await page.waitForTimeout(3500)
  await expect(voice).toHaveText(line)
  // Comment on the outline, at its foot, or on a chapter: a card in the margin, level with it,
  // Shiro answering under it (3A).
  const margin = sheet.getByTestId('setup-margin')
  await sheet.getByTestId('setting-up-comment-outline').click()
  await expect(margin.getByTestId('setup-comment-draft')).toBeVisible()
  await page.keyboard.press('Escape')
  await outline.getByTestId('draft-column').first().hover()
  await outline.getByTestId('draft-chapter-comment').first().click()
  await expect(margin.getByTestId('setup-comment-draft')).toBeVisible()
  await expect(margin.getByTestId('setup-comment-send')).toBeDisabled()
  await page.keyboard.type('Is the opening too slow?')
  await page.keyboard.press('Enter')
  const outlineThread = margin.getByTestId('setup-comment')
  await expect(outlineThread.getByTestId('setup-comment-answer')).toContainText(
    'The opening moves well',
    { timeout: 20_000 },
  )
  // Shiro's answer is in: the reply box opens with the caret in it, to answer at once.
  const replyBox = outlineThread.getByTestId('setup-comment-reply')
  await expect(replyBox).toBeFocused()
  // A long thread stays in the window: it scrolls inside its card, its newest answer and its
  // reply box in sight.
  for (let i = 0; i < 4; i++) {
    await page.keyboard.type(
      `Round ${i + 1}: the quay scene runs long, the inventory drags, and I keep wondering whether the letter should come sooner so the reader has a reason to stay with her through the attic.`,
    )
    await page.keyboard.press('Enter')
    await expect(outlineThread.getByTestId('setup-comment-answer')).toHaveCount(i + 2, {
      timeout: 20_000,
    })
    await expect(replyBox).toBeFocused()
  }
  const view = page.viewportSize()!
  const box = (await outlineThread.boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(view.height)
  await expect(replyBox).toBeInViewport()
  await expect(outlineThread.getByTestId('setup-comment-answer').last()).toBeInViewport()
  // While Shiro answers, the outline is read-only and takes no second comment: nothing the
  // writer does there is written over.
  commentHeld = new Promise((r) => (letComment = r))
  await page.keyboard.type('One more thing?')
  await page.keyboard.press('Enter')
  await expect(outlineThread.getByTestId('setup-comment-answering')).toBeVisible()
  await expect(outline).toHaveAttribute('inert', '')
  await expect(outline).toHaveAttribute('aria-busy', 'true')
  await expect(sheet.getByTestId('setting-up-comment-outline')).toBeDisabled()
  letComment()
  await expect(outlineThread.getByTestId('setup-comment-answer')).toHaveCount(6, {
    timeout: 20_000,
  })
  await expect(outline).not.toHaveAttribute('inert')
  await expect(replyBox).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(outline.locator('[data-comment-at^="o:c:"][data-commented]')).toHaveCount(1)
  await outlineThread.getByTestId('setup-comment-resolve').click()
  await expect(outlineThread).toHaveCount(0)
  await expect(sheet.getByTestId('setting-up-beats')).toHaveText('Keep it and fill the beats')
  expect(asked).toEqual(expect.arrayContaining(['reading', 'steps', 'outline']))
  // One Reading, and its steps asked once: never written again under the writer.
  expect(asked.filter((a) => a === 'reading')).toHaveLength(1)
  expect(asked.filter((a) => a === 'steps')).toHaveLength(1)
  // The outline is the writer's to shape: rename a chapter, add a scene, move it, add a chapter.
  const columns = outline.getByTestId('draft-column')
  // Each chapter says its number as the book will, over its name.
  await expect(columns.first().getByTestId('draft-chapter-number')).toHaveText('Chapter 1')
  await expect(columns.nth(1).getByTestId('draft-chapter-number')).toHaveText('Chapter 2')
  await columns.first().getByTestId('draft-chapter-title').click()
  await page.keyboard.press('ControlOrMeta+a')
  await page.keyboard.type('The inventory, again')
  await page.keyboard.press('Enter')
  await expect(columns.first().getByTestId('draft-chapter-title')).toHaveText(
    'The inventory, again',
  )
  await expect(sheet).toBeVisible()
  await columns.first().getByTestId('draft-add-scene').click()
  await page.keyboard.type('The attic')
  await page.keyboard.press('Enter')
  await page.keyboard.type('She climbs up.')
  await page.keyboard.press('Enter')
  await expect(columns.first().getByTestId('draft-scene')).toHaveCount(2)
  const attic = columns.first().getByTestId('draft-scene').filter({ hasText: 'The attic' })
  await expect(attic).toContainText('She climbs up.')
  await attic.focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(columns.nth(1).getByTestId('draft-scene').last()).toContainText('The attic')
  await expect(columns.first().getByTestId('draft-scene')).toHaveCount(1)
  await columns
    .nth(1)
    .getByTestId('draft-scene')
    .filter({ hasText: 'Fog' })
    .dragTo(columns.first().getByTestId('draft-scene').first(), {
      targetPosition: { x: 40, y: 6 },
    })
  await expect(columns.first().getByTestId('draft-scene').first()).toContainText('Fog')
  await outline.getByTestId('draft-add-chapter').click()
  await page.keyboard.type('High tide')
  await page.keyboard.press('Enter')
  await expect(columns).toHaveCount(3)
  await expect(columns.nth(2).getByTestId('draft-chapter-number')).toHaveText('Chapter 3')
  // No tip over the flow.
  await expect(page.locator('[data-look="tip"], .notice.tip')).toHaveCount(0)
  // Kept, the outline is the book's and the beats fill on the same sheet, then the first scenes.
  const outlines = asked.filter((a) => a === 'outline').length
  await sheet.getByTestId('setting-up-beats').click()
  await expect(sheet.getByTestId('with-ai-stage-title')).toHaveText('Beats', { timeout: 20_000 })
  await expect(page.locator('.shell .rail')).toHaveCount(0)
  await expect(page.getByTestId('setting-up-strip')).toHaveCount(0)
  const beats = sheet.getByTestId('setting-up-beats-columns')
  await expect(beats).toContainText('The inventory, again')
  await expect(beats).toContainText('The attic')
  await expect(beats).toContainText('High tide')
  await expect(beats.getByTestId('beats-chapter-number')).toHaveText([
    'Chapter 1',
    'Chapter 2',
    'Chapter 3',
  ])
  // Each scene's plan as the drawer's Notes show it: its aim, then its beats as a timeline.
  await expect(beats.getByTestId('beats-card')).toHaveCount(3, { timeout: 20_000 })
  await expect(beats.getByTestId('aim-card')).toHaveCount(3)
  await expect(beats.getByTestId('part-fold')).toHaveCount(0)
  await expect(
    beats.getByTestId('beats-card').first().getByTestId('beat-text').first(),
  ).toHaveValue('She opens the drawer.')
  await expect(sheet.getByTestId('setting-up-draft')).toBeEnabled()
  // The beats end on a choice: on to the Board, or the whole draft first; no leaving aside.
  await expect(sheet.getByTestId('setting-up-board')).toHaveText('Continue to the Board')
  await expect(sheet.getByTestId('setting-up-board')).toBeEnabled()
  await expect(sheet.getByTestId('setting-up-draft')).toHaveText('Write the whole draft first')
  await expect(sheet.getByTestId('setting-up-leave')).toHaveCount(0)
  // A beat changes in place, as in the drawer: type in it, Escape leaves it, the change kept.
  const first = beats.getByTestId('beats-card').first()
  const beatText = first.getByTestId('beat-text')
  await beatText.first().fill('She forces the drawer.')
  await beatText.first().press('Escape')
  await expect(beatText.first()).toHaveValue('She forces the drawer.')
  // Its beats sit on its scene structure's slots, the empty ones saying what goes there.
  await expect(first).toContainText('Goal')
  await expect(first).toContainText('Decision')
  await expect(first.getByTestId('beat-row')).toHaveCount(6)
  await expect(beatText.nth(2)).toHaveAttribute('placeholder', 'How it goes wrong.')
  // With the last slot filled, + Beat adds one past them.
  await beatText.last().fill('They set sail.')
  await first.hover()
  await first.getByTestId('beats-add-row').click()
  await page.keyboard.type('The tide turns.')
  await expect(first.getByTestId('beat-row')).toHaveCount(7)
  await expect(beatText.last()).toHaveValue('The tide turns.')
  await beatText.last().press('Escape')
  // The ensō plans one scene again, with a line on what should change.
  const card = beats.getByTestId('beats-scene').last()
  const planned = asked.length
  await card.hover()
  await card.getByTestId('beats-again').click()
  await card.getByTestId('beats-steer').fill('More fear')
  await card.getByTestId('beats-steer-go').click()
  await expect.poll(() => asked.length).toBeGreaterThan(planned)
  await expect(card.getByTestId('beat-text').first()).toHaveValue('She opens the drawer.', {
    timeout: 20_000,
  })
  // Emptied to write its own, a scene keeps its card once the empty beats are saved.
  const middle = beats.getByTestId('beats-scene').nth(1)
  const middleText = middle.getByTestId('beat-text')
  await middleText.nth(1).fill('')
  await middleText.first().fill('')
  await page.waitForTimeout(1200)
  await expect(middle.getByTestId('beats-card')).toBeVisible()
  await expect(middle.getByTestId('beat-row').first()).toBeVisible()
  await expect(middle).not.toContainText('Waiting')
  await middleText.first().fill('She opens the drawer.')
  await middleText.nth(1).fill('The map is not hers.')
  await middleText.nth(1).press('Escape')
  // The outline is in the book: no second one is asked for behind the beats, to wait on the Board.
  expect(asked.filter((a) => a === 'outline')).toHaveLength(outlines)
  // The Beats page says nothing of the draft's style or cost (2026-12-04).
  await expect(sheet.getByTestId('draft-plan')).toHaveCount(0)
  // Then the first draft, written into the whole book as Shiro goes, on the sheet itself (2026-12-04):
  // the book in Read, Shiro saying what it does above it, nothing of Write around it.
  drafting = true
  holdOn()
  await sheet.getByTestId('setting-up-draft').click()
  const book = sheet.getByTestId('draft-book')
  await expect(book).toBeVisible({ timeout: 20_000 })
  await expect(sheet.getByTestId('with-ai-stage-title')).toHaveText('First draft')
  // The page follows the words without running past them: how far above the sheet they ever went
  // (2026-12-04: the page landed on a later, empty section, then went back up).
  await page.evaluate(() => {
    const w = window as unknown as { __past: number }
    w.__past = 0
    setInterval(() => {
      const sc = document.querySelector('[data-testid=draft-book] .page')
      const live = sc?.querySelector('.sw-live')
      if (!sc || !live) return
      const r = live.getBoundingClientRect()
      if (!r.height) return
      w.__past = Math.max(w.__past, sc.getBoundingClientRect().top - r.bottom)
    }, 20)
  })
  await expect(sheet.getByTestId('setting-up-job-pause')).toBeVisible()
  // While Shiro writes, Pause sits with how far it is, on the left, a round icon: never the filled
  // button on the right, which means the way on (2026-12-05). Open it in Write waits for
  // the end.
  const pause = sheet.getByTestId('setting-up-job-pause')
  await expect(pause).not.toHaveClass(/primary/)
  await expect(pause).toHaveAccessibleName('Pause')
  const meterBox = await sheet.locator('.foot .meter').boundingBox()
  expect((await pause.boundingBox())!.x).toBeLessThan(meterBox!.x)
  await expect(sheet.getByTestId('setting-up-open-write')).toHaveCount(0)
  // In Read: the book takes no typing while Shiro writes.
  await expect(book.locator('.ProseMirror').first()).toHaveAttribute('contenteditable', 'false')
  // The first beat's prose is asked for, and waits on the hold, before the hold moves on to the
  // next: under load it can be asked a moment after the brief shows.
  const beatAsks = () => calls.filter((c) => c.includes('Write only this beat now')).length
  await expect.poll(beatAsks, { timeout: 20_000 }).toBeGreaterThan(0)
  // Until then, under Shiro's caret, the scene's brief, over the empty scene: the page does not
  // grow by it, so nothing moves when the first words take its place.
  const caretNote = book.locator('.sw-waiting')
  await expect(caretNote).toContainText('The map shows an island that is not there.')
  expect(
    await caretNote.evaluate((el) => {
      const sc = el.closest('.page')!
      const with_ = sc.scrollHeight
      ;(el as HTMLElement).style.display = 'none'
      const without = sc.scrollHeight
      ;(el as HTMLElement).style.display = ''
      return with_ - without
    }),
  ).toBe(0)
  // A scene no taller than its words (2026-12-05: the line under Shiro's caret was cut in
  // half, the next scene's title under it): the lines stay whole inside their own scene, which
  // paints nothing past its edge, and end before the next scene starts.
  const fits = await caretNote.evaluate((el) => {
    const sec = el.closest<HTMLElement>('section.scene-section')!
    sec.style.minHeight = '0px'
    const note = el.getBoundingClientRect()
    const box = sec.getBoundingClientRect()
    const next = sec.nextElementSibling?.getBoundingClientRect()
    sec.style.minHeight = ''
    return {
      inside: note.bottom <= box.bottom + 0.5,
      beforeNext: !next || note.bottom <= next.top + 0.5,
    }
  })
  expect(fits).toEqual({ inside: true, beforeNext: true })
  const firstBeat = calls.length
  const brief = release
  holdOn()
  brief()
  // The words come in the book itself, behind Shiro's caret.
  await expect(book.locator('.ProseMirror').first()).toContainText('The drawer stuck', {
    timeout: 20_000,
  })
  expect(calls.length).toBeGreaterThan(firstBeat)
  // A key typed in the book while Shiro writes says how to type (pick 7A).
  await book.getByText('The drawer stuck').first().click()
  await page.keyboard.press('a')
  await expect(page.getByTestId('draft-bar-hint')).toHaveText(
    'Pause to type. You can comment anywhere.',
  )
  await expect(caretNote).toHaveCount(0)
  // Space pages down, as in any page being read.
  const sheetPage = book.locator('.page')
  const top = await sheetPage.evaluate((el) => el.scrollTop)
  await page.keyboard.press(' ')
  await expect.poll(() => sheetPage.evaluate((el) => el.scrollTop)).toBeGreaterThan(top + 100)
  // Back where it was, the words' own place: the measure of the page following them starts again.
  await sheetPage.evaluate((el, y) => {
    el.scrollTop = y
    ;(window as unknown as { __past: number }).__past = 0
  }, top)
  // The page's way back to the chapter's head for the taste check, frame by frame: where the page
  // is, and whether the check has come.
  await page.evaluate(() => {
    const w = window as unknown as { __tops: [number, boolean][] }
    w.__tops = []
    const sample = () => {
      const book = document.querySelector('[data-testid=draft-book]')
      const sc = book?.querySelector('.page')
      if (sc) w.__tops.push([Math.round(sc.scrollTop), book!.hasAttribute('data-tasting')])
      requestAnimationFrame(sample)
    }
    requestAnimationFrame(sample)
  })
  hold = null
  release()
  // The first chapter drafted (its two scenes), the rest waits for the writer's taste check: the
  // book stops on the chapter, Shiro asking above it. The answer goes in its comment, in
  // the margin (6C): its chips fill the box, and the foot only goes on.
  // The stop is the same book on the same sheet, not a page of its own (2026-12-04).
  const taste = sheet.locator('[data-testid="draft-book"][data-tasting]')
  await expect(taste).toBeVisible({ timeout: 20_000 })
  await expect(taste.locator('.ProseMirror').first()).toContainText('The drawer stuck')
  await expect(page.getByTestId('draft-bar-hint')).toHaveCount(0)
  expect(await page.evaluate(() => (window as unknown as { __past: number }).__past)).toBeLessThan(
    40,
  )
  // It goes back to the chapter's head eased, over several frames, not in one. Where it starts
  // from depends on how far the page had followed the words, above the head or below it, so the
  // way is measured whatever its direction, once the page has stood still for thirty frames.
  const frames = () =>
    page.evaluate(() => (window as unknown as { __tops: [number, boolean][] }).__tops)
  await expect
    .poll(
      async () => {
        const f = (await frames()).filter(([, t]) => t).slice(-30)
        return f.length === 30 && f.every(([y]) => y === f[0]![0])
      },
      { timeout: 20_000 },
    )
    .toBe(true)
  // From the last frame before the check came: a page that went there at once is seen to jump.
  const all = await frames()
  const tops = all.slice(Math.max(0, all.findIndex(([, t]) => t) - 1)).map(([y]) => y)
  const landed = tops.at(-1)!
  // The way there: back from where it landed, the frames that stood still or moved toward it.
  const steps = tops.slice(1).map((y, i) => y - tops[i]!)
  const dir = Math.sign(steps.filter((d) => d !== 0).at(-1) ?? 0)
  let start = steps.length
  while (start > 0 && Math.sign(steps[start - 1]!) !== -dir) start--
  const way = tops.slice(start)
  const moves = steps.slice(start).filter((d) => d !== 0).length
  // A page under two pixels from its place does not move; past that, never in one frame.
  expect(moves).toBeGreaterThanOrEqual(Math.min(3, Math.abs(landed - way[0]!)))
  // And it stays there, the chapter's own first scene (not the title or a front-matter page
  // above it) at the page's top.
  const head = taste.locator('section.scene-section:not(.matter-page)').first()
  const headTop = await head.evaluate(
    (el) => el.getBoundingClientRect().top - el.closest('.page')!.getBoundingClientRect().top,
  )
  expect(Math.abs(headTop)).toBeLessThan(8)
  await expect(sheet.getByTestId('shiro-voice')).toContainText('How does it read?')
  await expect(sheet.getByTestId('setting-up-job-state')).toHaveText('The rest waits for you')
  // Under the chapter's last words, the scenes still to write wait as faint lines, the card over
  // them asking and going on (pick 5D); the foot says why in one line.
  const stop = taste.getByTestId('draft-stop')
  await expect(stop).toHaveAttribute('data-kind', 'taste')
  await expect(stop).toContainText('How does it read?')
  await expect(stop).toContainText(/\d+ scenes? waits?/)
  await expect(sheet.getByTestId('setting-up-job-again')).toHaveCount(0)
  await expect(sheet.getByTestId('setting-up-open-write')).toHaveCount(0)
  await expect(sheet.getByTestId('taste-go')).toHaveText('Reads well, continue')
  await expect(sheet.getByTestId('taste-skip')).toHaveCount(0)
  // Two answers (pick D): Change something opens the card under its question, to say what.
  const changeBox = stop.getByTestId('taste-change-box')
  await expect(changeBox).toHaveCount(0)
  await stop.getByTestId('taste-change').click()
  await expect(changeBox).toBeVisible()
  const what = changeBox.getByTestId('taste-what')
  await expect(what).toBeFocused()
  await expect(stop.getByTestId('taste-go')).toHaveCount(0)
  await expect(page.getByTestId('shiro-panel')).toHaveCount(0)
  // Escape closes it, not the sheet.
  await page.keyboard.press('Escape')
  await expect(changeBox).toHaveCount(0)
  await expect(stop).toBeVisible()
  await stop.getByTestId('taste-change').click()
  await expect(changeBox.getByTestId('taste-send')).toBeDisabled()
  const dialogue = changeBox.getByRole('button', { name: 'More dialogue' })
  await dialogue.click()
  await expect(dialogue).toHaveAttribute('aria-pressed', 'true')
  await expect(changeBox.getByTestId('taste-send')).toBeEnabled()
  await what.focus()
  // The next chapter's words wait on the hold, to comment while Shiro writes.
  holdOn()
  const beatsSoFar = beatAsks()
  await page.keyboard.press('Enter')
  await expect(taste).toHaveCount(0, { timeout: 20_000 })
  // Back to the book as Shiro goes on: a comment asking Shiro waits for the chapter's end (pick 4B).
  await expect(book).toBeVisible({ timeout: 20_000 })
  await expect.poll(beatAsks, { timeout: 20_000 }).toBeGreaterThan(beatsSoFar)
  await book
    .locator('.ProseMirror p', { hasText: 'The drawer stuck' })
    .first()
    .click({ clickCount: 3 })
  await page.getByRole('toolbar').getByRole('button', { name: 'Comment' }).click()
  const draftComment = page.getByTestId('comment-draft')
  await expect(draftComment.getByRole('textbox', { name: 'Your comment' })).toBeFocused()
  await page.keyboard.type('She should sound more tired from here on.')
  await page.keyboard.press('Enter')
  const held = page
    .locator('[data-comment-card]')
    .filter({ hasText: 'more tired' })
    .getByTestId('comment-held')
  await expect(held).toContainText('Shiro will look at this when', { timeout: 20_000 })
  const threadsBefore = asked.filter((a) => a === 'steer').length
  expect(threadsBefore).toBe(0)
  await page.screenshot({ path: 'test-results/book-stream/en-paper-1-streaming.png' })
  hold = null
  release()
  // Every scene drafted: a look at the whole before Write. The held comment was taken up at the
  // chapter's end: it became a rule for the rest of the book (pick 5A).
  await expect.poll(() => asked.filter((a) => a === 'steer').length, { timeout: 20_000 }).toBe(1)
  const review = sheet.getByTestId('draft-review')
  await expect(review).toBeVisible({ timeout: 20_000 })
  await expect(sheet.getByTestId('setting-up-job-state')).toContainText('First draft ready')
  // The engine: each scene briefed before it is written, the ledger noted after it, and a later
  // scene written with both, the scene before at length and the next one in view.
  expect(asked.filter((a) => a === 'scene_brief')).toHaveLength(3)
  expect(asked.filter((a) => a === 'story_ledger')).toHaveLength(3)
  const later = calls.filter((c) => c.includes('Write only this beat now')).at(-1)!
  expect(later).toContain('The brief for this scene')
  expect(later).toContain('The story ledger')
  expect(later).toContain('Who drew the island?')
  expect(later).toContain('This is scene 3 of 3')
  expect(later).toContain('The scene before')
  // The plan was made once, its setup planted in the first scene's first beat, paid off in the
  // third's; the style and the taste check's rules reach every scene after them.
  expect(asked.filter((a) => a === 'payoffs')).toHaveLength(1)
  expect(asked.filter((a) => a === 'taste')).toHaveLength(1)
  const beatsWritten = calls.filter((c) => c.includes('Write only this beat now'))
  expect(beatsWritten[0]).toContain('In this beat: Plant this')
  expect(later).toContain('Pay this off')
  expect(later).toContain('Long sentences. Dread before every reveal.')
  expect(later).toContain('Keep more dialogue than description.')
  // Each chapter drafted to its end is checked; what the check found waits on its scene, and
  // Write again fixes it.
  expect(asked.filter((a) => a === 'continuity')).toHaveLength(2)
  const check = review.getByTestId('draft-check')
  await expect(check).toHaveCount(1)
  await expect(check).toContainText('The drawer was already open')
  const before = asked.length
  await check.getByTestId('draft-fix').click()
  await expect.poll(() => asked.length).toBeGreaterThan(before)
  await expect(review.getByTestId('draft-check')).toHaveCount(0, { timeout: 20_000 })
  await sheet.getByTestId('setting-up-open-write').click()
  await expect(sheet).toBeHidden()
  await expect(page).toHaveURL(/\/write/)
  await expect(page.locator('.shell .rail')).toBeVisible()
  // The draft is in the book at once, as Shiro's: no Keep scene by scene (2026-12-03).
  await expect(page.locator('.ProseMirror').first()).toContainText('The drawer stuck')
  await expect(page.locator('.ai-ghost')).toHaveCount(0)
  await expect(page.locator('.choices .primary')).toHaveCount(0)
})

test('With AI: the parts of the book, a sketch of named rows, moved, set aside, and written again with a change suggested in a comment', async ({
  page,
}) => {
  await seed(page)
  const asked: string[] = []
  const bodies: string[] = []
  await mockModel(page, asked, {
    bodies,
    replies: {
      rows: { rows: ['Opening: The maps.', 'Close: She stays.'], more: ['Coda: Spring comes.'] },
    },
  })
  const sheet = await spark(page, 'The Island Not There')
  const screen = sheet.getByTestId('setup-screen')
  await expect(screen).toBeVisible({ timeout: 20_000 })
  const next = sheet.getByTestId('setting-up-next')
  for (let i = 0; i < 5; i++) await next.click()
  // A first sketch, said so; each row its name, and what it covers on the lines under it.
  const list = screen.getByTestId('setup-how-it-goes')
  await expect(screen.getByTestId('setup-sketch')).toContainText('A first sketch')
  const names = list.getByTestId('setup-how-it-goes-name')
  await expect(names).toHaveCount(2)
  await expect(names.nth(0)).toHaveValue('Beginning')
  await expect(list.getByTestId('setup-how-it-goes-line').nth(0)).toHaveValue(
    'Maëlle finds the island in Yann’s maps.',
  )
  // Alt+↓ moves a row, the caret with it.
  await names.nth(0).focus()
  await page.keyboard.press('Alt+ArrowDown')
  await expect(names.nth(1)).toHaveValue('Beginning')
  await expect(names.nth(1)).toBeFocused()
  // The grip drags a row to where it goes.
  await list.getByTestId('setup-how-it-goes-row').nth(1).hover()
  await list
    .getByTestId('setup-how-it-goes-grip')
    .nth(1)
    .dragTo(list.getByTestId('setup-how-it-goes-row').nth(0))
  await expect(names.nth(0)).toHaveValue('Beginning')
  await names.nth(0).focus()
  await page.keyboard.press('Alt+ArrowDown')
  // ✕ sets a row aside, to put back.
  await list.getByTestId('setup-how-it-goes-remove').nth(0).click()
  await expect(names).toHaveCount(1)
  await list.getByTestId('setup-how-it-goes-aside-toggle').click()
  await expect(list.getByTestId('setup-how-it-goes-aside-row')).toContainText('She stays.')
  await list.getByTestId('setup-how-it-goes-put-back').click()
  await expect(names).toHaveCount(2)
  await expect(names.nth(1)).toHaveValue('End')
  // Suggest a change under the list opens a comment in the margin, level with the question,
  // @Shiro already in its words (picks 1A, 2A); what is sent there writes it again, the rows it
  // replaces going to Set aside, Shiro's extra one offered beside the list.
  const tell = screen.getByTestId('setup-tell-how-it-goes')
  await expect(tell).toHaveText('Suggest a change')
  await tell.click()
  const margin = sheet.getByTestId('setup-margin')
  const draft = margin.getByTestId('setup-comment-draft')
  await expect(draft).toBeVisible()
  const box = draft.getByTestId('setup-comment-text')
  await expect(box).toBeFocused()
  await expect(box).toContainText('@Shiro')
  await expect(page.getByTestId('shiro-panel')).toHaveCount(0)
  await page.keyboard.type('Shorter, and end in spring')
  await page.keyboard.press('Enter')
  await expect(names.nth(0)).toHaveValue('Opening')
  await expect(names).toHaveCount(2)
  expect(asked).toContain('rows')
  expect(bodies.at(-1)).toContain('Shorter, and end in spring')
  await expect(list.getByTestId('setup-how-it-goes-aside-toggle')).toHaveText(/Set aside · 2/)
  // Shiro answers under the comment, the change made at once, with Undo (4A).
  const thread = margin.getByTestId('setup-comment')
  await expect(thread).toContainText('@Shiro Shorter, and end in spring')
  await expect(thread.getByTestId('setup-comment-answer')).toContainText('Done')
  await expect(screen.locator('[data-comment-at="q:how-it-goes"][data-commented]')).toHaveCount(1)
  await thread.getByTestId('setup-comment-undo').click()
  await expect(names.nth(0)).toHaveValue('Beginning')
  await expect(thread).toContainText('Undone')
  await expect(thread.getByTestId('setup-comment-undo')).toHaveCount(0)
  // ✓ lets the thread go.
  await thread.getByTestId('setup-comment-resolve').click()
  await expect(margin.getByTestId('setup-comment')).toHaveCount(0)
  // A row's bubble, on hover, opens a comment on that row alone (2A).
  await list.getByTestId('setup-how-it-goes-row').nth(0).hover()
  await list.getByTestId('setup-how-it-goes-comment').nth(0).click()
  await expect(margin.getByTestId('setup-comment-draft')).toBeVisible()
  await expect(screen.locator('[data-comment-at="q:how-it-goes:0"][data-commented]')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(margin.getByTestId('setup-comment-draft')).toHaveCount(0)
  await tell.click()
  // The box takes the focus a few frames after the click: typed before, the words went nowhere.
  await expect(box).toBeFocused()
  await page.keyboard.type('Shorter, and end in spring')
  await page.keyboard.press('Enter')
  await expect(names.nth(0)).toHaveValue('Opening')
  await list.getByTestId('setup-how-it-goes-extras').getByRole('button', { name: /Coda/ }).click()
  await expect(names).toHaveCount(3)
  await expect(names.nth(2)).toHaveValue('Coda')
  // No Another, no ensō on a row, no More ideas.
  await expect(list.getByTestId('setup-how-it-goes-again')).toHaveCount(0)
  await expect(list.getByTestId('setup-how-it-goes-more')).toHaveCount(0)
})

test('With AI: the idea page reads like a template’s, one box for the notes', async ({ page }) => {
  await seed(page)
  await page.goto('/#/')
  const titlePage = page.getByTestId('new-project-page')
  await page.getByTestId('new-project-card').click()
  await titlePage.getByRole('radio', { name: /With AI/ }).click()
  await titlePage.getByTestId('create-go').click()
  const idea = titlePage.getByTestId('create-spark')
  await expect(idea).toContainText('How it goes')
  await expect(idea.getByTestId('spark-spelling')).toBeVisible()
  // One box for the notes: the questions come after Reading, in the steps Shiro writes.
  await expect(titlePage.getByTestId('start-spark-text')).toBeVisible()
  await expect(titlePage.getByTestId('spark-ask-me')).toHaveCount(0)
  // Enter in the title goes down to the notes and starts nothing: only Cmd+Enter starts.
  await titlePage.getByTestId('start-spark-text').fill('A book about meditation for beginners')
  await titlePage.getByLabel('Title').fill('The Art of Meditation')
  await titlePage.getByLabel('Title').press('Enter')
  await expect(titlePage.getByTestId('start-spark-text')).toBeFocused()
  await expect(idea).toBeVisible()
  await expect(titlePage.getByTestId('start-spark-text')).toBeEditable()
  // Typed away from any field (a click on the page), the letters land in the notes, after them.
  await idea.locator('.side .face').click({ position: { x: 4, y: 4 } })
  await expect(titlePage.getByTestId('start-spark-text')).not.toBeFocused()
  await page.keyboard.type(' A')
  await expect(titlePage.getByTestId('start-spark-text')).toBeFocused()
  await expect(titlePage.getByTestId('start-spark-text')).toHaveText(
    'A book about meditation for beginners A',
  )
  // The title keeps its own letters.
  await titlePage.getByLabel('Title').press(LINE_END)
  await page.keyboard.type('!')
  await expect(titlePage.getByLabel('Title')).toHaveValue('The Art of Meditation!')
  // Other ways to start: back on the doors.
  await idea.getByTestId('spark-other').click()
  await expect(titlePage.getByTestId('create-doors')).toBeVisible()
})

test('With AI: what the writer gave is kept, back to the doors, closed, reloaded, until Read it', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await seed(page)
  await mockModel(page)
  await page.goto('/#/')
  const titlePage = page.getByTestId('new-project-page')
  const openIdea = async () => {
    await page.getByTestId('new-project-card').click()
    await titlePage.getByRole('radio', { name: /With AI/ }).click()
    await titlePage.getByTestId('create-go').click()
    await expect(titlePage.getByTestId('start-spark')).toBeVisible()
  }
  await openIdea()
  await titlePage.getByLabel('Title').fill('The Island Not There')
  await titlePage.getByTestId('start-spark-text').fill('Maëlle finds the maps of an island.')
  await titlePage
    .getByTestId('start-spark')
    .locator('input[type=file]')
    .setInputFiles({ name: 'map.txt', mimeType: 'text/plain', buffer: Buffer.from('An island.') })
  await expect(titlePage.getByTestId('start-spark')).toContainText('map.txt')

  // Other ways to start, then With AI again: the notes, the file and the title are there.
  await titlePage.getByTestId('spark-other').click()
  await expect(titlePage.getByTestId('create-doors')).toBeVisible()
  await titlePage.getByTestId('create-go').click()
  await expect(titlePage.getByTestId('start-spark-text')).toContainText('Maëlle finds the maps')
  await expect(titlePage.getByTestId('start-spark')).toContainText('map.txt')
  await expect(titlePage.getByLabel('Title')).toHaveValue('The Island Not There')

  // A reload: the draft comes back from the device, and says so.
  await page.waitForTimeout(600)
  await page.reload()
  await openIdea()
  await expect(titlePage.getByTestId('start-spark-text')).toContainText('Maëlle finds the maps')
  await expect(titlePage.getByTestId('start-spark')).toContainText('map.txt')
  await expect(titlePage.getByLabel('Title')).toHaveValue('The Island Not There')
  await expect(titlePage.getByTestId('start-spark-kept')).toContainText('Your notes from')

  // Start over empties the box, and can be undone.
  await titlePage.getByTestId('start-spark-start-over').click()
  await expect(titlePage.getByTestId('start-spark-text')).not.toContainText('Maëlle')
  await expect(titlePage.getByTestId('start-spark')).not.toContainText('map.txt')
  await titlePage.getByTestId('start-spark-bring-back').click()
  await expect(titlePage.getByTestId('start-spark-text')).toContainText('Maëlle finds the maps')

  // Read it: the book holds the notes, and the next With AI starts empty.
  await titlePage.getByTestId('create-go').click()
  // The page closes over the notes, not over an empty box.
  await expect(titlePage.getByTestId('start-spark-text')).toContainText('Maëlle finds the maps')
  await expect(page.getByTestId('setting-up-sheet')).toBeVisible({ timeout: 20_000 })
  // New project's draft leaves the device a moment after the sheet shows (up to two seconds on a
  // busy machine): the reload waits for it, not for a fixed time. The book's own draft, kept by
  // the sheet, is not this page's.
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<string[]>((done) => {
            const r = indexedDB.open('shiro-drafts')
            // Never made here: the app makes it, with its store.
            r.onupgradeneeded = () => r.transaction!.abort()
            r.onerror = () => done([])
            r.onsuccess = () => {
              const q = r.result.transaction('spark').objectStore('spark').getAllKeys()
              q.onsuccess = () => (r.result.close(), done(q.result.map(String)))
            }
          }),
      ),
    )
    .not.toContainEqual(expect.stringMatching(/^new-book:/))
  await page.goto('/#/')
  await page.reload()
  await openIdea()
  await expect(titlePage.getByTestId('start-spark-text')).not.toContainText('Maëlle')
  await expect(titlePage.getByTestId('start-spark-kept')).toHaveCount(0)
})

test('With AI: a file too large is said as it is added, and one that cannot be saved stops Start in the same book', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await seed(page)
  await mockModel(page)
  await page.goto('/#/')
  // A draft from an earlier visit holds a file over the limit, kept on this device before it was
  // checked as it is added now.
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((done, fail) => {
      const r = indexedDB.open('shiro-drafts', 1)
      r.onupgradeneeded = () => r.result.createObjectStore('spark')
      r.onsuccess = () => done(r.result)
      r.onerror = () => fail(r.error)
    })
    const data = new Uint8Array(31 * 1024 * 1024)
    await new Promise((done, fail) => {
      const tx = db.transaction('spark', 'readwrite')
      tx.objectStore('spark').put(
        {
          v: 1,
          at: Date.now(),
          title: 'Two Tides',
          text: 'Maëlle finds the maps of an island.',
          files: [{ id: 0, name: 'scan.txt', kind: 'text', data }],
          left: [],
        },
        'new-book:here',
      )
      tx.oncomplete = done
      tx.onerror = () => fail(tx.error)
    })
    db.close()
  })
  await page.reload()
  const titlePage = page.getByTestId('new-project-page')
  await page.getByTestId('new-project-card').click()
  await titlePage.getByRole('radio', { name: /With AI/ }).click()
  await titlePage.getByTestId('create-go').click()
  const box = titlePage.getByTestId('start-spark')
  await expect(box).toContainText('scan.txt')
  await expect(titlePage.getByLabel('Title')).toHaveValue('Two Tides')

  // A file over 30 MB added now is refused at once, with its name.
  await box.locator('input[type=file]').setInputFiles({
    name: 'big.txt',
    mimeType: 'text/plain',
    buffer: Buffer.alloc(31 * 1024 * 1024),
  })
  await expect(box).toContainText('big.txt is over 30 MB')
  await expect(box.getByRole('button', { name: 'Remove big.txt' })).toHaveCount(0)

  // Start: the book is made, the file cannot be saved, and the page says which and waits.
  await titlePage.getByTestId('create-go').click()
  await expect(titlePage.getByRole('alert')).toHaveText(
    'This file couldn’t be saved: scan.txt. Remove it or try again.',
  )
  await expect(box).toContainText('Maëlle finds the maps')
  await expect(page.getByTestId('setting-up-sheet')).toHaveCount(0)

  // Without it, Start goes on in the book already made: one book of that title.
  await box.getByRole('button', { name: 'Remove scan.txt' }).click()
  await titlePage.getByTestId('create-go').click()
  await expect(page.getByTestId('setting-up-sheet')).toBeVisible({ timeout: 20_000 })
  await page.goto('/#/')
  await expect(page.locator('[data-project]').filter({ hasText: 'Two Tides' })).toHaveCount(1)
})

test('With AI: an image alone, to a model that cannot see, is said before anything is sent', async ({
  page,
}) => {
  await seed(page)
  const asked: string[] = []
  await mockModel(page, asked)
  await page.goto('/#/')
  const titlePage = page.getByTestId('new-project-page')
  await page.getByTestId('new-project-card').click()
  await page.keyboard.type('Harbour Lights')
  await titlePage.getByRole('radio', { name: /With AI/ }).click()
  await titlePage.getByTestId('create-go').click()
  const box = titlePage.getByTestId('start-spark')
  await box.locator('input[type=file]').setInputFiles({
    name: 'map.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      'base64',
    ),
  })
  await expect(box).toContainText('map.png')
  await titlePage.getByTestId('create-go').click()
  // The local model sees no images, and there are no notes: nothing to read, so nothing is asked.
  const sheet = page.getByTestId('setting-up-sheet')
  await expect(sheet.getByTestId('start-unread')).toHaveText(/can’t see images/, {
    timeout: 20_000,
  })
  await expect(sheet.getByTestId('start-change-idea')).toBeVisible()
  await expect(sheet.getByTestId('start-blank')).toBeVisible()
  expect(asked).not.toContain('reading')
})

test('With AI: Cmd+Enter reads the notes, Enter starts a paragraph in them', async ({ page }) => {
  await seed(page)
  const asked: string[] = []
  await mockModel(page, asked)
  const sheet = await spark(page, 'The Island by Keys', true)
  await expect(sheet).toContainText('Maëlle and Yann', { timeout: 20_000 })
  expect(asked).toContain('reading')
})

test('With AI: the steps stand over the book, closed only to Home', async ({ page }) => {
  await seed(page, true)
  await mockModel(page)
  const sheet = await spark(page, 'Salt Roads')
  await expect(sheet).toContainText('Maëlle and Yann', { timeout: 20_000 })
  // The Board behind is not the writer's yet: no tour lights it.
  await page.waitForTimeout(1500)
  await expect(page.getByTestId('lens-tour')).toBeHidden()
  // Escape never closes the steps; the ✕ does, to Home, never to the book behind: no strip, no
  // tour of a book that is not the writer's yet.
  await page.keyboard.press('Escape')
  await expect(sheet).toBeVisible()
  await sheet.getByTestId('setting-up-close').click()
  await expect(sheet).toBeHidden()
  await expect(page).toHaveURL(/#\/$/)
  await expect(page.getByTestId('setting-up-strip')).toHaveCount(0)
  await expect(page.getByTestId('lens-tour')).toHaveCount(0)
})

test('With AI: closed on a step, Home says so and the book opens on it again', async ({ page }) => {
  await seed(page)
  await mockModel(page)
  const sheet = await spark(page, 'Low Water')
  await expect(sheet.getByTestId('setup-screen')).toBeVisible({ timeout: 20_000 })
  // The book's kind, template and length, then the cast.
  for (let i = 0; i < 3; i++) await sheet.getByTestId('setting-up-next').click()
  await expect(sheet.getByTestId('setup-who-is-in-it-card')).toHaveCount(2)
  // Closed: Home, where the book keeps where it stands.
  await page.getByTestId('setting-up-close').click()
  await expect(page).toHaveURL(/#\/$/)
  const book = page.locator('[data-project]').filter({ hasText: 'Low Water' }).first()
  await expect(page.getByTestId('setting-up').first()).toContainText('Setting up · The cast')
  await expect(book).toBeVisible()
  await book.click()
  await expect(page.getByTestId('setting-up-sheet')).toBeVisible()
  await expect(page.getByTestId('setup-step-the-cast')).toHaveAttribute('aria-current', 'step')
  await expect(page.getByTestId('setup-who-is-in-it-card')).toHaveCount(2)
})

test('With AI: World or Research waits for Reading, which keeps the kind it finds', async ({
  page,
}) => {
  await seed(page)
  let answer = () => {}
  const readingAfter = new Promise<void>((done) => (answer = done))
  await mockModel(page, [], {
    readingAfter,
    replies: {
      reading: {
        ...(REPLIES.reading as object),
        fiction: false,
        genre: '',
        template: '',
        found: ['Bees on city roofs'],
      },
    },
  })
  const sheet = await spark(page, 'Bees Above')
  // The lens pill stays behind the steps' dialog, out of reach of a screen reader while it shows.
  const lens = page.getByRole('navigation', { name: 'Lens', includeHidden: true })
  // The book was made as fiction before Shiro read a word: neither lens shows while it reads.
  const button = (name: string) => lens.getByRole('button', { name, includeHidden: true })
  await expect(button('Board')).toBeVisible()
  await expect(button('World')).toHaveCount(0)
  await expect(button('Research')).toHaveCount(0)
  // Its address opens the Board instead.
  const board = page.url()
  await page.goto(board.replace(/\/board.*$/, '/world'))
  await expect(page).toHaveURL(/\/board/)
  answer()
  await expect(sheet).toContainText('Bees on city roofs')
  await expect(button('Research')).toBeVisible()
  await expect(button('World')).toHaveCount(0)
})

test('With AI: the cover step, three made with FLUX.2 klein while the questions are answered, the title set over them', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await seed(page)
  // The writer's own Replicate key: covers run on it, not on Shiro Cloud.
  await page.addInitScript(() => sessionStorage.setItem('shiro.secret.replicate', 'r8_test'))
  const asked: string[] = []
  await mockModel(page, asked, {
    replies: {
      covers: {
        covers: [
          {
            look: 'Watercolour',
            prompt: 'A lighthouse on a cliff in fog, soft washes of grey #9AA5AE.',
            type: 'cormorant',
          },
          {
            look: 'Linocut',
            prompt: 'A lighthouse on a cliff in fog, carved lines, two inks. No text anywhere.',
            type: 'oswald',
          },
          {
            look: 'Photograph',
            prompt: 'A lighthouse on a cliff in fog at dusk, on film.',
            type: 'playfair',
          },
        ],
      },
    },
  })
  const COLOURS: [number, number, number][] = [
    [120, 150, 170],
    [40, 60, 90],
    [190, 160, 120],
    [200, 120, 90],
  ]
  const runs: { url: string; input: Record<string, unknown> }[] = []
  await page.route('https://api.replicate.com/**', async (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.method() === 'POST') {
      runs.push({ url: req.url(), input: req.postDataJSON().input })
      return r.fulfill({ headers: CORS, json: { id: `p${runs.length}`, status: 'starting' } })
    }
    const id = req.url().split('/').pop()
    return r.fulfill({
      headers: CORS,
      json: { id, status: 'succeeded', output: [`https://replicate.delivery/${id}.png`] },
    })
  })
  await page.route('https://replicate.delivery/**', (r) => {
    const n = Number(/p(\d+)\.png/.exec(r.request().url())?.[1] ?? 1)
    return r.fulfill({
      headers: { ...CORS, 'content-type': 'image/png' },
      body: picture(COLOURS[(n - 1) % COLOURS.length]!),
    })
  })

  const sheet = await spark(page, 'The Island Not There')
  const screen = sheet.getByTestId('setup-screen')
  await expect(screen).toBeVisible({ timeout: 20_000 })
  // Described and made as soon as the steps are written, three at once, on klein at 2:3.
  await expect.poll(() => runs.length, { timeout: 10_000 }).toBe(3)
  expect(asked).toContain('covers')
  for (const run of runs) {
    expect(run.url).toContain('/models/black-forest-labs/flux-2-klein-9b/predictions')
    expect(run.input).toMatchObject({ aspect_ratio: '2:3', go_fast: true })
    // The art never carries letters, nor is told about them: "No text" draws text.
    expect(String(run.input.prompt)).toMatch(/upper third and the lowest fifth are calm open space/)
    expect(String(run.input.prompt)).not.toMatch(/\btext\b/i)
  }
  // The questions go on as they did; the covers have a step of their own, before the last look.
  await expect(sheet.getByTestId('start-covers')).toHaveCount(0)
  const next = sheet.getByTestId('setting-up-next')
  const covers = sheet.getByTestId('start-covers')
  while (!(await covers.isVisible())) {
    await expect(screen.getByTestId('setup-look')).toHaveCount(0)
    await next.click()
  }
  // Made already, the first time the step opens they show as being made, for three seconds.
  await expect(screen.getByText(/^Shiro is making three/)).toBeVisible()
  await expect(covers.locator('.frame.loading')).toHaveCount(3)
  await expect(covers.getByTestId('cover-art')).toHaveCount(0)
  await expect(screen.getByText(/^Here are three covers for your book/)).toBeVisible()
  await expect(covers.getByTestId(/^start-cover-\d$/)).toHaveCount(3)
  await expect(covers.getByTestId('start-cover-0')).toHaveAttribute('aria-checked', 'true')
  await expect(covers.getByTestId('start-cover-describe')).toBeVisible()
  // The title and the pen name are HTML over the art, in each cover's typeface.
  const art = covers.getByTestId('start-cover-0').getByTestId('cover-art')
  await expect(art.getByTestId('cover-art-title')).toHaveText(/The Island Not There/)
  await expect(art.getByTestId('cover-art-title')).toHaveCSS('font-family', /Cormorant Garamond/)
  await expect(covers.getByTestId('start-cover-1').getByTestId('cover-art-title')).toHaveText(
    /THE ISLAND NOT THERE/,
  )
  await page.waitForTimeout(3000)
  await page.screenshot({ path: 'test-results/with-ai-covers.png' })

  // Another picked.
  await covers.getByTestId('start-cover-2').click()
  await expect(covers.getByTestId('start-cover-2')).toHaveAttribute('aria-checked', 'true')

  // On to the last look, which says the cover will be made.
  await next.click()
  await expect(screen.getByTestId('setup-look')).toBeVisible()
  await expect(screen.getByTestId('setup-makes').locator('[data-makes="cover"]')).toBeVisible()
  await page.waitForTimeout(1500)
  await page.screenshot({ path: 'test-results/with-ai-covers-look.png' })

  // Made, the book has the cover, the title set over it: Home's shelf shows it.
  await next.click()
  await expect(sheet.getByTestId('setup-screen')).toHaveCount(0, { timeout: 20_000 })
  // The steps leave while the book is still being made: the cover is in once the sheet has gone
  // on to the outline, which can take more than ten seconds on a busy machine.
  await expect(
    sheet.getByTestId('setting-up-outline').or(sheet.getByTestId('setting-up-outline-waiting')),
  ).toBeVisible({ timeout: 30_000 })
  await page.goto('/#/')
  const shelf = page.locator('.projects').getByRole('button', { name: 'Open The Island Not There' })
  await expect(shelf.locator('img')).toBeVisible({ timeout: 10_000 })
})

test('With AI: covers that did not come say why, come with Try again, and Skip goes on without', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await seed(page)
  await page.addInitScript(() => sessionStorage.setItem('shiro.secret.replicate', 'r8_test'))
  const asked: string[] = []
  let down = true
  await mockModel(page, asked, {
    fails: (name) => name === 'covers' && down,
    replies: {
      covers: {
        covers: ['Watercolour', 'Linocut', 'Photograph'].map((look) => ({
          look,
          prompt: `A lighthouse on a cliff in fog, ${look.toLowerCase()}.`,
          type: 'serif',
        })),
      },
    },
  })
  const runs: string[] = []
  await page.route('https://api.replicate.com/**', async (r) => {
    const req = r.request()
    if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: CORS })
    if (req.method() === 'POST') {
      runs.push(req.url())
      return r.fulfill({ headers: CORS, json: { id: `p${runs.length}`, status: 'starting' } })
    }
    const id = req.url().split('/').pop()
    return r.fulfill({
      headers: CORS,
      json: { id, status: 'succeeded', output: [`https://replicate.delivery/${id}.png`] },
    })
  })
  await page.route('https://replicate.delivery/**', (r) =>
    r.fulfill({ headers: { ...CORS, 'content-type': 'image/png' }, body: picture([40, 60, 90]) }),
  )

  const sheet = await spark(page, 'The Island Not There')
  const screen = sheet.getByTestId('setup-screen')
  await expect(screen).toBeVisible({ timeout: 20_000 })
  const next = sheet.getByTestId('setting-up-next')
  const covers = sheet.getByTestId('start-covers')
  while (!(await covers.isVisible())) await next.click()
  // Shiro's three could not be described: the step says why, never an empty row.
  const failed = covers.getByTestId('start-cover-ideas-failed')
  await expect(failed).toBeVisible()
  await expect(failed).toContainText('The model is busy right now.')
  await expect(screen.getByText(/^Shiro couldn’t make covers this time/)).toBeVisible()
  await expect(covers.getByTestId('start-cover-describe')).toBeVisible()
  await expect(covers.getByTestId('start-cover-none')).toHaveCount(0)
  expect(runs).toHaveLength(0)
  // Try again: the three are described and made.
  down = false
  await failed.getByTestId('start-cover-retry').click()
  await expect.poll(() => runs.length, { timeout: 10_000 }).toBe(3)
  await expect(covers.getByTestId(/^start-cover-\d$/)).toHaveCount(3)
  await expect(failed).toHaveCount(0)
  await expect(screen.getByText(/^Here are three covers for your book/)).toBeVisible()
  // Skip, next to Next, goes on without a cover: the last look makes none.
  const skip = sheet.getByTestId('setting-up-cover-skip')
  await expect(skip).toHaveText('Skip')
  await skip.click()
  await expect(screen.getByTestId('setup-look')).toBeVisible()
  await expect(screen.getByTestId('setup-makes').locator('[data-makes="cover"]')).toHaveCount(0)
})

test('With AI: Reading has no Stop, and the questions take the focus', async ({ page }) => {
  await seed(page)
  let answer = () => {}
  const readingAfter = new Promise<void>((done) => (answer = done))
  const asked: string[] = []
  await mockModel(page, asked, { readingAfter })
  const sheet = await spark(page, 'The Island Not There')
  const reading = sheet.getByTestId('start-reading')
  // Shiro's line is the one live region: the stage around it is not one too.
  await expect(reading.getByTestId('shiro-voice')).toBeVisible()
  await expect(reading).not.toHaveAttribute('role')
  await expect(reading.locator('[role=status], [aria-live]')).toHaveCount(1)
  // No Stop at the foot while the model reads: only the first draft has Pause / Play.
  await expect.poll(() => asked.includes('reading')).toBe(true)
  await expect(sheet.getByTestId('setting-up-stop')).toHaveCount(0)
  // The questions that come take the focus.
  answer()
  const screen = sheet.getByTestId('setup-screen')
  await expect(screen).toBeVisible({ timeout: 20_000 })
  await expect(sheet.getByTestId('setting-up-stop')).toHaveCount(0)
  await expect.poll(() => screen.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  expect(asked.filter((a) => a === 'reading')).toHaveLength(1)
})

test('With AI: the outline’s chapters and cards move, go with Undo, and an outline emptied waits for the writer', async ({
  page,
}) => {
  test.setTimeout(120_000)
  await seed(page)
  const asked: string[] = []
  // Two parts of two chapters each, each chapter one scene.
  const parts = {
    chapters: ['One', 'Two', 'Three', 'Four'].map((title, i) => ({
      title,
      part: i < 2 ? 'Part I' : 'Part II',
      scenes: [`${title} a`, `${title} b`].map((t) => ({
        title: t,
        synopsis: 'She goes on.',
        beat: '',
        card: '',
      })),
    })),
  }
  await mockModel(page, asked, { replies: { outline: parts } })
  const sheet = await spark(page, 'The Island Not There')
  await expect(sheet.getByTestId('setup-screen')).toBeVisible({ timeout: 20_000 })
  const outline = sheet.getByTestId('setting-up-outline')
  // Shiro's answers as they are, to the last look, then the outline.
  const next = sheet.getByTestId('setting-up-next')
  for (let i = 0; i < 12 && (await next.textContent())?.trim() !== 'Make the outline'; i++)
    await next.click()
  await next.click()
  await expect(outline).toBeVisible({ timeout: 20_000 })
  const columns = outline.getByTestId('draft-column')
  await expect(columns).toHaveCount(4)
  const partOf = async () =>
    columns.evaluateAll((cols) =>
      cols.map((c) => c.querySelector('[data-testid=draft-part]')?.textContent?.trim() ?? ''),
    )
  await expect.poll(partOf).toEqual(['Part I', '', 'Part II', ''])

  // Part II's first chapter, picked up and let go where it was: still Part II's.
  const head = (i: number) => columns.nth(i).locator('.sc-head')
  await head(2).dragTo(head(2), { targetPosition: { x: 30, y: 20 } })
  await head(2).dragTo(head(2), { targetPosition: { x: 240, y: 20 } })
  await expect.poll(partOf).toEqual(['Part I', '', 'Part II', ''])
  // Part I's last chapter, dropped on Part II's side of the edge: it opens Part II.
  await head(1).dragTo(head(2), { targetPosition: { x: 30, y: 20 } })
  await expect.poll(partOf).toEqual(['Part I', 'Part II', '', ''])
  await expect(columns.nth(1).getByTestId('draft-chapter-title')).toHaveText('Two')
  // Alt + Left on its name: back across the edge, into Part I, the focus on it.
  const two = columns.nth(1).getByTestId('draft-chapter-title')
  await two.focus()
  await page.keyboard.press('Alt+ArrowLeft')
  await expect.poll(partOf).toEqual(['Part I', '', 'Part II', ''])
  await expect(two).toBeFocused()

  // Delete on a card: gone, said where it was with Undo, the focus on the card after it.
  const cards = columns.first().getByTestId('draft-scene')
  await cards.first().focus()
  await page.keyboard.press('Delete')
  await expect(cards).toHaveCount(1)
  await expect(cards.first()).toBeFocused()
  const removed = outline.getByTestId('draft-removed')
  await expect(removed).toContainText('Removed “One a”')
  await expect(outline.locator('[role=status]')).toHaveText('Removed “One a”')
  // Undo, by keyboard: the card is back, the focus on it.
  await page.keyboard.press('Shift+Tab')
  await expect(removed.getByTestId('draft-undo-remove')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(cards).toHaveCount(2)
  await expect(cards.first()).toBeFocused()
  await expect(removed).toHaveCount(0)
  // The next change ends the Undo of a removal.
  await columns.nth(3).getByTestId('draft-dismiss').click()
  await expect(removed).toContainText('Removed “Four”')
  await columns.first().getByTestId('draft-chapter-title').click()
  await page.keyboard.type(' again')
  await page.keyboard.press('Enter')
  await expect(removed).toHaveCount(0)

  // Every chapter removed: the editor stays, to build it by hand or ask again, and nothing is
  // asked by itself, now or when the book is opened again.
  const outlines = asked.filter((a) => a === 'outline').length
  while ((await columns.count()) > 0) await columns.first().getByTestId('draft-dismiss').click()
  await expect(outline.getByTestId('draft-empty')).toBeVisible()
  await expect(outline.getByTestId('draft-add-chapter')).toBeVisible()
  await expect(outline.getByTestId('draft-ask-again')).toBeVisible()
  await page.waitForTimeout(2500)
  expect(asked.filter((a) => a === 'outline')).toHaveLength(outlines)
  await sheet.getByTestId('setting-up-close').click()
  await expect(page).toHaveURL(/#\/$/)
  await page.locator('[data-project]').filter({ hasText: 'The Island Not There' }).first().click()
  await expect(outline.getByTestId('draft-empty')).toBeVisible({ timeout: 20_000 })
  await page.waitForTimeout(2500)
  expect(asked.filter((a) => a === 'outline')).toHaveLength(outlines)
  // Ask Shiro again writes it again.
  await outline.getByTestId('draft-ask-again').click()
  await expect(columns).toHaveCount(4, { timeout: 20_000 })
  expect(asked.filter((a) => a === 'outline')).toHaveLength(outlines + 1)
})
