import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { Opener, Resource } from './cache.js';
import { usePlace, type ClientLike, type Place } from './place.js';
import type { LiveRoomLike, RoomHandlersLike, RoomPeer, SubscriptionEnd } from './types.js';

export interface RoomSnapshot<S> {
	/** Everyone in the room by seat, this tab included once it has a seat. */
	readonly peers: ReadonlyMap<number, RoomPeer<S>>;
	/** This tab's seat; undefined while joining or reconnecting. */
	readonly self: number | undefined;
	readonly ended: SubscriptionEnd | undefined;
}

export interface PresenceState<S, M> extends RoomSnapshot<S> {
	/** Sets this tab's state. Remembered, and announced again whenever the room reopens. */
	set(state: S | undefined): void;
	/** Sends a message to the room, or to one seat. */
	send(message: M, to?: number): void;
}

export type OpenRoom<S, M> = (handlers: RoomHandlersLike<S, M>) => LiveRoomLike<S, M>;

interface RoomResource<S, M> extends Resource<RoomSnapshot<S>> {
	readonly room: LiveRoomLike<S, M>;
}

const EMPTY: RoomSnapshot<never> = Object.freeze({ peers: new Map(), self: undefined, ended: undefined });

function opener<S, M>(
	place: Place<ClientLike, unknown>,
	open: OpenRoom<S, M>,
	remembered: S | undefined,
	onMessage: ((from: number, message: M, direct: boolean) => void) | undefined
): Opener<RoomSnapshot<S>> {
	return (notify) => {
		let stop = () => {};
		const resource = {
			snapshot: EMPTY as RoomSnapshot<S>,
			room: undefined as unknown as LiveRoomLike<S, M>,
			close: () => {
				stop();
				resource.room.leave();
			}
		} satisfies RoomResource<S, M>;
		const update = (next: Partial<RoomSnapshot<S>>) => {
			resource.snapshot = Object.freeze({ ...resource.snapshot, ...next });
			notify();
		};
		// The SDK updates one Map in place; each change gets its own copy, so readers that
		// key on `peers` see it change.
		const room = open({
			onPeers: (peers) => update({ peers: new Map(peers) }),
			onSeat: (self) => update({ self }),
			onMessage
		});
		resource.room = room;
		stop = place.route(room.id, { ended: (reason) => update({ ended: reason }) });
		resource.snapshot = Object.freeze({
			...resource.snapshot,
			peers: new Map(room.peers()),
			self: room.self,
			ended: place.sessionEnd
		});
		if (remembered !== undefined) room.set(remembered);
		return resource;
	};
}

/**
 * Room membership while a component using `key` is mounted, shared by all of them. The state
 * passed to `set` is remembered, so it can be set before the room opens (a child's effect
 * runs before its parent's) and is announced again when the room reopens. The SDK itself
 * re-sends it after a reconnect.
 */
export function usePresence<S, M = never>(
	key: string,
	open: OpenRoom<S, M>,
	onMessage?: (from: number, message: M, direct: boolean) => void
): PresenceState<S, M> {
	const place = usePlace();
	const cache = place.cache;
	const id = `room:${key}`;
	const subscribe = useCallback(
		(listener: () => void) => cache.subscribe(id, opener(place, open, cache.recall<S>(id), onMessage), listener),
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[place, id]
	);
	const read = () => cache.snapshot<RoomSnapshot<S>>(id) ?? (EMPTY as RoomSnapshot<S>);
	const snapshot = useSyncExternalStore(subscribe, read, read);
	const set = useCallback(
		(state: S | undefined) => {
			cache.remember(id, state);
			cache.resource<RoomResource<S, M>>(id)?.room.set(state);
		},
		[cache, id]
	);
	const send = useCallback(
		(message: M, to?: number) => cache.resource<RoomResource<S, M>>(id)?.room.send(message, to),
		[cache, id]
	);
	return useMemo(() => ({ ...snapshot, set, send }), [snapshot, set, send]);
}
