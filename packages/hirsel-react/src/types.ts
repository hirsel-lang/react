// Structural shapes of the generated `hirsel sdk ts` client. The adapter never imports a
// generated SDK, so one build serves every Place; the app's bindings supply the real types.

export type Access<T> = { tag: 'Pending' | 'Ended' } | { tag: 'Ready'; value: T };

export type Result<T, E> = { tag: 'Ok'; value: T } | { tag: 'Error'; value: E };

/** A call's outcome as the SDK reports it. */
export type Outcome<R> =
	| { tag: 'Returned'; value: R }
	| { tag: 'Failed'; value: { tag: string } }
	| { tag: 'Refused'; value: { tag: string } }
	| { tag: 'Abandoned' | 'InDoubt' | 'LocallyUnknown' };

/** The client states `client.state` holds and `client.observeState` reports. */
export type ConnectionState =
	| 'Connecting'
	| 'Ready'
	| 'Backoff'
	| 'ConnectDenied'
	| 'BindingRevoked'
	| 'Incompatible'
	| 'Unbound'
	| 'CredentialNeeded'
	| 'Fenced'
	| 'StorageUnavailable'
	| 'SubjectTooLong'
	| 'Behind'
	| 'BookmarkReset'
	| 'Closed';

export interface SubscriptionLike {
	/** The handle publications name it by. */
	readonly id: number;
	unsubscribe(): void;
	current(): boolean;
}

/** Why the Place ended a subscription. */
export type SubscriptionEnd = { readonly tag: string; readonly value?: unknown };

export interface Occurrence<P> {
	readonly version: bigint;
	readonly order: number;
	readonly payload: P;
}

export interface EventGap {
	readonly after: bigint | undefined;
}

/** A unit of `client.observe`, as far as the adapter reads it. */
export type PublicationLike =
	| {
			readonly tag: 'Batch';
			readonly events: readonly { readonly handle: number; readonly occurrence: Occurrence<unknown> }[];
			readonly fates: readonly unknown[];
	  }
	| {
			readonly tag: 'Gap';
			readonly after?: bigint;
			readonly scopeChanged?: true;
			readonly events: readonly number[];
			readonly fates: readonly unknown[];
	  }
	| { readonly tag: 'Ended'; readonly handle?: number; readonly reason: SubscriptionEnd | string; readonly fates: readonly unknown[] }
	| { readonly tag: 'Room' }
	| { readonly tag: 'Latest' };

/** What the adapter needs from the SDK's `signals(client, {previews})` view. */
export interface SignalsLike {
	/**
	 * Tracks `sub`, calling `receive` on every change, the registered previews' included, and
	 * returns the handle to read it through.
	 */
	track(sub: SubscriptionLike, receive: (signal: SubscriptionLike, change: unknown) => void): SubscriptionLike;
	close(): void;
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
}

export interface LiveRoomLike<S, M> extends SubscriptionLike {
	readonly self: number | undefined;
	peers(): ReadonlyMap<number, RoomPeer<S>>;
	set(state: S | undefined): void;
	send(message: M, to?: number): void;
	leave(): void;
}
