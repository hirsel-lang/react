import { describe, expect, it } from 'vitest';
import { foldEvent, foldGap, type FeedEntry } from '../src/feed.js';

const event = (version: bigint, order: number, payload = `${version}.${order}`) => ({ version, order, payload });
const keys = (entries: readonly FeedEntry<string>[]) => entries.map((entry) => entry.key);

describe('event feed folding', () => {
	it('orders newest first by commit version, then by order within a commit', () => {
		let feed: readonly FeedEntry<string>[] = [];
		for (const next of [event(5n, 0), event(5n, 1), event(4n, 0), event(6n, 0)]) feed = foldEvent(feed, next, 10);
		expect(keys(feed)).toEqual(['6:0', '5:1', '5:0', '4:0']);
	});

	it('drops an occurrence it already shows', () => {
		let feed = foldEvent([], event(7n, 0), 10);
		feed = foldEvent(feed, event(7n, 0), 10);
		expect(keys(feed)).toEqual(['7:0']);
	});

	it('keeps events that arrive after a reconnect above the gap', () => {
		let feed = foldEvent([], event(9n, 0), 10);
		feed = foldGap(feed, { after: 9n }, 10);
		// The first event after the reconnect is older than nothing shown since the gap.
		feed = foldEvent(feed, event(3n, 0), 10);
		expect(feed.map((entry) => entry.kind)).toEqual(['event', 'gap', 'event']);
		expect(feed[0]?.key).toBe('3:0');
	});

	it('marks one gap per reconnect and none on an empty feed', () => {
		expect(foldGap([], { after: undefined }, 10)).toEqual([]);
		let feed = foldEvent([], event(1n, 0), 10);
		feed = foldGap(feed, { after: 1n }, 10);
		feed = foldGap(feed, { after: 1n }, 10);
		expect(feed.filter((entry) => entry.kind === 'gap')).toHaveLength(1);
	});

	it('keeps at most `keep` entries, dropping the oldest', () => {
		let feed: readonly FeedEntry<string>[] = [];
		for (let i = 1n; i <= 5n; i++) feed = foldEvent(feed, event(i, 0), 3);
		expect(keys(feed)).toEqual(['5:0', '4:0', '3:0']);
	});
});
