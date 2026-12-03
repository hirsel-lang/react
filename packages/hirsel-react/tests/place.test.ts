import { describe, expect, it } from 'vitest';
import { openPlace, socketUrl } from '../src/place.js';
import { database, offlineClient, plainView } from './fake-client.js';

describe('socketUrl', () => {
	it('keeps a plain-http dev page on ws and an https page on wss, on the same origin', () => {
		expect(socketUrl('/hirsel', 'http://127.0.0.1:5173/incidents/4')).toBe('ws://127.0.0.1:5173/hirsel');
		expect(socketUrl('/hirsel', 'https://desk.example/#top')).toBe('wss://desk.example/hirsel');
	});
});

describe('Place state and close codes', () => {
	it('tracks Incompatible (Close 4405 WireRevision) and BindingRevoked (Close 4402) with lastCloseCode', async () => {
		const client = offlineClient(database(new Map(), 'close-codes'));
		const place = await openPlace({
			url: 'http://desk.test/hirsel',
			open: async () => client,
			bind: (sdk) => sdk,
			signals: () => plainView
		});
		expect(place.status).toBe('Connecting');
		expect(place.lastCloseCode).toBeUndefined();

		client.setState('Incompatible', 4405);
		expect(place.status).toBe('Incompatible');
		expect(place.lastCloseCode).toBe(4405);

		client.setState('BindingRevoked', 4402);
		expect(place.status).toBe('BindingRevoked');
		expect(place.lastCloseCode).toBe(4402);

		await place.close();
	});
});
