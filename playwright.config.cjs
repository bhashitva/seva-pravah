// One ephemeral credential is shared by this run's workers and disposable servers.
process.env.SEVA_BROWSER_PASSWORD ||= require('node:crypto').randomBytes(24).toString('base64url');
const { defineConfig, devices } = require('@playwright/test');

const projects = [
  ['chromium', 'Desktop Chrome'],
  ['firefox', 'Desktop Firefox'],
  ['webkit', 'Desktop Safari'],
  ['mobile-chromium', 'Pixel 7'],
  ['mobile-webkit', 'iPhone 13']
].map(([name, device], index) => {
  const port = 8765 + index * 2;
  return {
    name,
    testIgnore: name.startsWith('mobile-') ? [] : ['**/mobile.spec.cjs'],
    use: { ...devices[device], locale: 'hi-IN', baseURL: `http://127.0.0.1:${port}` },
    webServer: {
      command: `${process.platform === 'win32' ? 'python' : 'python3'} tests/browser_server.py --port ${port}`,
      url: `http://127.0.0.1:${port + 1}/ready`,
      timeout: 120000,
      reuseExistingServer: false,
      stdout: 'pipe',
      stderr: 'pipe'
    }
  };
});

module.exports = defineConfig({
  testDir: './tests/browser',
  testMatch: '**/*.spec.cjs',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: !!process.env.CI,
  timeout: 45000,
  expect: { timeout: 10000 },
  outputDir: 'test-results/browser-artifacts',
  reporter: [['line'], ['html', { outputFolder: 'test-results/browser-report', open: 'never' }]],
  use: {
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects
});
