import { act, render } from '@testing-library/react';
import { StrictMode, useEffect, useMemo, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAction } from '../src/action.js';
import { useEventFeed } from '../src/events.js';
import { shallowEqual, useLive } from '../src/live.js';
import { Place, PlaceProvider } from '../src/place.js';
import { usePresence } from '../src/presence.js';
import type { LiveRoomLike, Outcome, Result, RoomHandlersLike, RoomPeer, SignalsLike } from '../src/types.js';
import { database, offlineClient } from './fake-client.js';

const GRACE = 80;

// A stand-in for an SDK subscription over rows keyed by id, recording its lifecycle.
function fakeBoard() {
	const log = { opened: 0, closed: 0 };
	let rows: { id: string; n: number }[] = [
		{ id: 'a', n: 1 },
		{ id: 'b', n: 1 }
	];
	const sub = {
		id: 3,
		unsubscribe: () => void (log.closed += 1),
		current: () => true,
		rows: () => ({ tag: 'Ready' as const, value: rows }),
		bump: (id: string) => {
			rows = rows.map((row) => (row.id === id ? { ...row, n: row.n + 1 } : row));
			changes.get(3)?.();
		}
	};
	const open = () => {
		log.opened += 1;
		return sub;
	};
	return { log, open, sub };
}

// The Place's view: each tracked handle's change goes to the hook that tracks it.
const changes = new Map<number, () => void>();
const view: SignalsLike = {
	track: (sub, receive) => {
		changes.set(sub.id, () => receive(sub, undefined));
		return sub;
	},
	close: () => {}
};

let client: ReturnType<typeof offlineClient>;
let place: Place<typeof client, typeof client>;

function wrap(node: ReactNode, strict = true) {
	const tree = <PlaceProvider place={place}>{node}</PlaceProvider>;
	return strict ? <StrictMode>{tree}</StrictMode> : tree;
}

beforeEach(() => {
	vi.useFakeTimers();
	client = offlineClient(database(new Map(), 'hooks'));
	place = new Place(GRACE);
	place.attach(client, client, view);
});

afterEach(() => {
	vi.useRealTimers();
});

describe('useLive', () => {
	it('subscribes once under StrictMode and closes only after the grace window', () => {
		const { log, open } = fakeBoard();
		function Board() {
			const live = useLive('board', open);
			return <p>{live.version}</p>;
		}
		const view = render(wrap(<Board />));
		expect(log).toEqual({ opened: 1, closed: 0 });
		view.unmount();
		act(() => vi.advanceTimersByTime(GRACE - 1));
		expect(log.closed).toBe(0);
		act(() => vi.advanceTimersByTime(1));
		expect(log).toEqual({ opened: 1, closed: 1 });
		expect(place.cache.size).toBe(0);
	});

	it('shares one subscription between readers and keeps it while any reader is mounted', () => {
		const { log, open } = fakeBoard();
		function Reader() {
			useLive('board', open);
			return null;
		}
		const view = render(wrap(<><Reader /><Reader /></>, false));
		expect(log.opened).toBe(1);
		view.rerender(wrap(<Reader />, false));
		act(() => vi.advanceTimersByTime(GRACE * 2));
		expect(log.closed).toBe(0);
		view.rerender(wrap(null, false));
		// A reader that comes back inside the window reuses the subscription.
		act(() => vi.advanceTimersByTime(GRACE / 2));
		view.rerender(wrap(<Reader />, false));
		act(() => vi.advanceTimersByTime(GRACE * 2));
		expect(log).toEqual({ opened: 1, closed: 0 });
		view.unmount();
		act(() => vi.advanceTimersByTime(GRACE));
		expect(log).toEqual({ opened: 1, closed: 1 });
	});

	it('re-renders a selector only when its value changes, and keeps its reference', () => {
		const { open, sub } = fakeBoard();
		const seen: unknown[] = [];
		function Row() {
			const rows = useLive(
				'board',
				open,
				(s) => (s.rows().value as { id: string; n: number }[]).filter((row) => row.id === 'a'),
				shallowEqual
			);
			seen.push(rows);
			return null;
		}
		render(wrap(<Row />, false));
		const settled = seen.length;
		const first = seen.at(-1);
		act(() => sub.bump('b'));
		expect(seen.length).toBe(settled);
		expect(seen.at(-1)).toBe(first);
		act(() => sub.bump('a'));
		expect(seen.length).toBe(settled + 1);
		expect(seen.at(-1)).not.toBe(first);
		expect((seen.at(-1) as { n: number }[])[0]?.n).toBe(2);
	});
});

describe('useEventFeed', () => {
	it('keeps one feed under StrictMode and marks one gap per reconnect', () => {
		let opened = 0;
		const open = () => {
			opened += 1;
			return { id: 5, unsubscribe: () => {}, current: () => true };
		};
		let kinds: string[] = [];
		function Feed() {
			const feed = useEventFeed('activity', open, 10);
			kinds = feed.entries.map((entry) => entry.kind);
			return null;
		}
		render(wrap(<Feed />));
		expect(opened).toBe(1);
		act(() => {
			client.emit({ tag: 'Batch', events: [{ handle: 5, occurrence: { version: 1n, order: 0, payload: 'one' } }], fates: [] });
			client.emit({ tag: 'Gap', after: 1n, events: [5], fates: [] });
			client.emit({ tag: 'Batch', events: [{ handle: 5, occurrence: { version: 4n, order: 0, payload: 'four' } }], fates: [] });
		});
		expect(kinds).toEqual(['event', 'gap', 'event']);
	});
});

describe('usePresence', () => {
	it('announces state a child set before the room opened, and again when the room reopens', () => {
		const sets: (string | undefined)[] = [];
		let opened = 0;
		let left = 0;
		const open = (_handlers: RoomHandlersLike<string, never>): LiveRoomLike<string, never> => {
			opened += 1;
			return {
				id: 6,
				self: undefined,
				peers: () => new Map(),
				set: (state) => void sets.push(state),
				send: () => {},
				leave: () => void (left += 1),
				unsubscribe: () => {},
				current: () => true
			};
		};
		function Looking({ set }: { set: (state: string) => void }) {
			useEffect(() => set('viewing:7'), [set]);
			return null;
		}
		function Desk() {
			const room = usePresence('desk', open);
			return <Looking set={room.set} />;
		}
		const view = render(wrap(<Desk />, false));
		expect(sets).toEqual(['viewing:7']);
		view.rerender(wrap(null, false));
		act(() => vi.advanceTimersByTime(GRACE));
		expect(left).toBe(1);
		view.rerender(wrap(<Desk />, false));
		expect(opened).toBe(2);
		expect(sets[1]).toBe('viewing:7');
	});

	it('gives each roster change a new peers map, though the SDK mutates one in place', () => {
		// The SDK hands `onPeers` the same Map every time; memoized readers key on its identity.
		const roster = new Map<number, RoomPeer<string>>();
		let handlers: RoomHandlersLike<string, never> = {};
		const open = (next: RoomHandlersLike<string, never>): LiveRoomLike<string, never> => {
			handlers = next;
			return {
				id: 6,
				self: undefined,
				peers: () => roster,
				set: () => {},
				send: () => {},
				leave: () => {},
				unsubscribe: () => {},
				current: () => true
			};
		};
		let names: number[] = [];
		function Stack() {
			const room = usePresence('desk', open);
			names = useMemo(() => [...room.peers.keys()], [room.peers]);
			return null;
		}
		render(wrap(<Stack />));
		expect(names).toEqual([]);
		act(() => {
			roster.set(1, { caller: { issuer: 0, subject: new Uint8Array() }, state: undefined });
			handlers.onPeers?.(roster, undefined);
		});
		expect(names).toEqual([1]);
	});
});

describe('useAction', () => {
	type Call = (args: number) => Promise<Outcome<Result<number, string>>>;

	it('settles a refusal, a value and a throw', async () => {
		vi.useRealTimers();
		const call = vi.fn<Call>(async (args) => {
			if (args === 1) throw new Error('Connecting');
			return { tag: 'Returned', value: args > 0 ? { tag: 'Ok', value: args } : { tag: 'Error', value: 'Forbidden' } };
		});
		let action: ReturnType<typeof useAction<Call>> | undefined;
		function Button() {
			action = useAction(call);
			return null;
		}
		render(wrap(<Button />));
		let settled;
		await act(async () => {
			settled = await action!.run(0);
		});
		expect(settled).toEqual({ ok: false, refusal: 'Forbidden' });
		expect(action!.last).toEqual({ ok: false, refusal: 'Forbidden' });
		await act(async () => {
			settled = await action!.run(5);
		});
		expect(settled).toEqual({ ok: true, value: 5 });
		await act(async () => {
			settled = await action!.run(1);
		});
		expect(settled).toEqual({ ok: false, failure: 'Connecting' });
		expect(action!.busy).toBe(false);
	});
});

it('reports view ends before the first image and shares a retry with all readers', () => {
	const closed = vi.fn();
	let nextId = 0;
	const open = () => {
		const id = ++nextId;
		return { id, current: () => false, unsubscribe: () => closed(id) };
	};
	function Reader() {
		const live = useLive('retry', open);
		return <button onClick={live.retry}>{live.ended?.tag ?? 'Waiting'}:{live.handle?.id}</button>;
	}
	const screen = render(wrap(<><Reader /><Reader /></>));
	act(() => client.emit({ tag: 'Ended', handle: 1, reason: { tag: 'Refused', value: { tag: 'NotAllowed' } }, fates: [] }));
	expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Refused:1', 'Refused:1']);
	act(() => {
		screen.getAllByRole('button').forEach((button) => button.click());
		client.emit({ tag: 'Ended', handle: 1, reason: { tag: 'Abandoned' }, fates: [] });
	});
	expect(nextId).toBe(2);
	expect(closed).toHaveBeenCalledExactlyOnceWith(1);
	expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['Waiting:2', 'Waiting:2']);
	act(() => client.emit({ tag: 'Ended', reason: 'StorageUnavailable', fates: [] }));
	act(() => screen.getAllByRole('button')[0]!.click());
	expect(nextId).toBe(2);
	expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['StorageUnavailable:2', 'StorageUnavailable:2']);
	function LateReader() {
		const live = useLive('after-session-end', open);
		return <button onClick={live.retry}>{live.ended?.tag ?? 'Waiting'}:{live.handle?.id}</button>;
	}
	const late = render(wrap(<LateReader />));
	const lateButton = late.container.querySelector('button')!;
	expect(lateButton.textContent).toBe('StorageUnavailable:3');
	act(() => lateButton.click());
	expect(nextId).toBe(3);
});
