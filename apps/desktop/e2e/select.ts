import { expect, type Locator } from '@playwright/test'

type Choice = string | { label: string } | { index: number }

/** Opens a ShiroSelect and picks an option, the way a writer does. A string matches a value or a label. */
export async function pickOption(select: Locator, choice: Choice) {
  const page = select.page()
  await select.click()
  const list = page.getByRole('listbox').last()
  await expect(list).toBeVisible()
  const options = list.getByRole('option')
  let option: Locator
  if (typeof choice === 'object' && 'index' in choice) option = options.nth(choice.index)
  else if (typeof choice === 'object')
    option = list.getByRole('option', { name: choice.label, exact: true })
  else {
    const byValue = list.locator(`[role="option"][data-option="${choice.replace(/"/g, '\\"')}"]`)
    option = (await byValue.count())
      ? byValue
      : list.getByRole('option', { name: choice, exact: true })
  }
  await option.click()
  await expect(list).toBeHidden()
}

/** The labels a ShiroSelect offers. Opens it to read them, then closes it. */
export async function optionLabels(select: Locator): Promise<string[]> {
  const page = select.page()
  await select.click()
  const list = page.getByRole('listbox').last()
  await expect(list).toBeVisible()
  const labels = (await list.getByRole('option').allTextContents()).map((t) =>
    t.replace(/\s+/g, ' ').trim(),
  )
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
  return labels
}

/** The values a ShiroSelect offers. Opens it to read them, then closes it. */
export async function optionValues(select: Locator): Promise<string[]> {
  const page = select.page()
  await select.click()
  const list = page.getByRole('listbox').last()
  await expect(list).toBeVisible()
  const values = await list
    .getByRole('option')
    .evaluateAll((all) => all.map((o) => o.getAttribute('data-option') ?? ''))
  await page.keyboard.press('Escape')
  await expect(list).toBeHidden()
  return values
}

/** Asserts a ShiroSelect's current value. */
export function expectValue(select: Locator, value: string | RegExp) {
  return expect(select).toHaveAttribute('data-value', value)
}
