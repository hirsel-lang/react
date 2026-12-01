import { useCallback, useMemo, useState } from 'react';
import { settle, type SettledOf } from './outcome.js';
import type { Outcome, Result } from './types.js';

type Call = (args: never, options?: never) => Promise<Outcome<Result<unknown, unknown>>>;
type OutcomeOf<F extends Call> = Awaited<ReturnType<F>>;

export interface ActionState<F extends Call> {
	/**
	 * Runs the call and settles it. Pass the SDK's `optimistic` recipe in the options for an
	 * instant preview: the SDK applies it to every open subscription and reconciles to the
	 * Place's rows when the outcome arrives, so a refusal rolls the preview back by itself.
	 */
	run(...args: Parameters<F>): Promise<SettledOf<OutcomeOf<F>>>;
	/** Whether a run is in flight. */
	readonly busy: boolean;
	/** The last settled result, until `clear`. */
	readonly last: SettledOf<OutcomeOf<F>> | undefined;
	clear(): void;
}

/** Runs one call and settles it, whatever happens to it. Never throws. */
export async function runCall<F extends Call>(call: F, ...[args, options]: Parameters<F>): Promise<SettledOf<OutcomeOf<F>>> {
	try {
		return settle((await call(args, options)) as OutcomeOf<F>);
	} catch (error) {
		return { ok: false, failure: error instanceof Error ? error.message : String(error) };
	}
}

/** A transact or granted call with its in-flight state and last result. `run` is stable per call. */
export function useAction<F extends Call>(call: F): ActionState<F> {
	const [pending, setPending] = useState(0);
	const [last, setLast] = useState<SettledOf<OutcomeOf<F>> | undefined>(undefined);
	const run = useCallback(
		async (...args: Parameters<F>) => {
			setPending((count) => count + 1);
			try {
				const settled = await runCall(call, ...args);
				setLast(settled);
				return settled;
			} finally {
				setPending((count) => count - 1);
			}
		},
		[call]
	);
	const clear = useCallback(() => setLast(undefined), []);
	return useMemo(() => ({ run, busy: pending > 0, last, clear }), [run, pending, last, clear]);
}
