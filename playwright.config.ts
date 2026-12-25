import { defineConfig, devices } from '@playwright/test';

// Only the My races CI job opts in after building the same static snapshot.
// Each invocation still starts and stops its own preview server.
const usePrebuilt = process.env.STK_PLAYWRIGHT_PREBUILT === '1';
const verifyPrebuilt = `node --input-type=module -e "import { verifyBuild } from './scripts/build-verified.mjs'; verifyBuild('dist');"`;

export default defineConfig({
  testDir: './tests/browser',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['dot'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4321',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
    trace: 'on-first-retry'
  },
  webServer: {
    env: { PUBLIC_STK_TURNSTILE_SITE_KEY: '1x00000000000000000000AA' },
    command: `${usePrebuilt ? verifyPrebuilt : 'npm run build'} && npm run preview -- --host 127.0.0.1`,
    url: 'http://127.0.0.1:4321',
    reuseExistingServer: !process.env.CI && !usePrebuilt,
    timeout: 120_000
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
});
