import { defineConfig, devices } from '@playwright/test';

const origin = 'http://127.0.0.1:8371';
export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: {
    ...devices['Desktop Chrome'],
    baseURL: origin,
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'python3 tests/serve.py 8371',
    url: origin + '/Numero-secreto1/',
    reuseExistingServer: false,
  },
});
