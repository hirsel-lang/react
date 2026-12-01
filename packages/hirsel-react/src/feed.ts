import type { EventGap, Occurrence } from './types.js';

export interface FeedEvent<P> {
	readonly kind: 'event';
	readonly key: string;
	readonly version: bigint;
	readonly order: number;
	readonly payload: P;
}

/** Events after `after` may be missing: the session reconnected and feeds are never replayed. */
export interface FeedGap {
	readonly kind: 'gap';
	readonly key: string;
	readonly after: bigint | undefined;
}

export type FeedEntry<P> = FeedEvent<P> | FeedGap;

function newer<P>(entry: FeedEvent<P>, event: Occurrence<P>): boolean {
	return entry.version > event.version || (entry.version === event.version && entry.order > event.order);
}

/** Newest first. A repeated (version, order) is dropped; the list keeps at most `keep`. */
export function foldEvent<P>(
	entries: readonly FeedEntry<P>[],
	event: Occurrence<P>,
	keep: number
): readonly FeedEntry<P>[] {
	const key = `${event.version}:${event.order}`;
	if (entries.some((entry) => entry.key === key)) return entries;
	const item: FeedEvent<P> = Object.freeze({
		kind: 'event',
		key,
		version: event.version,
		order: event.order,
		payload: event.payload
	});
	// Events above the first gap arrived since the last reconnect; a new one sorts among them.
	const gap = entries.findIndex((entry) => entry.kind === 'gap');
	const segment = gap === -1 ? entries.length : gap;
	let index = 0;
	while (index < segment && newer(entries[index] as FeedEvent<P>, event)) index += 1;
	const next = [...entries.slice(0, index), item, ...entries.slice(index)];
	return next.slice(0, keep);
}

/** Marks a gap on top. An empty feed or a feed already topped by a gap needs no new mark. */
export function foldGap<P>(
	entries: readonly FeedEntry<P>[],
	gap: EventGap,
	keep: number
): readonly FeedEntry<P>[] {
	const top = entries[0];
	if (top === undefined || top.kind === 'gap') return entries;
	const item: FeedGap = Object.freeze({ kind: 'gap', key: `gap:${gap.after ?? 'start'}:${entries.length}`, after: gap.after });
	return [item, ...entries].slice(0, keep);
}
