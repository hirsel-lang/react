// Two browsers against one running Place: no mocks, no Node server, the real Store.
// Every page in the run must log no console error and throw no page error.
import { expect, test, type Browser, type BrowserContext, type Locator, type Page, type WebSocketRoute } from '@playwright/test';

type Role = 'Admin' | 'Viewer';

const run = Date.now().toString(36);
const problems: string[] = [];

async function open(browser: Browser, name: string): Promise<{ context: BrowserContext; page: Page }> {
	const context = await browser.newContext();
	const page = await context.newPage();
	page.on('console', (message) => {
		if (message.type() === 'error') problems.push(`${name} console: ${message.text()}`);
	});
	page.on('pageerror', (error) => problems.push(`${name} page error: ${error.message}`));
	return { context, page };
}

async function signIn(page: Page, role: Role, operator: string, passcode = role === 'Admin' ? 'admin-demo' : 'viewer-demo') {
	await page.goto('/');
	await page.getByTestId(`role-${role}`).check({ force: true });
	await page.getByTestId('operator').fill(operator);
	await page.getByTestId('passcode').fill(passcode);
	await page.getByTestId('sign-in-submit').click();
}

async function showAll(page: Page) {
	await page.getByTestId('view-all').click();
	await expect(page.getByTestId('incident-row').first()).toBeVisible();
}

function row(page: Page, title: string): Locator {
	return page.getByTestId('incident-row').filter({ hasText: title });
}

function rowById(page: Page, id: string): Locator {
	return page.locator(`[data-testid="incident-row"][data-id="${id}"]`);
}

/** Records every status a row shows, starting with the current one, so a rolled-back preview is still seen. */
async function watchStatus(target: Locator) {
	await target.evaluate((element) => {
		const seen: string[] = [];
		(element as HTMLElement & { seen?: string[] }).seen = seen;
		const note = () => {
			const status = element.querySelector('[data-status]')?.getAttribute('data-status');
			if (status && seen.at(-1) !== status) seen.push(status);
		};
		note();
		new MutationObserver(note).observe(element, { subtree: true, childList: true, attributes: true });
	});
}

async function seenStatuses(target: Locator): Promise<string[]> {
	return target.evaluate((element) => (element as HTMLElement & { seen?: string[] }).seen ?? []);
}

async function move(page: Page, target: Locator, status: string) {
	await target.getByTestId('status-trigger').click();
	await page.getByTestId(`move-${status}`).click();
}

async function create(page: Page, title: string): Promise<string> {
	await page.goto('/');
	await page.getByTestId('new-incident').click();
	await page.getByTestId('incident-form').getByLabel('Title').fill(title);
	await page.getByTestId('incident-form').getByLabel('Service').fill('ledger-db');
	await page.getByTestId('incident-form').getByLabel('Summary').fill('Created by the outage test.');
	await page.getByTestId('save-incident').click();
	await expect(page).toHaveURL(/\/incidents\/\d+$/);
	return page.url().split('/').at(-1) ?? '';
}

async function boardIds(page: Page): Promise<(string | null)[]> {
	return page.getByTestId('incident-row').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-id')));
}

test.describe.serial('SignalDesk on one Place', () => {
	let rosa: Page;
	let mina: Page;
	let theo: Page;
	let contexts: BrowserContext[] = [];
	const minaSockets: { page: WebSocketRoute; server: WebSocketRoute }[] = [];
	let minaOffline = false;
	const title = `Disk pressure on ledger ${run}`;
	let id = '';

	/** Drops Mina's socket at both ends. A browser may only close with 1000 or 3000-4999; Playwright hides the refusal of any other code and the Place keeps the session. */
	async function dropMina() {
		const socket = minaSockets.at(-1)!;
		await socket.page.close({ code: 1001, reason: 'test drop' });
		await socket.server.close({ code: 3001, reason: 'test drop' });
	}

	test.beforeAll(async ({ browser }) => {
		const a = await open(browser, 'rosa');
		const b = await open(browser, 'mina');
		const c = await open(browser, 'theo');
		contexts = [a.context, b.context, c.context];
		rosa = a.page;
		mina = b.page;
		theo = c.page;
		// Mina's socket runs through a pass-through route so the test can drop it later.
		await mina.routeWebSocket(/\/hirsel$/, (socket) => {
			if (minaOffline) {
				void socket.close({ code: 1001, reason: 'test outage' });
				return;
			}
			minaSockets.push({ page: socket, server: socket.connectToServer() });
		});
	});

	// Whichever tests ran, no page logged a console error or threw.
	test.afterAll(async () => {
		for (const context of contexts) await context.close();
		expect(problems).toEqual([]);
	});

	test('the Place speaks hirsel.17 and rejects stale hirsel.16 upgrades with Close 4405', async () => {
		await rosa.goto('/');
		const result = await rosa.evaluate(async () => {
			const wsUrl = `${location.origin.replace(/^http/, 'ws')}/hirsel`;
			const stale = await new Promise<{ protocol: string; code: number }>((resolve, reject) => {
				const ws = new WebSocket(wsUrl, ['hirsel.16', 'hirsel']);
				ws.onclose = (event) => resolve({ protocol: ws.protocol, code: event.code });
				ws.onerror = () => {};
				setTimeout(() => reject(new Error('timed out waiting for Close 4405')), 5000);
			});
			const current = await new Promise<string>((resolve, reject) => {
				const ws = new WebSocket(wsUrl, ['hirsel.17', 'hirsel']);
				ws.onopen = () => {
					const protocol = ws.protocol;
					ws.close(1000);
					resolve(protocol);
				};
				ws.onerror = () => reject(new Error('hirsel.17 upgrade failed'));
				setTimeout(() => reject(new Error('timed out waiting for hirsel.17 open')), 5000);
			});
			return { stale, current };
		});
		expect(result).toEqual({ stale: { protocol: 'hirsel', code: 4405 }, current: 'hirsel.17' });
	});

	test('a wrong passcode is refused in the domain’s words', async () => {
		await signIn(rosa, 'Admin', 'Rosa Diaz', 'not-the-passcode');
		await expect(rosa.getByTestId('sign-in-error')).toHaveText('That passcode does not match the role.');
	});

	test('two admins sign in and see each other on the desk', async () => {
		await signIn(rosa, 'Admin', 'Rosa Diaz');
		await signIn(mina, 'Admin', 'Mina Okafor');
		for (const page of [rosa, mina]) {
			await expect(page.getByTestId('connection')).toHaveAttribute('data-state', 'Ready');
			await expect(page.getByTestId('role')).toHaveText('Admin');
			for (const name of ['Rosa Diaz', 'Mina Okafor']) {
				await expect(page.locator(`header [data-testid="peer"][data-name="${name}"]`)).toHaveCount(1);
			}
		}
		await showAll(rosa);
		await showAll(mina);
	});

	test('a refused field lands under that field, and a create reaches the other tab live', async () => {
		await rosa.getByTestId('new-incident').click();
		await rosa.getByTestId('incident-form').getByLabel('Title').fill(title);
		await rosa.getByTestId('incident-form').getByLabel('Service').fill('Ledger DB');
		await rosa.getByTestId('save-incident').click();
		await expect(rosa.getByTestId('error-Service')).toContainText(/lowercase/i);

		await rosa.getByTestId('incident-form').getByLabel('Service').fill('ledger-db');
		await rosa.getByTestId('incident-form').getByLabel('Summary').fill('Data volume at 91% and climbing 2% an hour.');
		await rosa.getByTestId('save-incident').click();
		await expect(rosa).toHaveURL(/\/incidents\/\d+$/);
		id = rosa.url().split('/').at(-1) ?? '';
		await expect(rosa.getByTestId('sheet-title')).toHaveText(title);

		await expect(row(mina, title)).toBeVisible();
		await expect(rowById(mina, id)).toContainText('ledger-db');
	});

	test('the feed lists the create, in order, in both tabs', async () => {
		for (const page of [rosa, mina]) {
			const newest = page.getByTestId('feed-entry').first();
			await expect(newest).toHaveAttribute('data-id', id);
			await expect(newest).toContainText('Rosa Diaz opened');
		}
	});

	test('presence: each tab shows who is viewing which incident', async () => {
		// Rosa's sheet for the new incident is open; Mina sees her on that row.
		const viewers = rowById(mina, id).getByTestId('row-viewers');
		await expect(viewers).toBeVisible();
		await expect(viewers).toHaveAttribute('title', /Rosa Diaz/);

		await rowById(mina, id).getByTestId('incident-link').click();
		await expect(mina.getByTestId('sheet-title')).toHaveText(title);
		await expect(rosa.getByTestId('viewing-now')).toContainText('Mina Okafor is viewing this incident');
		await expect(mina.getByTestId('viewing-now')).toContainText('Rosa Diaz is viewing this incident');
		await expect(mina.locator('header [data-testid="peer"][data-name="Rosa Diaz"]')).toHaveAttribute('data-viewing', id);
	});

	test('an edit made in one tab shows in the other', async () => {
		await rosa.getByTestId('edit-incident').click();
		await rosa.getByTestId('incident-form').getByLabel('Title').fill(`${title} (EU)`);
		await rosa.getByTestId('incident-form').getByLabel('Assignee').fill('Mina Okafor');
		await rosa.getByTestId('save-incident').click();
		await expect(mina.getByTestId('sheet-title')).toHaveText(`${title} (EU)`);
		await mina.keyboard.press('Escape');
		await expect(mina).toHaveURL(/\/$/);
		await expect(rowById(mina, id)).toContainText('Mina Okafor');
		await expect(mina.getByTestId('feed-entry').first()).toContainText('Rosa Diaz edited');
	});

	test('notes held in a compute machine take steps, and the list re-reads after each', async () => {
		const notes = rosa.getByTestId('incident-notes');
		for (const text of ['Paged storage on-call', 'Rotated ledger-3 off the pool']) {
			await notes.getByTestId('note-input').fill(text);
			await notes.getByRole('button', { name: 'Add' }).click();
		}
		await expect(notes.getByTestId('note')).toHaveText(['Paged storage on-call', 'Rotated ledger-3 off the pool']);
		await notes.getByRole('button', { name: 'Remove note 1' }).click();
		await expect(notes.getByTestId('note')).toHaveText(['Rotated ledger-3 off the pool']);
	});

	test('a status move shows at once, and a refused transition rolls back with the reason', async () => {
		await rosa.keyboard.press('Escape');
		await expect(rosa).toHaveURL(/\/$/);
		const mine = rowById(rosa, id);
		await move(rosa, mine, 'Resolved');
		await expect(mine.locator('[data-status]')).toHaveAttribute('data-status', 'Resolved');
		await expect(rowById(mina, id).locator('[data-status]')).toHaveAttribute('data-status', 'Resolved');

		await watchStatus(mine);
		await move(rosa, mine, 'Triage');
		await expect(rosa.getByText(/Resolved work can.t move back to Triage/)).toBeVisible();
		await expect(mine.locator('[data-status]')).toHaveAttribute('data-status', 'Resolved');
		expect(await seenStatuses(mine)).toEqual(['Resolved', 'Triage', 'Resolved']);
		await expect(rowById(mina, id).locator('[data-status]')).toHaveAttribute('data-status', 'Resolved');
	});

	test('a dropped socket reconnects and the feed marks the gap', async () => {
		const before = await mina.getByTestId('feed-gap').count();
		await dropMina();
		await expect(mina.getByTestId('connection')).toHaveAttribute('data-state', 'Ready');
		await expect(mina.getByTestId('feed-gap')).toHaveCount(before + 1);
		// Events after the reconnect land above the gap.
		await rosa.goto(`/incidents/${id}`);
		await rosa.getByTestId('owner-input').fill('Rosa Diaz');
		await rosa.getByRole('button', { name: 'Assign' }).click();
		const entries = mina.getByTestId('feed').locator('li');
		await expect(entries.first()).toContainText('assigned to Rosa Diaz');
		await expect(entries.nth(1)).toHaveAttribute('data-testid', 'feed-gap');
	});

	test('a deep link survives a reload', async () => {
		await rosa.reload();
		await expect(rosa.getByTestId('sheet-title')).toHaveText(`${title} (EU)`);
		await expect(rosa.getByTestId('connection')).toHaveAttribute('data-state', 'Ready');
	});

	test('a client that was offline ends with the Place’s board, one gap and no replayed or repeated events', async () => {
		const desk = (page: Page) => page.locator('header [data-testid="peer"][data-name="Mina Okafor"]');
		const feed = mina.getByTestId('feed').locator('li');
		const doomed = await create(rosa, `Removed while away ${run}`);
		await expect(rowById(mina, doomed)).toBeVisible();
		await expect(mina.getByTestId('feed-entry').first()).toHaveAttribute('data-id', doomed);
		const gaps = await mina.getByTestId('feed-gap').count();

		minaOffline = true;
		await dropMina();
		await expect(mina.getByTestId('connection')).not.toHaveAttribute('data-state', 'Ready');
		await expect(desk(rosa)).toHaveCount(0);

		// Everything here commits while Mina cannot hear it.
		await rosa.getByTestId('remove-incident').click();
		await rosa.getByTestId('confirm-remove').click();
		await expect(rosa).toHaveURL(/\/$/);
		const added = await create(rosa, `Opened while away ${run}`);
		await rosa.goto('/');
		await showAll(rosa);
		const theirs = rowById(rosa, added);
		await move(rosa, theirs, 'Investigating');
		await expect(rosa.getByTestId('feed-entry').first()).toContainText('moved to Investigating');
		// A lost connection withdraws the board's image: no stale row stays up.
		await expect(mina.getByTestId('incident-row')).toHaveCount(0);

		minaOffline = false;
		await expect(mina.getByTestId('connection')).toHaveAttribute('data-state', 'Ready', { timeout: 40_000 });
		await expect(rowById(mina, added).locator('[data-status]')).toHaveAttribute('data-status', 'Investigating');
		await expect(rowById(mina, doomed)).toHaveCount(0);
		expect(await boardIds(mina)).toEqual(await boardIds(rosa));
		await expect(desk(rosa)).toHaveCount(1);

		// A second drop with nothing heard in between leaves the one gap.
		await dropMina();
		await expect(mina.getByTestId('connection')).not.toHaveAttribute('data-state', 'Ready');
		await expect(mina.getByTestId('connection')).toHaveAttribute('data-state', 'Ready', { timeout: 40_000 });
		await expect(mina.getByTestId('feed-gap')).toHaveCount(gaps + 1);

		for (const status of ['Mitigated', 'Investigating', 'Resolved']) {
			await move(rosa, theirs, status);
			await expect(rosa.getByTestId('feed-entry').first()).toContainText(`moved to ${status}`);
		}
		await expect(feed.nth(0)).toContainText(`Rosa Diaz moved to Resolved #${added}`);
		await expect(feed.nth(1)).toContainText(`Rosa Diaz moved to Investigating #${added}`);
		await expect(feed.nth(2)).toContainText(`Rosa Diaz moved to Mitigated #${added}`);
		await expect(feed.nth(3)).toHaveAttribute('data-testid', 'feed-gap');
		await expect(feed.nth(4)).toContainText(`Rosa Diaz opened #${doomed}`);
		await expect(mina.locator(`[data-testid="feed-entry"][data-id="${added}"]`)).toHaveCount(3);
		await expect(rowById(mina, added).locator('[data-status]')).toHaveAttribute('data-status', 'Resolved');
	});

	test('a viewer sees only public incidents, and the Place refuses every write', async () => {
		await signIn(theo, 'Viewer', 'Theo Brandt');
		await expect(theo.getByTestId('role')).toHaveText('Viewer');
		await showAll(theo);
		await expect(theo.getByTestId('new-incident')).toHaveCount(0);
		await expect(theo.getByTestId('row-select')).toHaveCount(0);

		// The board the Place sends a viewer is exactly the admin board minus restricted rows.
		await rosa.goto('/');
		await showAll(rosa);
		const adminIds = await rosa.getByTestId('incident-row').evaluateAll((rows) =>
			rows.filter((r) => !r.querySelector('[data-testid="restricted-badge"]')).map((r) => r.getAttribute('data-id'))
		);
		const restrictedIds = await rosa.getByTestId('incident-row').evaluateAll((rows) =>
			rows.filter((r) => r.querySelector('[data-testid="restricted-badge"]')).map((r) => r.getAttribute('data-id') ?? '')
		);
		expect(restrictedIds.length).toBeGreaterThan(0);
		await expect(theo.getByTestId('incident-row')).toHaveCount(adminIds.length);
		const viewerIds = await theo.getByTestId('incident-row').evaluateAll((rows) => rows.map((r) => r.getAttribute('data-id')));
		expect(viewerIds).toEqual(adminIds);
		await expect(theo.getByTestId('restricted-badge')).toHaveCount(0);
		for (const hidden of restrictedIds) {
			await expect(theo.locator(`[data-testid="feed-entry"][data-id="${hidden}"]`)).toHaveCount(0);
		}

		// A viewer's move previews, the Place refuses it, and the row returns.
		const target = rowById(theo, id);
		await watchStatus(target);
		await move(theo, target, 'Mitigated');
		await expect(theo.getByText(/Viewers can.t change incidents/)).toBeVisible();
		await expect(target.locator('[data-status]')).toHaveAttribute('data-status', 'Resolved');
		expect(await seenStatuses(target)).toEqual(['Resolved', 'Mitigated', 'Resolved']);
		await expect(rowById(rosa, id).locator('[data-status]')).toHaveAttribute('data-status', 'Resolved');

		// A restricted deep link shows nothing of the incident.
		await theo.goto(`/incidents/${restrictedIds[0]}`);
		await expect(theo.getByRole('heading', { name: `Incident #${restrictedIds[0]} isn’t on your desk` })).toBeVisible();
	});

	test('a change to a restricted incident never reaches the viewer’s feed', async () => {
		await theo.goto('/');
		const hidden = await rosa
			.locator('[data-testid="incident-row"]:has([data-testid="restricted-badge"])')
			.first()
			.getAttribute('data-id');
		await rosa.goto(`/incidents/${hidden}`);
		await rosa.getByTestId('owner-input').fill(`On call ${run}`);
		await rosa.getByRole('button', { name: 'Assign' }).click();
		await expect(rosa.getByTestId('feed-entry').first()).toContainText(`assigned to On call ${run}`);
		// Then a public change; once the viewer has it, the restricted one would have come first.
		await rosa.goto(`/incidents/${id}`);
		await rosa.getByTestId('owner-input').fill('Theo Brandt');
		await rosa.getByRole('button', { name: 'Assign' }).click();
		await expect(theo.getByTestId('feed-entry').first()).toContainText('assigned to Theo Brandt');
		await expect(theo.getByTestId('feed')).not.toContainText(`On call ${run}`);
	});

	test('a removal leaves every tab', async () => {
		await rosa.getByTestId('remove-incident').click();
		await rosa.getByTestId('confirm-remove').click();
		await expect(rosa).toHaveURL(/\/$/);
		for (const page of [rosa, mina, theo]) {
			await expect(rowById(page, id)).toHaveCount(0);
			await expect(page.getByTestId('feed-entry').first()).toContainText('Rosa Diaz removed');
		}
	});

	test('bulk: select two, move both, in one transaction', async () => {
		await rosa.getByTestId('view-all').click();
		const rows = rosa.getByTestId('incident-row');
		const picked = [await rows.nth(0).getAttribute('data-id'), await rows.nth(1).getAttribute('data-id')];
		for (const pickedId of picked) await rowById(rosa, pickedId ?? '').getByTestId('row-select').click();
		await expect(rosa.getByTestId('bulk-bar')).toContainText('2 selected');
		await rosa.getByTestId('bulk-move').click();
		await rosa.getByTestId('bulk-move-Resolved').click();
		for (const pickedId of picked) {
			await expect(rowById(mina, pickedId ?? '').locator('[data-status]')).toHaveAttribute('data-status', 'Resolved');
		}
		await expect(rosa.getByTestId('bulk-bar')).toHaveCount(0);
	});

	test('the theme toggles and survives a reload', async () => {
		const html = rosa.locator('html');
		const dark = (await html.getAttribute('class'))?.includes('dark') ?? false;
		await rosa.getByTestId('theme-toggle').click();
		await expect(html).toHaveClass(dark ? /^(?!.*\bdark\b)/ : /\bdark\b/);
		await rosa.reload();
		await expect(html).toHaveClass(dark ? /^(?!.*\bdark\b)/ : /\bdark\b/);
		await rosa.getByTestId('theme-toggle').click();
		await expect(html).toHaveClass(dark ? /\bdark\b/ : /^(?!.*\bdark\b)/);
	});

	test('signing out and closing a tab both leave the desk', async () => {
		const peer = (name: string) => rosa.locator(`header [data-testid="peer"][data-name="${name}"]`);
		await expect(peer('Mina Okafor')).toHaveCount(1);
		await expect(peer('Theo Brandt')).toHaveCount(1);
		await mina.getByTestId('account').click();
		await mina.getByTestId('sign-out').click();
		await expect(mina.getByTestId('sign-in-submit')).toBeVisible();
		await expect(peer('Mina Okafor')).toHaveCount(0);
		await theo.close();
		await expect(peer('Theo Brandt')).toHaveCount(0);
		await expect(peer('Rosa Diaz')).toHaveCount(1);
	});
});
