import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { readyOr, useLive } from '../src/live.js';
import { settle } from '../src/outcome.js';
import { openPlace, PlaceProvider, useOutbox, usePlace } from '../src/place.js';
import { database, offlineClient, plainView, type Origin } from './fake-client.js';

const hung = Symbol('hung');
const within = <T,>(promise: Promise<T>) =>
	Promise.race([promise, new Promise<typeof hung>((resolve) => setTimeout(() => resolve(hung), 50))]);

type Fake = ReturnType<typeof offlineClient>;

function open(origin: Origin, url: string) {
	return openPlace({
		url,
		open: async (hooks) => offlineClient(database(origin, hooks.database)),
		bind: (client) => client,
		signals: () => plainView
	});
}

describe('offline boot', () => {
	it('opens with no network, shows the restored image and takes a durable call', async () => {
		const origin: Origin = new Map();
		const opened = await within(open(origin, 'http://desk.test/hirsel'));
		// An adapter that waits for the first Welcome never opens offline.
		expect(opened).not.toBe(hung);
		const place = opened as Exclude<typeof opened, typeof hung>;
		[...origin.values()][0]!.images.set('notes', ['restored']);
		let seen: { rows: readonly string[]; current: boolean | undefined; queued: string[] } | undefined;
		function Notes() {
			const { api } = usePlace<Fake, Fake>();
			const live = useLive('notes', () => api.subscribe('notes'));
			const box = useOutbox();
			seen = {
				rows: readyOr(live.handle?.rows(), []),
				current: live.handle?.current(),
				queued: box.pending.map((intent) => `${intent.args}:${intent.phase}`)
			};
			return null;
		}
		render(<PlaceProvider place={place}><Notes /></PlaceProvider>);
		expect(seen).toEqual({ rows: ['restored'], current: false, queued: [] });
		act(() => void place.api.add('offline edit'));
		expect(seen!.queued).toEqual(['offline edit:Queued']);
	});
});

describe('useOutbox', () => {
	it('lists pending intents in order, keeps failures until acknowledged and LocallyUnknown apart', async () => {
		const place = await open(new Map(), 'http://desk.test/hirsel');
		let box: ReturnType<typeof useOutbox> | undefined;
		function Outbox() {
			box = useOutbox();
			return null;
		}
		render(<PlaceProvider place={place}><Outbox /></PlaceProvider>);
		const seen = () => ({
			pending: box!.pending.map((intent) => String(intent.args)),
			failed: box!.failed.map((intent) => `${intent.args}:${intent.outcome.tag}`),
			unknown: box!.unknown.map((intent) => String(intent.args))
		});
		let ids: bigint[] = [];
		act(() => void (ids = ['a', 'b', 'c'].map((note) => place.api.add(note))));
		expect(seen().pending).toEqual(['a', 'b', 'c']);
		expect(box!.pending.map((intent) => intent.entry)).toEqual(['notes/add', 'notes/add', 'notes/add']);
		act(() => {
			place.api.settle(ids[0]!, { tag: 'LocalRefusal', value: 'Deadline' });
			place.api.settle(ids[1]!, { tag: 'LocallyUnknown' });
		});
		expect(seen()).toEqual({ pending: ['c'], failed: ['a:LocalRefusal'], unknown: ['b'] });
		await act(() => box!.acknowledge(ids[0]!));
		expect(seen().failed).toEqual([]);
	});
});

it('keeps an intent pending after argument decoding fails and omits calls without a queue', async () => {
	const db = database(new Map(), 'pending-contract');
	const client = offlineClient(db);
	const decode = vi.spyOn(client, 'decodeIntent').mockImplementation(() => {
		throw new TypeError('argument decode failed');
	});
	const place = await openPlace({ open: async () => client, bind: (sdk) => sdk, signals: () => plainView });
	let box: ReturnType<typeof useOutbox> | undefined;
	function Outbox() {
		box = useOutbox();
		return null;
	}
	render(<PlaceProvider place={place}><Outbox /></PlaceProvider>);
	act(() => void client.add('ephemeral', ''));
	expect(box!.pending).toEqual([]);
	expect(decode).not.toHaveBeenCalled();
	let intent = 0n;
	act(() => { intent = client.add('durable'); });
	expect(box!.pending).toEqual([{ intent, queue: 'default', order: intent, entry: undefined, args: undefined, phase: 'Queued' }]);
	act(() => client.settle(intent, { tag: 'LocalRefusal', value: 'Deadline' }));
	expect(box!.pending).toEqual([]);
	expect(box!.failed.map(({ intent, outcome }) => ({ intent, outcome }))).toEqual([
		{ intent, outcome: { tag: 'LocalRefusal', value: 'Deadline' } }
	]);
	await act(() => place.close());
});

describe('two Places on one page', () => {
	it('keeps each Place to its own provider, outbox and storage', async () => {
		const origin: Origin = new Map();
		const [desk, notes] = await Promise.all([open(origin, 'http://app.test/desk/hirsel'), open(origin, 'http://app.test/notes/hirsel')]);
		desk.api.add('desk only');
		function Reader({ name }: { name: string }) {
			return <p data-place={name}>{useOutbox().pending.map((intent) => String(intent.args)).join(',')}</p>;
		}
		const view = render(
			<>
				<PlaceProvider place={desk}><Reader name="desk" /></PlaceProvider>
				<PlaceProvider place={notes}><Reader name="notes" /></PlaceProvider>
			</>
		);
		expect(view.container.querySelector('[data-place=desk]')!.textContent).toBe('desk only');
		expect(view.container.querySelector('[data-place=notes]')!.textContent).toBe('');
		// Storage: the intent is in the desk's database and in no other.
		expect([...origin.values()].filter((db) => db.intents.length > 0)).toHaveLength(1);
		expect(origin.size).toBe(2);
	});
});

describe('settle', () => {
	it('gives InDoubt and LocallyUnknown their own result, neither success nor failure', () => {
		expect(settle({ tag: 'InDoubt' })).toEqual({ ok: false, unknown: 'InDoubt' });
		expect(settle({ tag: 'LocallyUnknown' })).toEqual({ ok: false, unknown: 'LocallyUnknown' });
		expect(settle({ tag: 'Refused', value: { tag: 'NotAllowed' } })).toEqual({ ok: false, failure: 'Refused: NotAllowed' });
	});
});
