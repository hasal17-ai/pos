import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e', fullyParallel: true, reporter: 'list', timeout: 30_000, retries: 0,
  use: { baseURL: 'http://localhost:4174', viewport: { width: 1280, height: 800 } },
  // Tests run against the real production build, service worker included.
  webServer: { command: 'npx vite preview --port 4174 --strictPort', url: 'http://localhost:4174', reuseExistingServer: false },
})
