import type { Page } from '@playwright/test'
// Rule 0 (docs/templates/README.md, “Rules”): with the AI off and no network.
import { expect, test } from './no-ai'

// Sharing a template by link (docs/templates/README.md, “Sharing by link”), with Shiro Cloud
// answered in the test: a template of the writer's shared from its ⋯ menu in My library, then
// stopped; and a link opened, its preview read and the template taken into My library.

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
}
const TOKEN = 'YpDivG4gHO0t0yBB2ydJ5Ah-'
const ACCOUNT = {
  id: 'u1',
  email: 'ines@example.com',
  name: 'Ines Marlowe',
  newsletter: 'off',
  locale: 'en',
  plan: 'free',
  storage: { used: 0, limit: 1e9 },
  createdAt: '2026-10-28T00:00:00Z',
}

test.beforeEach(async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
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
      sessionStorage.setItem('shiro.secret.shiro.session', 'tok')
      sessionStorage.setItem('seeded', '1')
    }
  })
  await page.route(/127\.0\.0\.1:(8737|11434|1234)\//, (r) => r.abort())
})

const harbour = {
  manifest: {
    id: 'my.templates.harbour',
    name: 'Harbour',
    version: '1.0.2',
    description: 'A book of a harbour town.',
    author: 'Mara',
    repository: 'https://meetshiro.com',
    permissions: [],
    templates: ['harbour'],
    contributes: {},
  },
  files: {
    'harbour/template.md':
      '---\ntemplate: book\nname: "Harbour"\ndescription: "A book of a harbour town."\nfiction: true\nsubtemplates:\n  scenes: [storm]\n---\n',
    'harbour/scenes/storm.md': '---\ntemplate: scene\nname: Storm\n---\n\n> What does it take?\n',
  },
}

/** Shiro Cloud: the account, an empty library, the writer's links and one shared template. */
async function cloud(page: Page) {
  const seen: { method: string; path: string }[] = []
  let links: unknown[] = []
  await page.route('https://api.meetshiro.com/**', async (route) => {
    const r = route.request()
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS })
    const path = new URL(r.url()).pathname
    seen.push({ method: r.method(), path })
    const json = (v: unknown, status = 200) => route.fulfill({ status, headers: CORS, json: v })
    if (path === '/v1/me') return json(ACCOUNT)
    if (path === '/v1/plugins' && r.method() === 'GET') return json([])
    if (path === '/v1/plugins' && r.method() === 'PUT') {
      const b = r.postDataJSON() as { manifest: { id: string } }
      return json({ id: `c-${b.manifest.id}`, ...b, installed: null, enabled: true, offIn: [] })
    }
    if (path === '/v1/template-shares' && r.method() === 'GET') return json(links)
    if (path === '/v1/template-shares' && r.method() === 'POST') {
      const b = r.postDataJSON() as { manifest: { id: string; version: string } }
      const link = {
        token: TOKEN,
        url: `https://api.meetshiro.com/t/${TOKEN}`,
        pluginId: b.manifest.id,
        listing: { id: 'L1', version: 1, hash: 'h1', semver: b.manifest.version },
      }
      links = [link]
      return json(link, 201)
    }
    if (path === `/v1/template-shares/${TOKEN}` && r.method() === 'DELETE') {
      links = []
      return route.fulfill({ status: 204, headers: CORS })
    }
    if (path === `/v1/public/template-shares/${TOKEN}`)
      return json({
        listing: {
          id: 'L9',
          version: 3,
          hash: 'h3',
          title: 'Harbour',
          titleFr: null,
          description: 'A book of a harbour town.',
          descriptionFr: null,
          categories: ['templates', 'template-books', 'template-scenes'],
          subtemplates: { scenes: [{ id: 'storm', name: 'Storm' }] },
          brings: {
            cast: [{ id: 'keeper', name: 'Keeper' }],
            notes: [],
            kinds: [],
            styles: [],
            editions: [],
            presets: [],
          },
          author: { name: 'Mara' },
          unlisted: true,
        },
        ...harbour,
      })
    return json([])
  })
  return seen
}

test('a template of the writer’s is shared by link from its menu, and stopped', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const seen = await cloud(page)
  await page.goto('/#/p/sample/board')
  await page.getByTitle('Switch project').click()
  await page.getByTestId('save-project-template-open').click()
  const save = page.getByTestId('save-project-template')
  await save.getByRole('textbox', { name: 'Name' }).fill('Tide book')
  await save.getByRole('button', { name: 'Save template' }).click()
  await expect(page.getByText('“Tide book” saved to My library.')).toBeVisible()

  await page.goto('/#/settings/plugins')
  const mine = page.getByTestId('my-templates')
  const more = () => mine.getByRole('button', { name: 'More for Tide book' }).click()
  await more()
  await page.getByRole('menuitem', { name: 'Share link' }).click()
  await expect(page.getByText(/Shared\. The link is copied|The link: https/)).toBeVisible()
  expect(seen.some((x) => x.method === 'POST' && x.path === '/v1/template-shares')).toBe(true)

  // Shared: Copy link, Update shared template and Stop sharing, which asks first.
  await more()
  await expect(page.getByRole('menuitem', { name: 'Copy link' })).toBeVisible()
  await expect(page.getByRole('menuitem', { name: 'Update shared template' })).toBeVisible()
  await page.getByRole('menuitem', { name: 'Stop sharing' }).click()
  const confirm = page.getByRole('alertdialog').or(page.getByRole('dialog'))
  await expect(confirm).toContainText('Books already made from it')
  await confirm.getByRole('button', { name: 'Stop sharing' }).click()
  await expect(page.getByText('“Tide book” is no longer shared.')).toBeVisible()
  await more()
  await expect(page.getByRole('menuitem', { name: 'Share link' })).toBeVisible()
})

test('a share link shows what the template brings, and takes it into My library', async ({
  page,
}) => {
  test.setTimeout(90_000)
  await cloud(page)
  await page.goto(`/#/?template-link=${TOKEN}`)
  const d = page.getByTestId('template-share-dialog')
  await expect(d.getByTestId('template-share-title')).toHaveText('Harbour')
  await expect(d).toContainText('Shared by Mara')
  await expect(d.getByTestId('template-share-brings')).toContainText('Storm')
  await expect(d.getByTestId('template-share-brings')).toContainText('Keeper')
  await d.getByTestId('template-share-take').click()
  await expect(page.getByText('“Harbour” is in My library.')).toBeVisible()
  await expect(d).toBeHidden()
  await page.goto('/#/settings/plugins')
  await expect(page.getByTestId('my-templates')).toContainText('Harbour')
})
