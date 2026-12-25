import { expect, type Page } from '@playwright/test'
import { newInWorld } from './worldNew'

/** Makes a whiteboard from World's New, and returns its board; `here` goes to World by the rail. */
export async function newWhiteboard(page: Page, here = false) {
  if (here) await toLens(page, 'World')
  else await page.goto('/#/p/sample/world')
  await newInWorld(page, 'Whiteboard')
  const board = page.getByRole('region', { name: 'Whiteboard', exact: true })
  await expect(board).toBeVisible()
  return board
}

/**
 * Goes to a lens from the rail, as the writer would, keeping what is open. The sample book is in a
 * series: its World is the series' own, beside the books.
 */
export async function toLens(page: Page, lens: 'Write' | 'Board' | 'World') {
  await page.getByRole('button', { name: lens, exact: true }).first().click()
}
