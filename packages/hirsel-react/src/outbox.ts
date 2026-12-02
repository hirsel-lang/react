import type { PublicationLike } from './types.js';

// The client's stored transact intents, sorted for UI code. Built from the same sources as the
// SDK's preview registry: `pending('arguments')`, `decodeIntent`, `observeIntents` and `observe`.

/** A wire outcome a retained intent ended with. */
export type RetainedRunner = { tag: 'Runner'; values: [{ tag: string; value?: unknown }, bigint] };
/** Why the client kept an intent: the Place's answer, a local refusal, or no known outcome. */
export type RetainedOutcome = RetainedRunner | { tag: 'LocalRefusal'; value: string } | { tag: 'LocallyUnknown' };

/** An intent's phase as the client lists it. */
export type IntentPhaseLike =
	| { tag: 'Queued' | 'Preparing' }
	| { tag: 'Persisted' | 'Sent'; value: bigint }
	| { tag: 'Retained'; value: RetainedOutcome };

/** One stored intent as `client.pending('arguments')` lists it. */
export interface StoredIntentLike {
	readonly intent: Uint8Array;
	readonly queue: Uint8Array;
	readonly order: bigint;
	/** The entry's Want, as the client stored it. */
	readonly entry: unknown;
	readonly arguments: Uint8Array;
	readonly phase: IntentPhaseLike;
}

/** What the outbox needs from a generated client. */
export interface OutboxClient {
	pending(access: 'arguments'): StoredIntentLike[];
	/** The entry's stub path and decoded arguments, or undefined when the bindings do not name it. */
	decodeIntent(intent: Pick<StoredIntentLike, 'entry' | 'arguments'>): { path: string; args: unknown } | undefined;
	observeIntents(listener: () => void): () => void;
	observe(listener: (unit: PublicationLike) => void): () => void;
	observeState(listener: () => void): () => void;
	acknowledge(intent: bigint): Promise<void>;
}

/** One intent in the outbox. `entry` and `args` are undefined when the bindings cannot decode it. */
export interface OutboxIntent {
	readonly intent: bigint;
	readonly queue: string;
	readonly order: bigint;
	readonly entry: string | undefined;
	readonly args: unknown;
}

/** An intent not yet settled, with its phase. */
export interface PendingIntent extends OutboxIntent {
	readonly phase: 'Queued' | 'Preparing' | 'Persisted' | 'Sent';
}

/** An intent that ended without success and stays stored until acknowledged. */
export interface FailedIntent extends OutboxIntent {
	readonly outcome: Exclude<RetainedOutcome, { tag: 'LocallyUnknown' }>;
}

/** The outbox at one moment. A new object whenever anything in it changes. */
export interface OutboxSnapshot {
	/** Unsettled intents in submission order. */
	readonly pending: readonly PendingIntent[];
	/** Retained failures in submission order, until acknowledged. */
	readonly failed: readonly FailedIntent[];
	/** Sent intents whose outcome can no longer be learned: they may or may not have applied. */
	readonly unknown: readonly OutboxIntent[];
}

const EMPTY: OutboxSnapshot = Object.freeze({ pending: [], failed: [], unknown: [] });
const utf8 = new TextDecoder();

function intentId(bytes: Uint8Array): bigint {
	return bytes.reduce((n, byte) => (n << 8n) | BigInt(byte), 0n);
}

/** Sorts the client's stored intents into the outbox's three lists. */
export function readOutbox(client: Pick<OutboxClient, 'pending' | 'decodeIntent'>): OutboxSnapshot {
	const pending: PendingIntent[] = [], failed: FailedIntent[] = [], unknown: OutboxIntent[] = [];
	for (const stored of client.pending('arguments')) {
		if (stored.queue.length === 0) continue; // SDK pending() also includes calls that are never stored.
		let decoded: { path: string; args: unknown } | undefined;
		try {
			decoded = client.decodeIntent(stored);
		} catch {
			decoded = undefined;
		}
		const base: OutboxIntent = {
			intent: intentId(stored.intent),
			queue: utf8.decode(stored.queue),
			order: stored.order,
			entry: decoded?.path,
			args: decoded?.args
		};
		const { phase } = stored;
		if (phase.tag !== 'Retained') pending.push(Object.freeze({ ...base, phase: phase.tag }));
		else if (phase.value.tag === 'LocallyUnknown') unknown.push(Object.freeze(base));
		else failed.push(Object.freeze({ ...base, outcome: phase.value }));
	}
	if (pending.length + failed.length + unknown.length === 0) return EMPTY;
	return Object.freeze({ pending: Object.freeze(pending), failed: Object.freeze(failed), unknown: Object.freeze(unknown) });
}

/**
 * The outbox of one client as an external store: `snapshot` is replaced, never mutated, when a
 * stored intent is submitted, withdrawn, restored, settled or acknowledged.
 */
export class OutboxStore {
	#snapshot: OutboxSnapshot = EMPTY;
	readonly #listeners = new Set<() => void>();
	readonly #stops: (() => void)[];

	constructor(private readonly client: OutboxClient) {
		this.#snapshot = readOutbox(client);
		const refresh = () => this.refresh();
		this.#stops = [
			client.observeIntents(refresh),
			// A Fate moves an intent out of `pending`; a Caller change swaps the whole list.
			client.observe((unit) => {
				if (unit.tag === 'Room' || unit.tag === 'Latest') return;
				if (unit.fates.length > 0 || (unit.tag === 'Gap' && unit.scopeChanged)) refresh();
			}),
			client.observeState(refresh)
		];
	}

	get snapshot(): OutboxSnapshot {
		return this.#snapshot;
	}

	/** Deletes a retained intent from storage. Rejects for an intent that is not retained. */
	readonly acknowledge = async (intent: bigint): Promise<void> => {
		try {
			await this.client.acknowledge(intent);
		} finally {
			this.refresh();
		}
	};

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	refresh(): void {
		const next = readOutbox(this.client);
		if (sameOutbox(this.#snapshot, next)) return;
		this.#snapshot = next;
		for (const listener of [...this.#listeners]) listener();
	}

	close(): void {
		for (const stop of this.#stops.splice(0)) stop();
		this.#listeners.clear();
	}
}

function sameList<T extends OutboxIntent>(a: readonly T[], b: readonly T[], same: (x: T, y: T) => boolean): boolean {
	return a.length === b.length && a.every((item, index) => item.intent === b[index]!.intent && same(item, b[index]!));
}

function sameOutbox(a: OutboxSnapshot, b: OutboxSnapshot): boolean {
	return (
		sameList(a.pending, b.pending, (x, y) => x.phase === y.phase) &&
		sameList(a.failed, b.failed, () => true) &&
		sameList(a.unknown, b.unknown, () => true)
	);
}
