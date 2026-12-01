import { useCallback, useSyncExternalStore } from 'react';
import type { Opener } from './cache.js';
import { foldEvent, foldGap, type FeedEntry } from './feed.js';
import { usePlace } from './place.js';
import type { EventHandlersLike, SubscriptionEnd, SubscriptionLike } from './types.js';

export interface FeedSnapshot<P> {
	/** Newest first, with a gap entry wherever a reconnect may have dropped events. */
	readonly entries: readonly FeedEntry<P>[];
	/** How many reconnects the feed has seen. */
	readonly gaps: number;
	readonly ended: SubscriptionEnd | undefined;
}

export type OpenFeed<P> = (handlers: Required<EventHandlersLike<P>>) => SubscriptionLike;

const EMPTY: FeedSnapshot<never> = Object.freeze({ entries: Object.freeze([]), gaps: 0, ended: undefined });

function opener<P>(open: OpenFeed<P>, keep: number): Opener<FeedSnapshot<P>> {
	return (notify) => {
		const resource = { snapshot: EMPTY as FeedSnapshot<P>, close: () => sub.unsubscribe() };
		const update = (next: Partial<FeedSnapshot<P>>) => {
			resource.snapshot = Object.freeze({ ...resource.snapshot, ...next });
			notify();
		};
		const sub = open({
			onEvent: (_sub, event) => {
				const entries = foldEvent(resource.snapshot.entries, event, keep);
				if (entries !== resource.snapshot.entries) update({ entries });
			},
			onGap: (_sub, gap) =>
				update({ entries: foldGap(resource.snapshot.entries, gap, keep), gaps: resource.snapshot.gaps + 1 }),
			onEnd: (reason) => update({ ended: reason })
		});
		return resource;
	};
}

/**
 * A Place event feed as a newest-first list, shared by every component that uses `key`.
 * Feeds deliver live and never replay, so a reconnect inserts a gap entry rather than
 * pretending the list is complete. `keep` bounds the list; the first value for a key wins.
 */
export function useEventFeed<P>(key: string, open: OpenFeed<P>, keep = 100): FeedSnapshot<P> {
	const cache = usePlace().cache;
	const id = `feed:${key}`;
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const subscribe = useCallback((listener: () => void) => cache.subscribe(id, opener(open, keep), listener), [cache, id]);
	const read = () => cache.snapshot<FeedSnapshot<P>>(id) ?? (EMPTY as FeedSnapshot<P>);
	return useSyncExternalStore(subscribe, read, read);
}
