import { useCallback, useMemo, useSyncExternalStore, type DependencyList } from 'react';
import { SharedCache, type Opener, type Resource } from './cache.js';

/** What the adapter needs from a generated compute `Machine` (`binding.open.<module>.<name>(…)`). */
export interface MachineLike {
	readonly retired: boolean;
	close(): void;
}

/** A compute outcome that produced no value, as the generated compute binding reports it. */
export type ComputeUnreturned =
	| { tag: 'Failed'; causes: readonly unknown[] }
	| { tag: 'Refused'; error: { kind: string } }
	| { tag: 'Stopped'; reason: string };

/**
 * What a generated open returns: `Outcome<Machine>` for an open that returns the state, and
 * `Outcome<Result<Machine, E>>` for one that returns `Result[S, E]`.
 */
export type Opening<M extends MachineLike, E = never> =
	| { tag: 'Returned'; value: M | { tag: 'Ok'; value: M } | { tag: 'Error'; value: E } }
	| ComputeUnreturned;

/** Runs one step on the open machine and bumps the version when it returns. Throws unless Open. */
export type Step<M> = <R>(run: (machine: M) => R) => R;

/**
 * What `useMachine` returns: a new object each time the machine changes.
 *
 * - `Opening`: before the first commit; the machine opens when the component subscribes.
 * - `Open`: the machine holds its state. `version` starts at 1 and counts returned steps.
 * - `Unopened`: the open produced no machine. `failure` is its outcome, or the open's own
 *   `{tag: 'Error'}` value.
 * - `Retired`: a step failed, or a run stop or engine fault ended a call. `failure` is what that
 *   step returned or threw. The machine is gone; no view of it is offered.
 */
export type MachineSnapshot<M extends MachineLike, E = never> =
	| { readonly tag: 'Opening'; readonly version: 0; readonly step: Step<M> }
	| { readonly tag: 'Open'; readonly machine: M; readonly version: number; readonly step: Step<M> }
	| {
			readonly tag: 'Unopened';
			readonly failure: ComputeUnreturned | { tag: 'Error'; value: E };
			readonly version: 0;
			readonly step: Step<M>;
	  }
	| { readonly tag: 'Retired'; readonly failure: unknown; readonly version: number; readonly step: Step<M> };

const notOpen: Step<never> = () => {
	throw new Error('the compute machine is not open');
};

const OPENING: MachineSnapshot<never, never> = Object.freeze({ tag: 'Opening', version: 0, step: notOpen });

/** Machines shared by key across components, like `useLive` subscriptions. */
const machines = new SharedCache(80);

/** Re-reads a machine that a view retired (a run stop or engine fault), keyed by the machine. */
const resyncs = new WeakMap<MachineLike, () => void>();

function opener<M extends MachineLike, E>(open: () => Opening<M, E>): Opener<MachineSnapshot<M, E>> {
	return (notify) => {
		const opened = open();
		const machine: M | undefined =
			opened.tag !== 'Returned'
				? undefined
				: 'tag' in opened.value
					? opened.value.tag === 'Ok'
						? opened.value.value
						: undefined
					: opened.value;
		if (!machine) {
			const failure = opened.tag === 'Returned' ? (opened.value as { tag: 'Error'; value: E }) : opened;
			return { snapshot: Object.freeze({ tag: 'Unopened', failure, version: 0, step: notOpen }), close: () => {} };
		}
		const resource: Resource<MachineSnapshot<M, E>> & { snapshot: MachineSnapshot<M, E> } = {
			snapshot: undefined as never,
			close: () => machine.close()
		};
		const settle = (failure: unknown) => {
			const version = resource.snapshot.version + 1;
			resource.snapshot = machine.retired
				? Object.freeze({ tag: 'Retired', failure, version, step: notOpen })
				: Object.freeze({ tag: 'Open', machine, version, step });
			notify();
		};
		const step: Step<M> = (run) => {
			if (resource.snapshot.tag !== 'Open') return notOpen(run);
			let outcome: unknown;
			try {
				const result = run(machine);
				outcome = result;
				return result;
			} catch (error) {
				outcome = error;
				throw error;
			} finally {
				settle(outcome);
			}
		};
		resyncs.set(machine, () => {
			if (resource.snapshot.tag === 'Open' && machine.retired) settle(undefined);
		});
		resource.snapshot = Object.freeze({ tag: 'Open', machine, version: 1, step });
		return resource;
	};
}

/**
 * A compute machine shared by every component that uses the same `key`. The first `open` given
 * for a key runs when the first of them mounts; the machine closes a short grace window after
 * the last one unmounts, so StrictMode's double mount does not reopen it.
 *
 * `open` calls a generated open: `() => compute.open.doc.restore(image, limits)`. Change the
 * state only through `snapshot.step(m => m.step.doc.apply(edit, limits))`, which bumps the
 * version every `useView` re-reads on.
 */
export function useMachine<M extends MachineLike, E = never>(
	key: string,
	open: () => Opening<M, E>
): MachineSnapshot<M, E> {
	const id = `machine:${key}`;
	// `open` is read once per key by design: a fresh closure each render must not reopen.
	// eslint-disable-next-line react-hooks/exhaustive-deps
	const subscribe = useCallback((listener: () => void) => machines.subscribe(id, opener(open), listener), [id]);
	const read = (): MachineSnapshot<M, E> => machines.snapshot<MachineSnapshot<M, E>>(id) ?? OPENING;
	return useSyncExternalStore(subscribe, read, read);
}

/**
 * Reads a view of an open machine. Runs `read` again when a step returns or a `deps` value
 * changes. Undefined unless the machine is Open, so a retired machine never shows a stale view.
 */
export function useView<M extends MachineLike, T>(
	snapshot: MachineSnapshot<M, unknown>,
	read: (machine: M) => T,
	deps: DependencyList
): T | undefined {
	return useMemo(
		() => {
			if (snapshot.tag !== 'Open' || snapshot.machine.retired) return undefined;
			const value = read(snapshot.machine);
			const machine = snapshot.machine;
			if (machine.retired) queueMicrotask(() => resyncs.get(machine)?.());
			return value;
		},
		// The snapshot is a new object for each version.
		// eslint-disable-next-line react-hooks/exhaustive-deps
		[snapshot, ...deps]
	);
}
