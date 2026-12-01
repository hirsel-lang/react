import { describe, expect, it } from 'vitest';
import { socketUrl } from '../src/place.js';

describe('socketUrl', () => {
	it('keeps a plain-http dev page on ws and an https page on wss, on the same origin', () => {
		expect(socketUrl('/hirsel', 'http://127.0.0.1:5173/incidents/4')).toBe('ws://127.0.0.1:5173/hirsel');
		expect(socketUrl('/hirsel', 'https://desk.example/#top')).toBe('wss://desk.example/hirsel');
	});
});
