import { useCallback, useSyncExternalStore } from 'react';
import type { Opener } from './cache.js';
import { foldEvent, foldGap, type FeedEntry } from './feed.js';
import { usePlace, type ClientLike, type Place } from './place.js';
import type { Occurrence, SubscriptionEnd, SubscriptionLike } from './types.js';

export interface FeedSnapshot<P> {
	/** Newest first, with a gap entry wherever a reconnect may have dropped events. */
	readonly entries: readonly FeedEntry<P>[];
	/** How many reconnects the feed has seen. */
	readonly gaps: number;
	readonly ended: SubscriptionEnd | undefined;
}

/** Opens one event subscription: `() => api.subscribeDecoded.activity.stream(topic)`. */
export type OpenFeed = () => SubscriptionLike;

const EMPTY: FeedSnapshot<never> = Object.freeze({ entries: Object.freeze([]), gaps: 0, ended: undefined });

function opener<P>(place: Place<ClientLike, unknown>, open: OpenFeed, keep: number): Opener<FeedSnapshot<P>> {
	return (notify) => {
		const sub = open();
		const update = (next: Partial<FeedSnapshot<P>>) => {
			resource.snapshot = Object.freeze({ ...resource.snapshot, ...next });
			notify();
		};
		const stop = place.route(sub.id, {
			event: (event) => {
				const entries = foldEvent(resource.snapshot.entries, event as Occurrence<P>, keep);
				if (entries !== resource.snapshot.entries) update({ entries });
			},
			gap: (after) =>
				update({ entries: foldGap(resource.snapshot.entries, { after }, keep), gaps: resource.snapshot.gaps + 1 }),
			ended: (reason) => update({ ended: reason })
		});
		const resource = {
			snapshot: (place.sessionEnd
				? Object.freeze({ entries: Object.freeze([]), gaps: 0, ended: place.sessionEnd })
				: EMPTY) as FeedSnapshot<P>,
			close: () => {
				stop();
				sub.unsubscribe();
			}
		};
		return resource;
	};
}

/**
 * A Place event feed as a newest-first list, shared by every component that uses `key`.
 * Feeds deliver live and never replay, so a reconnect inserts a gap entry rather than
 * pretending the list is complete. `keep` bounds the list; the first value for a key wins.
 */
export function useEventFeed<P>(key: string, open: OpenFeed, keep = 100): FeedSnapshot<P> {
	const place = usePlace();
	const cache = place.cache;
	const id = `feed:${key}`;
	const subscribe = useCallback(
		(listener: () => void) => cache.subscribe(id, opener<P>(place, open, keep), listener),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[place, id]
	);
	const read = () => cache.snapshot<FeedSnapshot<P>>(id) ?? (EMPTY as FeedSnapshot<P>);
	return useSyncExternalStore(subscribe, read, read);
}
