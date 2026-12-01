// Screenshots for review, written outside the repo. Runs only when SHOTS_DIR is set.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { join } from 'node:path';

const dir = process.env.SHOTS_DIR;

test.skip(!dir, 'set SHOTS_DIR to write screenshots');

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
	const context = await browser.newContext();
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

for (const scheme of ['light', 'dark'] as const) {
	test(`desktop ${scheme}`, async ({ browser }) => {
		const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: scheme });
		const page = await context.newPage();
		await page.goto('/');
		await page.screenshot({ path: join(dir!, `sign-in-1280-${scheme}.png`) });
		await signIn(page);
		const other = await activity(browser, page);
		await page.screenshot({ path: join(dir!, `desk-1280-${scheme}.png`) });
		await page.getByTestId('incident-link').first().click();
		await expect(page.getByTestId('sheet-title')).toBeVisible();
		await page.waitForTimeout(400); // let the sheet finish sliding in
		await page.screenshot({ path: join(dir!, `incident-1280-${scheme}.png`) });
		await other.close();
		await context.close();
	});
}

test('phone light', async ({ browser }) => {
	const context = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light', isMobile: true, hasTouch: true });
	const page = await context.newPage();
	await page.goto('/');
	await page.screenshot({ path: join(dir!, 'sign-in-390.png') });
	await signIn(page);
	const other = await activity(browser, page);
	await page.screenshot({ path: join(dir!, 'desk-390.png') });
	await page.screenshot({ path: join(dir!, 'desk-390-full.png'), fullPage: true });
	await page.getByTestId('incident-link').first().click();
	await expect(page.getByTestId('sheet-title')).toBeVisible();
	await page.waitForTimeout(400);
	await page.screenshot({ path: join(dir!, 'incident-390.png') });
	await other.close();
	await context.close();
});
