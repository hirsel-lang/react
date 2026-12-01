// The incident notes machine: `notes/src/notes.hirsel` compiled to Wasm32 by
// `hirsel sdk ts --target wasm32-unknown-unknown`. Each incident's notes live in their own
// instance in this tab and are never sent to the Place.
import { load } from '#notes/index.js';
import wasm from '#notes/compute.wasm?url';

/** Compiled once, on first use. */
export const notesCompute = fetch(wasm).then((response) => load(response));

/** Budgets for each call: room for the held lines plus the call itself. */
export const NOTE_LIMITS = { bytes: 1n << 22n, steps: 10_000_000n };

/** How many lines the sheet shows at once. */
export const NOTE_WINDOW = 50n;
