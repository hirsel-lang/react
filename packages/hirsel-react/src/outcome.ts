import type { Outcome, Result } from './types.js';

/**
 * A call's result for UI code. `refusal` is the entry's own typed `Error`; `failure` names a
 * call that produced no result (the Place refused it, it faulted, or its fate is unknown).
 */
export type Settled<T, E> =
	| { ok: true; value: T }
	| { ok: false; refusal: E; failure?: undefined }
	| { ok: false; refusal?: undefined; failure: string };

type Returned<O> = O extends { tag: 'Returned'; value: infer R } ? R : never;
/** The `Ok` value of a call's outcome type. */
export type OkOf<O> = Extract<Returned<O>, { tag: 'Ok' }> extends { value: infer T } ? T : never;
/** The typed `Error` value of a call's outcome type. */
export type ErrorOf<O> = Extract<Returned<O>, { tag: 'Error' }> extends { value: infer E } ? E : never;
/** A call's outcome flattened for UI code. */
export type SettledOf<O> = Settled<OkOf<O>, ErrorOf<O>>;

/** Flattens a transact or granted call's `Outcome<Result<T, E>>`. */
export function settle<O extends Outcome<Result<unknown, unknown>>>(outcome: O): SettledOf<O> {
	const flat = outcome as Outcome<Result<OkOf<O>, ErrorOf<O>>>;
	switch (flat.tag) {
		case 'Returned':
			return flat.value.tag === 'Ok'
				? { ok: true, value: flat.value.value }
				: { ok: false, refusal: flat.value.value };
		case 'Failed':
			return { ok: false, failure: `Failed: ${flat.value.tag}` };
		case 'Refused':
			return { ok: false, failure: `Refused: ${flat.value.tag}` };
		default:
			return { ok: false, failure: flat.tag };
	}
}
