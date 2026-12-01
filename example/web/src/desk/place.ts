// Opens the generated client against the Place that served this page.
import { openPlace, type Place } from '@hirsel/react';
import { Client } from '#client/live.js';
import { MemoryStorage } from '#client/memory.js';
import { signals } from '#client/signals.js';
import { bind, identity, kind, stub, want } from '#sdk/entries.js';
import { previews } from './previews';

export type Api = ReturnType<typeof bind>;
export type DeskPlace = Place<Client, Api>;

export function connect(credential: Uint8Array): Promise<DeskPlace> {
	return openPlace({
		open: (hooks) =>
			Client.open({
				url: hooks.url,
				wants: want,
				kinds: kind,
				stubs: stub,
				identity,
				// Each tab keeps its own call log; a reload starts a fresh session.
				storage: new MemoryStorage(),
				credential: async () => credential
			}),
		bind,
		signals: (client, api) => signals(client, { previews: previews(api), onError: (error) => console.error(error) })
	});
}

/** A one-off guest identity, enough to call `auth.sign_in` and nothing else. */
export function guestCredential(): Uint8Array {
	const nonce = crypto.getRandomValues(new Uint8Array(16));
	const hex = Array.from(nonce, (b) => b.toString(16).padStart(2, '0')).join('');
	return new TextEncoder().encode(`guest:${hex}`);
}
