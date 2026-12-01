import { defineConfig, devices } from '@playwright/test';

// Runs against a Place already serving the built app (see README): `hirsel run` in
// `example/`, one port, no Node server. SIGNALDESK_URL points elsewhere.
export default defineConfig({
	testDir: './tests',
	fullyParallel: false,
	workers: 1,
	retries: 0,
	timeout: 60_000,
	expect: { timeout: 10_000 },
	reporter: [['list']],
	use: {
		baseURL: process.env.SIGNALDESK_URL ?? 'http://127.0.0.1:7900',
		trace: 'retain-on-failure',
		...devices['Desktop Chrome'],
		viewport: { width: 1280, height: 800 }
	}
});
