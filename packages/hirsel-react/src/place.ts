import { createContext, createElement, useContext, useSyncExternalStore, type ReactNode } from 'react';
import { SharedCache } from './cache.js';
import type { ConnectionState } from './types.js';

/** What the adapter hands the app's `open`; spread it into `Client.open`. */
export interface OpenHooks {
	url: string;
	onState: (state: ConnectionState) => void;
	onDiagnostic: (message: string) => void;
}

/** What the adapter needs from a generated client. */
export interface ClientLike {
	close(): Promise<void>;
	/** Resolves when the session can take calls; rejects if the Place refuses it. */
	whenReady(): Promise<void>;
}

export interface PlaceSpec<C extends ClientLike, Api> {
	/** The Place's WebSocket path or URL. Relative paths resolve against the page. Default `/hirsel`. */
	url?: string;
	/** Opens the generated client, usually `hooks => Client.open({...hooks, frame, wants, ...})`. */
	open(hooks: OpenHooks): Promise<C>;
	/** The generated `bind`. */
	bind(client: NoInfer<C>): Api;
	/** How many diagnostics to keep. Default 20. */
	keepDiagnostics?: number;
	/** How long a subscription stays open after its last reader unmounts, in ms. Default 80. */
	graceMs?: number;
}

/**
 * Resolves a Place path to its WebSocket URL: `http:` pages connect over `ws:` and `https:`
 * pages over `wss:`, always to the page's own origin unless `path` is absolute.
 */
export function socketUrl(path: string, page: string): string {
	const url = new URL(path, page);
	if (url.protocol === 'http:') url.protocol = 'ws:';
	else if (url.protocol === 'https:') url.protocol = 'wss:';
	if (url.protocol !== 'ws:' && url.protocol !== 'wss:') {
		throw new TypeError(`a Place URL must be http(s) or ws(s), not ${url.protocol}`);
	}
	url.hash = '';
	return url.href;
}

/**
 * One open connection to a Place. `status` and `diagnostics` are external stores: read them
 * in components through `usePlaceStatus` and `usePlaceDiagnostics`.
 */
export class Place<C extends ClientLike, Api> {
	readonly cache: SharedCache;
	#status: ConnectionState = 'Connecting';
	#diagnostics: readonly string[] = [];
	readonly #listeners = new Set<() => void>();
	#client: C | undefined;
	#api: Api | undefined;
	#closed = false;

	/** @internal Use `openPlace`. */
	constructor(
		private readonly keep: number,
		graceMs: number
	) {
		this.cache = new SharedCache(graceMs);
	}

	get status(): ConnectionState {
		return this.#status;
	}

	get diagnostics(): readonly string[] {
		return this.#diagnostics;
	}

	get ready(): boolean {
		return this.#status === 'Ready';
	}

	get closed(): boolean {
		return this.#closed;
	}

	get client(): C {
		if (!this.#client) throw new Error('the Place is still opening');
		return this.#client;
	}

	get api(): Api {
		if (!this.#api) throw new Error('the Place is still opening');
		return this.#api;
	}

	/** Calls `listener` whenever `status` or `diagnostics` changes. */
	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	/** @internal */
	attach(client: C, api: Api): void {
		this.#client = client;
		this.#api = api;
	}

	/** @internal */
	setStatus(status: ConnectionState): void {
		if (this.#closed || status === this.#status) return;
		this.#status = status;
		this.#emit();
	}

	/** @internal */
	note(message: string): void {
		this.#diagnostics = [message, ...this.#diagnostics].slice(0, this.keep);
		this.#emit();
	}

	/** Closes every shared subscription, then the connection. */
	async close(): Promise<void> {
		if (this.#closed) return;
		this.#status = 'Closed';
		this.#closed = true;
		this.#emit();
		this.cache.close();
		await this.#client?.close();
	}

	#emit(): void {
		for (const listener of [...this.#listeners]) listener();
	}
}

/**
 * Opens the generated client, waits until its session is ready (generated calls refuse to
 * start before then; subscriptions would queue), and tracks its connection state. Rejects
 * with the client's error if the Place refuses the session, for example a stale credential.
 */
export async function openPlace<C extends ClientLike, Api>(spec: PlaceSpec<C, Api>): Promise<Place<C, Api>> {
	const place = new Place<C, Api>(spec.keepDiagnostics ?? 20, spec.graceMs ?? 80);
	const page = typeof location === 'undefined' ? 'http://localhost/' : location.href;
	const client = await spec.open({
		url: socketUrl(spec.url ?? '/hirsel', page),
		onState: (state) => place.setStatus(state),
		onDiagnostic: (message) => place.note(message)
	});
	place.attach(client, spec.bind(client));
	try {
		await client.whenReady();
	} catch (error) {
		await place.close();
		throw error;
	}
	return place;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyPlace = Place<any, any>;

const PlaceContext = createContext<AnyPlace | null>(null);

/** Makes `place` available to every hook below it. Close the Place yourself when you are done. */
export function PlaceProvider({ place, children }: { place: AnyPlace; children?: ReactNode }): ReactNode {
	return createElement(PlaceContext, { value: place }, children);
}

/** The Place from the nearest `PlaceProvider`. Pass your generated types: `usePlace<Client, Api>()`. */
export function usePlace<C extends ClientLike = ClientLike, Api = unknown>(): Place<C, Api> {
	const place = useContext(PlaceContext);
	if (!place) throw new Error('usePlace needs a <PlaceProvider> above it');
	return place as Place<C, Api>;
}

function useGiven(place: AnyPlace | undefined): AnyPlace {
	const provided = useContext(PlaceContext);
	const chosen = place ?? provided;
	if (!chosen) throw new Error('pass a Place or render under a <PlaceProvider>');
	return chosen;
}

/** The connection state, re-rendering only when it changes. Defaults to the provided Place. */
export function usePlaceStatus(place?: AnyPlace): ConnectionState {
	const chosen = useGiven(place);
	return useSyncExternalStore(chosen.subscribe, () => chosen.status, () => chosen.status);
}

/** The latest diagnostics, newest first. Defaults to the provided Place. */
export function usePlaceDiagnostics(place?: AnyPlace): readonly string[] {
	const chosen = useGiven(place);
	return useSyncExternalStore(chosen.subscribe, () => chosen.diagnostics, () => chosen.diagnostics);
}
