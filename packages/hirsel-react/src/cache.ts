/** Something a hook shares under one key: its current snapshot and how to stop it. */
export interface Resource<T> {
	/** Replaced, never mutated, when it changes, so `useSyncExternalStore` can compare it by identity. */
	readonly snapshot: T;
	close(): void;
}

/** Starts a resource. Call `notify` after replacing `snapshot`. */
export type Opener<T> = (notify: () => void) => Resource<T>;

interface Entry {
	refs: number;
	timer: ReturnType<typeof setTimeout> | undefined;
	resource: Resource<unknown> | undefined;
	readonly listeners: Set<() => void>;
}

/**
 * Subscriptions, feeds and rooms shared by every component that names the same key, counted
 * by reference. The last release closes the resource only after `graceMs`, so React's
 * StrictMode mount, unmount and remount (or a route change that remounts the same view)
 * reuses the open subscription instead of unsubscribing and subscribing again.
 */
export class SharedCache {
	readonly #entries = new Map<string, Entry>();
	readonly #memory = new Map<string, unknown>();
	#closed = false;

	constructor(readonly graceMs: number) {}

	/** Adds a reader of `key`, opening the resource if no one holds it. Returns the release. */
	subscribe<T>(key: string, open: Opener<T>, listener: () => void): () => void {
		if (this.#closed) return () => {};
		let entry = this.#entries.get(key);
		if (!entry) {
			entry = { refs: 0, timer: undefined, resource: undefined, listeners: new Set() };
			this.#entries.set(key, entry);
		}
		const held = entry;
		held.refs += 1;
		held.listeners.add(listener);
		if (held.timer !== undefined) {
			clearTimeout(held.timer);
			held.timer = undefined;
		}
		if (!held.resource) {
			held.resource = open(() => {
				for (const notify of [...held.listeners]) notify();
			});
		}
		let released = false;
		return () => {
			if (released) return;
			released = true;
			held.listeners.delete(listener);
			held.refs -= 1;
			if (held.refs > 0) return;
			held.timer = setTimeout(() => {
				held.timer = undefined;
				if (held.refs > 0 || this.#entries.get(key) !== held) return;
				this.#entries.delete(key);
				held.resource?.close();
			}, this.graceMs);
		};
	}

	/** The open resource's snapshot, or undefined while no one holds `key`. */
	snapshot<T>(key: string): T | undefined {
		return this.#entries.get(key)?.resource?.snapshot as T | undefined;
	}

	/** The open resource itself, for imperative work such as a room's `set`. */
	resource<R extends Resource<unknown>>(key: string): R | undefined {
		return this.#entries.get(key)?.resource as R | undefined;
	}

	/** A value kept for `key` across closes, such as the presence state to announce on reopen. */
	remember(key: string, value: unknown): void {
		if (value === undefined) this.#memory.delete(key);
		else this.#memory.set(key, value);
	}

	recall<T>(key: string): T | undefined {
		return this.#memory.get(key) as T | undefined;
	}

	/** How many keys are open or waiting out their grace window. */
	get size(): number {
		return this.#entries.size;
	}

	/** Closes everything at once; later subscribes do nothing. */
	close(): void {
		this.#closed = true;
		for (const entry of this.#entries.values()) {
			if (entry.timer !== undefined) clearTimeout(entry.timer);
			entry.resource?.close();
		}
		this.#entries.clear();
		this.#memory.clear();
	}
}
