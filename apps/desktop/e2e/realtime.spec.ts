import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { openScene, PROJECT, TestSync, type Writer } from './sync'

// Writing together (docs/coediting/README.md): your own other devices, others' words arriving in
// their colour, pictures on faces, the hover card and following, and the heads-up when two people
// write in one paragraph.

const photo = readFileSync(new URL('./fixtures/mara.png', import.meta.url))
const QUENTIN: Writer = { id: 'u1', name: 'Quentin', email: 'q@example.com', role: 'owner' }
const MARA: Writer = {
  id: 'u2',
  name: 'Mara Vey',
  email: 'mara@example.com',
  role: 'coauthor',
  photo: { data: photo, hash: createHash('sha256').update(photo).digest('hex'), type: 'image/png' },
}
const SHOTS = process.env.SHOTS
const shot = async (page: Page, name: string) => {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: `${SHOTS}/${name}.png` })
}

test.describe.configure({ mode: 'serial' })

test('your other device shows as yours, with its caret named', async ({ browser }) => {
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n\nThe lamp was lit.\n')
  const a = await sync.open(browser, QUENTIN)
  const b = await sync.open(browser, QUENTIN)
  const textA = await openScene(a.page, scene.id)
  const textB = await openScene(b.page, scene.id)
  await textB.getByText('The lamp was lit.').click()
  await b.page.keyboard.press('End')
  await b.page.keyboard.type(' Twice.')
  const face = a.page.locator('[data-testid="presence-face"][data-self="true"]')
  await expect(face).toHaveCount(1, { timeout: 10000 })
  await expect(face).toHaveAttribute('aria-label', /^Your /)
  await expect(textA.locator('.peer-caret[data-peer^="Your "]')).toHaveCount(1, { timeout: 10000 })
  // The words it typed arrive tinted in the writer's colour, then let go.
  await expect(textA.locator('.peer-arrived')).not.toHaveCount(0, { timeout: 10000 })
  await shot(a.page, '1-own-device')
  // It is the writer: no heads-up about their own device in their paragraph.
  await expect(a.page.getByTestId('paragraph-clash')).toHaveCount(0)
  await expect(textA.locator('.peer-arrived')).toHaveCount(0, { timeout: 10000 })
  await a.context.close()
  await b.context.close()
})

test('a co-author’s picture, hover card, following, and the paragraph heads-up', async ({
  browser,
}) => {
  // Two writers through the whole of it: about 30 seconds.
  test.setTimeout(60_000)
  const sync = new TestSync()
  const scene = await sync.seed(
    'The keeper climbed the stairs.\n\nThe lamp was lit, and the sea below was the colour of slate.\n',
  )
  await sync.put(
    'World/Characters/The Keeper.md',
    '---\nid: E2EKEEPER1\ntype: character\n---\n\nKeeps the lamp.\n',
  )
  const a = await sync.open(browser, QUENTIN)
  const b = await sync.open(browser, MARA)
  const textA = await openScene(a.page, scene.id)
  const textB = await openScene(b.page, scene.id)

  // Both in the second paragraph; Mara types: Quentin is told.
  await textA.getByText('The lamp was lit').click()
  await textB.getByText('The lamp was lit').click()
  await b.page.keyboard.press('End')
  await b.page.keyboard.type(' Gulls turned over the rocks.', { delay: 40 })
  await expect(a.page.getByTestId('paragraph-clash')).toContainText('Mara Vey', { timeout: 10000 })
  await expect(textA.locator('.peer-arrived')).not.toHaveCount(0)
  // Her picture on her face and on her caret.
  const face = a.page.getByTestId('presence-face').first()
  await expect(face.locator('img')).toHaveCount(1, { timeout: 10000 })
  await expect(textA.locator('.peer-caret.has-photo')).toHaveCount(1, { timeout: 10000 })
  await shot(a.page, '2-arrival-and-heads-up')

  // Her words, pointed at once the tint has gone: her face, her name and Undo, as for an agent.
  await expect(textA.locator('.peer-arrived')).toHaveCount(0, { timeout: 10000 })
  await textA.locator('.peer-run').first().hover()
  const change = a.page.getByTestId('shiro-change-card')
  await expect(change).toContainText('Mara Vey added this')
  await expect(change.getByTestId('shiro-change-person').locator('img')).toHaveCount(1)
  await a.page.waitForTimeout(400)
  await shot(a.page, '2b-change-card')
  await change.getByTestId('shiro-change-undo').click()
  await expect(textA).not.toContainText('Gulls')
  await expect(textB).not.toContainText('Gulls', { timeout: 10000 })

  // The hover card: where she is, Go there and Follow.
  await face.hover()
  const card = a.page.getByTestId('presence-card')
  await expect(card).toContainText('Mara Vey')
  await expect(card).toContainText('Co-author')
  await a.page.waitForTimeout(400)
  await shot(a.page, '3-hover-card')
  await card.getByTestId('presence-follow').click()
  await expect(a.page.getByTestId('follow-pill')).toContainText('Following Mara Vey')
  await a.page.mouse.move(700, 600)
  await shot(a.page, '4-following')
  // Mara is not shown the caret of someone only watching her; the card says he follows her.
  await expect(textB.locator('.peer-caret')).toHaveCount(0, { timeout: 10000 })
  await b.page.getByTestId('presence-face').first().hover()
  await expect(b.page.getByTestId('presence-card')).toContainText('Following you')
  await b.page.mouse.move(700, 600)
  // She opens a character in World: Quentin goes along, and back to the scene with her.
  await b.page.goto(`/#/p/${PROJECT.id}/world?entry=E2EKEEPER1`)
  await expect(b.page.getByRole('article', { name: 'The Keeper' })).toBeVisible({ timeout: 20000 })
  await expect(a.page).toHaveURL(/\/world\?entry=E2EKEEPER1/, { timeout: 10000 })
  await expect(a.page.getByRole('article', { name: 'The Keeper' })).toBeVisible()
  await expect(a.page.getByTestId('follow-pill')).toBeVisible()
  await b.page.goto(`/#/p/${PROJECT.id}/write?scene=${encodeURIComponent(scene.id)}`)
  await expect(a.page).toHaveURL(/\/write\?scene=/, { timeout: 10000 })
  await expect(a.page.getByTestId('follow-pill')).toBeVisible()
  // Typing stops it.
  await textA.click()
  await a.page.keyboard.type('x')
  await expect(a.page.getByTestId('follow-pill')).toHaveCount(0)

  // On the Board, her face sits on the card she is in.
  await a.page.goto(`/#/p/${PROJECT.id}/board`)
  await expect(a.page.locator('.card .card-peers')).toHaveCount(1, { timeout: 20000 })
  await shot(a.page, '5-board-card')
  await a.context.close()
  await b.context.close()
})

test('Go there from the whole book’s title page goes to the scene', async ({ browser }) => {
  const sync = new TestSync()
  const scene = await sync.seed('The keeper climbed the stairs.\n\nThe lamp was lit.\n')
  const a = await sync.open(browser, QUENTIN)
  const b = await sync.open(browser, QUENTIN)
  await openScene(b.page, scene.id)
  // The whole book, on its title page from the outline: the address still names the scene, so a
  // new address alone did nothing.
  await a.page.goto(`/#/settings/editor?from=${PROJECT.id}`)
  await a.page.getByTestId('write-view-setting').getByRole('radio', { name: 'Whole book' }).click()
  await openScene(a.page, scene.id)
  await expect(a.page).toHaveURL(/scope=book/)
  const titlePage = a.page.getByTestId('outline-title-page')
  await titlePage.click()
  await expect(titlePage).toHaveAttribute('aria-current', 'page')
  const face = a.page.locator('[data-testid="presence-face"][data-self="true"]')
  await expect(face).toHaveCount(1, { timeout: 10000 })
  await face.hover()
  await a.page.getByTestId('presence-go').click()
  await expect(titlePage).not.toHaveAttribute('aria-current', 'page')
  await expect(a.page.getByText('The keeper climbed the stairs.')).toBeInViewport()
  await a.context.close()
  await b.context.close()
})
