import { act, render } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useMachine, useView, type MachineSnapshot } from '../src/machine.js';

const GRACE = 80;

// A stand-in for a generated compute machine: a list of lines held between calls, with the
// generated surface's `step`/`view` namespaces, `retired` and `close()`.
function lines(initial: string[]) {
	let held: string[] | undefined = [...initial];
	let retired = false;
	const live = () => {
		if (!held || retired) throw new Error('closed or retired');
		return held;
	};
	return {
		step: {
			notes: {
				append: (text: string) => {
					live().push(text);
					return { tag: 'Returned' as const, value: BigInt(live().length) };
				},
				fail: () => {
					retired = true;
					return { tag: 'Failed' as const, causes: [{ kind: 'Division', site: 1 }] };
				},
				stop: (reason: 'HostMemory' | 'Null') => {
					retired = true;
					return { tag: 'Stopped' as const, reason };
				}
			}
		},
		view: {
			notes: { window: (from: number, count: number) => ({ tag: 'Returned' as const, value: live().slice(from, from + count) }) }
		},
		get retired() {
			return retired;
		},
		get closed() {
			return held === undefined;
		},
		close: () => void (held = undefined)
	};
}
type Lines = ReturnType<typeof lines>;

function opener() {
	const opened: Lines[] = [];
	const open = () => {
		const machine = lines(['first']);
		opened.push(machine);
		return { tag: 'Returned' as const, value: machine };
	};
	return { opened, open };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('useMachine and useView', () => {
	it('render the view the machine itself gives after the same steps, and open once under StrictMode', () => {
		const { opened, open } = opener();
		let doc: MachineSnapshot<Lines> | undefined;
		const shown: string[][] = [];
		function Notes({ from }: { from: number }) {
			doc = useMachine('notes:law', open);
			const win = useView(doc, (m) => m.view.notes.window(from, 3), [from]);
			if (win?.tag === 'Returned') shown.push(win.value);
			return null;
		}
		let setFrom: (n: number) => void = () => {};
		function Root() {
			const [from, set] = useState(0);
			setFrom = set;
			return <Notes from={from} />;
		}
		const view = render(<StrictMode><Root /></StrictMode>);
		expect(opened.length).toBe(1);

		const twin = lines(['first']);
		for (const text of ['a', 'b', 'c', 'd']) {
			act(() => void doc!.step((m) => m.step.notes.append(text)));
			twin.step.notes.append(text);
			expect(shown.at(-1)).toEqual(twin.view.notes.window(0, 3).value);
		}
		act(() => setFrom(2));
		expect(shown.at(-1)).toEqual(twin.view.notes.window(2, 3).value);
		expect(doc!.version).toBe(5);
		view.unmount();
	});

	it('close the machine after the last user unmounts, reuse it inside the grace window, and surface a retire', () => {
		const { opened, open } = opener();
		let doc: MachineSnapshot<Lines> | undefined;
		function User() {
			doc = useMachine('notes:close', open);
			useView(doc, (m) => m.view.notes.window(0, 1), []);
			return null;
		}
		const first = render(<User />);
		first.unmount();
		act(() => vi.advanceTimersByTime(GRACE / 2));
		const second = render(<User />);
		act(() => vi.advanceTimersByTime(GRACE * 2));
		expect(opened.length).toBe(1);
		expect(opened[0]!.closed).toBe(false);

		act(() => void doc!.step((m) => m.step.notes.fail()));
		expect(doc!.tag).toBe('Retired');
		expect(() => doc!.step((m) => m.step.notes.append('late'))).toThrow();

		second.unmount();
		act(() => vi.advanceTimersByTime(GRACE));
		expect(opened[0]!.closed).toBe(true);
		render(<User />);
		expect(opened.length).toBe(2);
	});

	it('surface Stopped outcomes (HostMemory and Null) on open and step', () => {
		for (const reason of ['HostMemory', 'Null'] as const) {
			let unopened: MachineSnapshot<Lines> | undefined;
			function UnopenedUser() {
				unopened = useMachine(`notes:unopened:${reason}`, () => ({ tag: 'Stopped' as const, reason }));
				return null;
			}
			const u = render(<UnopenedUser />);
			expect(unopened!.tag).toBe('Unopened');
			if (unopened!.tag === 'Unopened') {
				expect(unopened!.failure).toEqual({ tag: 'Stopped', reason });
			}
			u.unmount();

			const { open } = opener();
			let doc: MachineSnapshot<Lines> | undefined;
			function StepUser() {
				doc = useMachine(`notes:stopped:${reason}`, open);
				return null;
			}
			const s = render(<StepUser />);
			act(() => void doc!.step((m) => m.step.notes.stop(reason)));
			expect(doc!.tag).toBe('Retired');
			if (doc!.tag === 'Retired') {
				expect(doc!.failure).toEqual({ tag: 'Stopped', reason });
			}
			s.unmount();
		}
	});
});
