// Structural shapes of the generated `hirsel sdk ts` client. The adapter never imports a
// generated SDK, so one build serves every Place; the app's bindings supply the real types.

export type Access<T> = { tag: 'Pending' | 'Ended' } | { tag: 'Ready'; value: T };

export type Result<T, E> = { tag: 'Ok'; value: T } | { tag: 'Error'; value: E };

/** A call's outcome as the SDK reports it. */
export type Outcome<R> =
	| { tag: 'Returned'; value: R }
	| { tag: 'Failed'; value: { tag: string } }
	| { tag: 'Refused'; value: { tag: string } }
	| { tag: 'Abandoned' | 'InDoubt' | 'LocallyUnknown' | 'RequestMismatch' };

/** The client states `Client.open` reports through `onState`. */
export type ConnectionState =
	| 'Connecting'
	| 'Ready'
	| 'Backoff'
	| 'ConnectDenied'
	| 'Incompatible'
	| 'Unbound'
	| 'CredentialNeeded'
	| 'Fenced'
	| 'StorageUnavailable'
	| 'Closed';

export interface SubscriptionLike {
	unsubscribe(): void;
	current(): boolean;
}

/** Why the Place ended a subscription. */
export type SubscriptionEnd = { tag: string };

export interface Occurrence<P> {
	readonly version: bigint;
	readonly order: number;
	readonly payload: P;
}

export interface EventGap {
	readonly after: bigint | undefined;
}

export interface EventHandlersLike<P> {
	onEvent?: (sub: unknown, event: Occurrence<P>) => void;
	onGap?: (sub: unknown, gap: EventGap) => void;
	onEnd?: (reason: SubscriptionEnd) => void;
}

export interface CallerLike {
	readonly issuer: number;
	readonly subject: Uint8Array;
}

export interface RoomPeer<S> {
	readonly caller: CallerLike;
	readonly state: S | undefined;
}

export interface RoomHandlersLike<S, M> {
	onPeers?: (peers: ReadonlyMap<number, RoomPeer<S>>, change: unknown) => void;
	onSeat?: (self: number | undefined, previous: number | undefined) => void;
	onMessage?: (from: number, message: M, direct: boolean) => void;
	onFull?: () => void;
	onEnd?: (reason: SubscriptionEnd) => void;
}

export interface LiveRoomLike<S, M> extends SubscriptionLike {
	readonly self: number | undefined;
	peers(): ReadonlyMap<number, RoomPeer<S>>;
	set(state: S | undefined): void;
	send(message: M, to?: number): void;
	leave(): void;
}
