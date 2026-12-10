// The live desk for one signed-in operator: the board query, the activity feed, the
// presence room and every write, all over the operator's own Place connection.
import { readyOr, useAction, useEventFeed, useLive, usePlace, usePresence } from '@hirsel/react';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import type { Api, DeskPlace } from './place';
import {
	whoIs,
	type Activity,
	type BoardRow,
	type BoardSub,
	type Change,
	type Draft,
	type EditArgs,
	type Incident,
	type IncidentRow,
	type Nudge,
	type PresenceState,
	type Role,
	type Severity,
	type Status
} from './model';

export interface Viewer {
	readonly peer: number;
	readonly name: string;
	readonly role: Role | undefined;
	readonly viewing: bigint | undefined;
	readonly self: boolean;
}

type AnyRow = Pick<BoardRow, 'key'> & { readonly value: { tag: 'None' } | { tag: 'Some'; value: IncidentRow } };

function incident(row: AnyRow, restricted: boolean): Incident | undefined {
	if (row.value.tag !== 'Some') return undefined;
	return { ...row.value.value, id: row.key, restricted };
}

/** Every incident this operator may see, newest first; undefined until the first image. */
function selectIncidents(sub: BoardSub): readonly Incident[] | undefined {
	const open = readyOr(sub.rows('incidents'), undefined);
	if (!open) return undefined;
	const hidden = readyOr(sub.rows('restricted'), []);
	const all: Incident[] = [];
	for (const row of open) {
		const item = incident(row, false);
		if (item) all.push(item);
	}
	for (const row of hidden) {
		const item = incident(row, true);
		if (item) all.push(item);
	}
	return all.sort((a, b) => (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
}


function useBoardState(role: Role) {
	const place = usePlace<DeskPlace['client'], Api>();
	const api = place.api;

	const open = () => api.subscribeDecoded.modules.incidents.entries.board(undefined);
	const incidents = useLive('board', open, selectIncidents);

	const feed = useEventFeed<Activity>(
		'activity',
		() => api.subscribeDecoded.modules.activity.entries.stream({ tag: role === 'Admin' ? 'All' : 'Public' }),
		60
	);
	const room = usePresence<PresenceState, Nudge>('desk', (handlers) => api.room.modules.desk.entries.presence(undefined, handlers));

	const viewers: readonly Viewer[] = useMemo(
		() =>
			Array.from(room.peers, ([peer, { caller, state }]) => {
				const { role, name } = whoIs(caller.subject);
				const viewing = state && state.viewing !== 0n ? state.viewing : undefined;
				return { peer, name, role, viewing, self: peer === room.self };
			}).sort((a, b) => Number(b.self) - Number(a.self) || a.name.localeCompare(b.name)),
		[room.peers, room.self]
	);

	const create = useAction(api.call.modules.incidents.entries.create);
	const edit = useAction(api.call.modules.incidents.entries.edit);
	const triage = useAction(api.call.modules.incidents.entries.triage);
	const remove = useAction(api.call.modules.incidents.entries.remove);
	const seed = useAction(api.call.modules.incidents.entries.seed);

	// A triage or removal shows on the board at once through the previews in `previews.ts`.
	const runTriage = triage.run;
	const change = useCallback(
		(ids: readonly bigint[], change: Change) => runTriage({ ids: [...ids], change }),
		[runTriage]
	);

	const runRemove = remove.run;
	const runCreate = create.run;
	const runEdit = edit.run;
	const setRoom = room.set;

	const actions = useMemo(
		() => ({
			/** Announces which incident this tab is looking at (undefined: the board). */
			look: (id: bigint | undefined) => setRoom({ viewing: id ?? 0n }),
			move: (ids: readonly bigint[], status: Status['tag']) => change(ids, { tag: 'MoveTo', value: { tag: status } }),
			rate: (ids: readonly bigint[], severity: Severity['tag']) => change(ids, { tag: 'Rate', value: { tag: severity } }),
			assign: (ids: readonly bigint[], who: string) => change(ids, { tag: 'AssignTo', value: who }),
			discard: (ids: readonly bigint[]) => runRemove({ ids: [...ids] }),
			open: (draft: Draft) => runCreate(draft),
			save: (args: EditArgs) => runEdit(args)
		}),
		[setRoom, change, runRemove, runCreate, runEdit]
	);

	return {
		place,
		role,
		incidents,
		feed,
		viewers,
		busy: { create: create.busy, edit: edit.busy, triage: triage.busy, remove: remove.busy },
		seed,
		find: (id: bigint) => incidents?.find((item) => item.id === id),
		...actions
	};
}

export type Board = ReturnType<typeof useBoardState>;

const BoardContext = createContext<Board | null>(null);

/** Opens the operator's desk and shares it with every component below. */
export function BoardProvider({ role, children }: { role: Role; children: ReactNode }) {
	const board = useBoardState(role);
	return <BoardContext value={board}>{children}</BoardContext>;
}

export function useBoard(): Board {
	const board = useContext(BoardContext);
	if (!board) throw new Error('useBoard needs a <BoardProvider> above it');
	return board;
}
