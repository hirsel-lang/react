// Screenshots for review, written to SHOTS_DIR outside the repo, against the Place at
// SIGNALDESK_URL (default http://127.0.0.1:7900): `SHOTS_DIR=/tmp/shots npm run shots`.
import { chromium, expect, type Browser, type BrowserContextOptions, type Page } from '@playwright/test';
import { join } from 'node:path';

const dir = process.env.SHOTS_DIR;
if (!dir) throw new Error('set SHOTS_DIR to the directory for the screenshots');
const baseURL = process.env.SIGNALDESK_URL ?? 'http://127.0.0.1:7900';

async function signIn(page: Page, operator = 'Rosa Diaz') {
	await page.goto('/');
	await page.getByTestId('role-Admin').check({ force: true });
	await page.getByTestId('operator').fill(operator);
	await page.getByTestId('passcode').fill('admin-demo');
	await page.getByTestId('sign-in-submit').click();
	await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'Ready');
	await expect(page.getByTestId('incident-row').first()).toBeVisible();
}

/** Events are live only, so a second admin makes a few real changes for the feed to show. */
async function activity(browser: Browser, page: Page) {
	const context = await browser.newContext({ baseURL });
	const mina = await context.newPage();
	await signIn(mina, 'Mina Okafor');
	const ids = await mina.getByTestId('incident-row').evaluateAll((rows) => rows.slice(0, 3).map((r) => r.getAttribute('data-id')));
	const names = ['Mina Okafor', 'Theo Brandt', 'Rosa Diaz', 'Ade Mensah'];
	for (const id of ids) {
		await mina.goto(`/incidents/${id}`);
		const input = mina.getByTestId('owner-input');
		const current = await input.inputValue();
		const owner = names.find((name) => name !== current) ?? names[0];
		await input.fill(owner);
		await mina.getByRole('button', { name: 'Assign' }).click();
		await expect(mina.getByTestId('feed-entry').first()).toContainText(`assigned to ${owner}`);
	}
	await mina.goto('/');
	await expect(page.getByTestId('feed-entry')).toHaveCount(ids.length);
	await expect(page.locator('[data-testid="peer"][data-name="Mina Okafor"]:visible')).toHaveCount(1);
	return context;
}

async function shoot(browser: Browser, options: BrowserContextOptions, suffix: string, full: boolean) {
	const context = await browser.newContext({ baseURL, ...options });
	const page = await context.newPage();
	await page.goto('/');
	await page.screenshot({ path: join(dir!, `sign-in-${suffix}.png`) });
	await signIn(page);
	const other = await activity(browser, page);
	await page.screenshot({ path: join(dir!, `desk-${suffix}.png`) });
	if (full) await page.screenshot({ path: join(dir!, `desk-${suffix}-full.png`), fullPage: true });
	await page.getByTestId('incident-link').first().click();
	await expect(page.getByTestId('sheet-title')).toBeVisible();
	await page.waitForTimeout(400); // let the sheet finish sliding in
	await page.screenshot({ path: join(dir!, `incident-${suffix}.png`) });
	await other.close();
	await context.close();
}

const browser = await chromium.launch();
try {
	for (const scheme of ['light', 'dark'] as const) {
		await shoot(browser, { viewport: { width: 1280, height: 800 }, colorScheme: scheme }, `1280-${scheme}`, false);
	}
	await shoot(browser, { viewport: { width: 390, height: 844 }, colorScheme: 'light', isMobile: true, hasTouch: true }, '390', true);
} finally {
	await browser.close();
}
