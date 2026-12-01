import type { Outcome, Result } from './types.js';

/**
 * A call's result for UI code. `refusal` is the entry's own typed `Error`; `failure` names a
 * call the Place answered without a result (it refused, faulted or abandoned it). `unknown`
 * is a call whose outcome cannot be learned: it may or may not have applied, so it is neither
 * a success nor a failure.
 */
export type Settled<T, E> =
	| { ok: true; value: T }
	| { ok: false; refusal: E; failure?: undefined; unknown?: undefined }
	| { ok: false; refusal?: undefined; failure: string; unknown?: undefined }
	| { ok: false; refusal?: undefined; failure?: undefined; unknown: 'InDoubt' | 'LocallyUnknown' };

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
		case 'InDoubt':
		case 'LocallyUnknown':
			return { ok: false, unknown: flat.tag };
		case 'Abandoned':
			return { ok: false, failure: 'Abandoned' };
	}
}
