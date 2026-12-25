import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: 'http://localhost:4173', viewport: { width: 1440, height: 900 } },
  projects: [
    {
      name: 'chromium',
      // The browser's own user agent, not the preset's Windows one: the app picks Cmd or Ctrl from
      // it and the specs press the key of the computer they run on.
      use: {
        ...devices['Desktop Chrome'],
        userAgent: undefined,
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
  webServer: {
    command: 'pnpm vite build && pnpm vite preview --port 4173 --strictPort',
    port: 4173,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // The build is a production one, which hides the Carnet (.env.production): the specs test it.
    env: { VITE_SHIRO_CARNET: 'on' },
  },
})
