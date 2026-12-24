import { defineConfig, devices } from '@playwright/test';

const url = process.env.SIGNALDESK_URL;

// Starts the Place in `example/` over the built app: one port, no Node server. SIGNALDESK_PLACE
// names a built Place to start instead, and SIGNALDESK_URL a Place that already runs.
export default defineConfig({
	webServer: url
		? undefined
		: {
				command: process.env.SIGNALDESK_PLACE ?? 'hirsel run .',
				cwd: '..',
				url: 'http://127.0.0.1:7900/hirsel/status',
				timeout: 300_000,
				stdout: 'pipe',
				gracefulShutdown: { signal: 'SIGTERM', timeout: 10_000 }
			},
	testDir: './tests',
	fullyParallel: false,
	workers: 1,
	retries: 0,
	timeout: 60_000,
	expect: { timeout: 10_000 },
	reporter: [['list']],
	use: {
		baseURL: url ?? 'http://127.0.0.1:7900',
		trace: 'retain-on-failure',
		...devices['Desktop Chrome'],
		viewport: { width: 1280, height: 800 }
	}
});
