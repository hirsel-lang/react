import { useCallback, useRef, useSyncExternalStore } from 'react';
import type { Opener } from './cache.js';
import { usePlace, type ClientLike, type Place } from './place.js';
import type { Access, SubscriptionEnd, SubscriptionLike } from './types.js';

/** What `useLive` sees of a subscription. A new object only when the subscription changes. */
export interface LiveSnapshot<S> {
	/** The open subscription; undefined before the first commit. */
	readonly handle: S | undefined;
	/** Counts changes, starting at 1 when the subscription opens. */
	readonly version: number;
	/** Why the Place ended the subscription, if it did. */
	readonly ended: SubscriptionEnd | undefined;
}

/** Opens one SDK subscription: `() => api.subscribeDecoded.x.y(args)`. */
export type OpenLive<S> = () => S;

const CLOSED: LiveSnapshot<never> = Object.freeze({ handle: undefined, version: 0, ended: undefined });

function opener<S extends SubscriptionLike>(place: Place<ClientLike, unknown>, open: OpenLive<S>): Opener<LiveSnapshot<S>> {
	return (notify) => {
		let sub: S | undefined;
		let stop = () => {};
		const resource = {
			snapshot: CLOSED as LiveSnapshot<S>,
			close: () => {
				stop();
				sub?.unsubscribe();
			}
		};
		const bump = (ended: SubscriptionEnd | undefined) => {
			if (!sub) return; // a change delivered while tracking starts is in the first snapshot
			resource.snapshot = Object.freeze({ handle: sub, version: resource.snapshot.version + 1, ended });
			notify();
		};
		// Tracked through the Place's view, so registered previews show in it.
		sub = place.view.track(open(), () => bump(resource.snapshot.ended)) as S;
		stop = place.route(sub.id, { ended: (reason) => bump(reason) });
		resource.snapshot = Object.freeze({ handle: sub, version: 1, ended: undefined });
		return resource;
	};
}

/**
 * A Place subscription shared by every component that uses the same `key`. It opens when
 * the first of them mounts and closes a short grace window after the last one unmounts, so
 * StrictMode's double mount does not unsubscribe and subscribe again. The first `open`
 * given for a key is the one that runs.
 *
 * With no `select`, returns the subscription's snapshot. With `select`, returns what it
 * picks from the open subscription (undefined before that), and re-renders only when that
 * value changes by `isEqual` (default `Object.is`; see `shallowEqual`).
 */
export function useLive<S extends SubscriptionLike>(key: string, open: OpenLive<S>): LiveSnapshot<S>;
export function useLive<S extends SubscriptionLike, T>(
	key: string,
	open: OpenLive<S>,
	select: (sub: S) => T,
	isEqual?: (a: T, b: T) => boolean
): T | undefined;
export function useLive<S extends SubscriptionLike, T>(
	key: string,
	open: OpenLive<S>,
	select?: (sub: S) => T,
	isEqual: (a: T, b: T) => boolean = Object.is
): LiveSnapshot<S> | T | undefined {
	const place = usePlace();
	const cache = place.cache;
	const id = `live:${key}`;
	// `open` is read once per key by design: a fresh closure each render must not resubscribe.
	const subscribe = useCallback(
		(listener: () => void) => cache.subscribe(id, opener(place, open), listener),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[place, id]
	);
	const memo = useRef<{ snap: LiveSnapshot<S>; select: (sub: S) => T; value: T | undefined } | null>(null);

	const read = (): LiveSnapshot<S> | T | undefined => {
		const snap = cache.snapshot<LiveSnapshot<S>>(id) ?? (CLOSED as LiveSnapshot<S>);
		if (!select) return snap;
		const last = memo.current;
		if (last && last.snap === snap && last.select === select) return last.value;
		const value = snap.handle ? select(snap.handle) : undefined;
		if (last && last.value !== undefined && value !== undefined && isEqual(last.value, value)) {
			memo.current = { snap, select, value: last.value };
			return last.value;
		}
		memo.current = { snap, select, value };
		return value;
	};
	return useSyncExternalStore(subscribe, read, read);
}

/** The value of a Ready access, or `fallback` while it is Pending or Ended. */
export function readyOr<T, F>(access: Access<T> | undefined, fallback: F): T | F {
	return access?.tag === 'Ready' ? access.value : fallback;
}

/** Equal when both are the same, or arrays or plain objects with the same members by `Object.is`. */
export function shallowEqual<T>(a: T, b: T): boolean {
	if (Object.is(a, b)) return true;
	if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
	if (Array.isArray(a)) {
		if (!Array.isArray(b) || a.length !== b.length) return false;
		return a.every((item, index) => Object.is(item, b[index]));
	}
	if (Object.getPrototypeOf(a) !== Object.prototype || Object.getPrototypeOf(b) !== Object.prototype) return false;
	const keys = Object.keys(a);
	if (keys.length !== Object.keys(b).length) return false;
	return keys.every((name) => Object.hasOwn(b, name) && Object.is((a as Record<string, unknown>)[name], (b as Record<string, unknown>)[name]));
}
