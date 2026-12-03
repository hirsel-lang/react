// An in-memory stand-in for a generated client and its browser storage. Each database name is
// one store of intents and images, as IndexedDB holds them; nothing here ever connects.
import type { IntentPhaseLike, StoredIntentLike } from '../src/outbox.js';
import type { ConnectionState, PublicationLike, SignalsLike, SubscriptionLike } from '../src/types.js';

type Stored = { -readonly [K in keyof StoredIntentLike]: StoredIntentLike[K] };

export interface Database {
	intents: Stored[];
	images: Map<string, string[]>;
}

/** Every database on the page's origin, by name. */
export type Origin = Map<string | undefined, Database>;

export function database(origin: Origin, name: string | undefined): Database {
	let db = origin.get(name);
	if (!db) origin.set(name, (db = { intents: [], images: new Map() }));
	return db;
}

const bytes = (n: bigint) => Uint8Array.from({ length: 8 }, (_, i) => Number((n >> BigInt(8 * (7 - i))) & 0xffn));
const text = new TextEncoder();

/** A client over `db` that never connects: `whenReady` never settles, as offline. */
export function offlineClient(db: Database) {
	const intentListeners = new Set<() => void>();
	const stateListeners = new Set<(state: ConnectionState, lastCloseCode?: number) => void>();
	const publications = new Set<(unit: PublicationLike) => void>();
	let next = 0n;
	const client = {
		state: 'Connecting' as ConnectionState,
		lastCloseCode: undefined as number | undefined,
		whenOpen: () => Promise.resolve(),
		whenReady: () => new Promise<void>(() => {}),
		close: async () => {},
		observeState: (listener: (state: ConnectionState, lastCloseCode?: number) => void) => {
			stateListeners.add(listener);
			return () => stateListeners.delete(listener);
		},
		setState(state: ConnectionState, closeCode?: number) {
			client.state = state;
			client.lastCloseCode = closeCode;
			for (const listen of [...stateListeners]) listen(state, closeCode);
		},
		observe: (listener: (unit: PublicationLike) => void) => {
			publications.add(listener);
			return () => publications.delete(listener);
		},
		observeIntents: (listener: () => void) => {
			intentListeners.add(listener);
			return () => intentListeners.delete(listener);
		},
		pending: (_access: 'arguments') => db.intents.map((intent) => ({ ...intent })),
		decodeIntent: (intent: StoredIntentLike) => ({ path: 'notes.add', args: new TextDecoder().decode(intent.arguments) }),
		acknowledge: async (intent: bigint) => {
			const at = db.intents.findIndex((item) => idOf(item) === intent && item.phase.tag === 'Retained');
			if (at < 0) throw new Error('NotRetained');
			db.intents.splice(at, 1);
		},
		/** Delivers a publication as the client's `observe` does. */
		emit(unit: PublicationLike) {
			for (const listen of [...publications]) listen(unit);
		},
		/** A transact call: stored before it returns, accepted with no connection. */
		add(note: string, queue = 'default'): bigint {
			const intent = ++next;
			db.intents.push({ intent: bytes(intent), queue: text.encode(queue), order: intent, entry: undefined, arguments: text.encode(note), phase: { tag: 'Queued' } });
			for (const listen of [...intentListeners]) listen();
			return intent;
		},
		/** Ends an intent the way a Fate does: retained with `outcome`, published with the Fate. */
		settle(intent: bigint, outcome: Extract<IntentPhaseLike, { tag: 'Retained' }>['value']) {
			const item = db.intents.find((stored) => idOf(stored) === intent)!;
			item.phase = { tag: 'Retained', value: outcome };
			for (const listen of [...publications]) listen({ tag: 'Batch', events: [], fates: [{ intent }] });
		},
		/** A query subscription over the stored image under `key`: Ready, and not current. */
		subscribe(key: string): SubscriptionLike & { rows(): { tag: 'Ready'; value: readonly string[] } | { tag: 'Pending' } } {
			return {
				id: 1,
				unsubscribe: () => {},
				current: () => false,
				rows: () => {
					const rows = db.images.get(key);
					return rows ? { tag: 'Ready', value: rows } : { tag: 'Pending' };
				}
			};
		}
	};
	return client;
}

export function idOf(intent: StoredIntentLike): bigint {
	return intent.intent.reduce((n, byte) => (n << 8n) | BigInt(byte), 0n);
}

/** The SDK view with no previews registered: it hands each subscription back as is. */
export const plainView: SignalsLike = { track: (sub) => sub, close: () => {} };
