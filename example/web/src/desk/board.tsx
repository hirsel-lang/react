// The live desk for one signed-in operator: the board query, the activity feed, the
// presence room and every write, all over the operator's own Place connection.
import { readyOr, useAction, useEventFeed, useLive, usePlace, usePresence } from '@hirsel/react';
import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react';
import type { Draft as Preview } from '#sdk/client.js';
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

const handleOf = (sub: BoardSub) => sub;

function useBoardState(role: Role) {
	const place = usePlace<DeskPlace['client'], Api>();
	const api = place.api;

	const open = (changed: () => void, ended: Parameters<Api['subscribeDecoded']['incidents']['board']>[2]) =>
		api.subscribeDecoded.incidents.board(undefined, () => changed(), ended);
	const incidents = useLive('board', open, selectIncidents);
	// The handle never changes while the subscription is open, so this never re-renders.
	const handle = useLive('board', open, handleOf);

	const feed = useEventFeed<Activity>(
		'activity',
		(handlers) => api.subscribeDecoded.activity.stream({ tag: role === 'Admin' ? 'All' : 'Public' }, handlers),
		60
	);
	const room = usePresence<PresenceState, Nudge>('desk', (handlers) => api.room.desk.presence(undefined, handlers));

	const viewers: readonly Viewer[] = useMemo(
		() =>
			Array.from(room.peers, ([peer, { caller, state }]) => {
				const { role, name } = whoIs(caller.subject);
				const viewing = state && state.viewing !== 0n ? state.viewing : undefined;
				return { peer, name, role, viewing, self: peer === room.self };
			}).sort((a, b) => Number(b.self) - Number(a.self) || a.name.localeCompare(b.name)),
		[room.peers, room.self]
	);

	const create = useAction(api.call.incidents.create);
	const edit = useAction(api.call.incidents.edit);
	const triage = useAction(api.call.incidents.triage);
	const remove = useAction(api.call.incidents.remove);
	const seed = useAction(api.call.incidents.seed);

	/**
	 * An optimistic recipe: shows `update` applied to each listed row at once. The SDK drops
	 * the preview when the Place answers, so a refusal restores the Place's own rows.
	 */
	const preview = useCallback(
		(ids: readonly bigint[], update: (row: IncidentRow) => IncidentRow | null) => (draft: Preview) => {
			if (!handle) return;
			// An incident lives in exactly one of the two slots; each is spelled out so the
			// generated row type for that slot checks the write.
			for (const id of ids) {
				const shown = draft.get(handle, 'incidents', id);
				if (shown?.value.tag === 'Some') {
					const next = update(shown.value.value);
					if (next === null) draft.delete(handle, 'incidents', id);
					else draft.put(handle, 'incidents', id, { ...shown, value: { tag: 'Some', value: next } });
				}
				const hidden = draft.get(handle, 'restricted', id);
				if (hidden?.value.tag === 'Some') {
					const next = update(hidden.value.value);
					if (next === null) draft.delete(handle, 'restricted', id);
					else draft.put(handle, 'restricted', id, { ...hidden, value: { tag: 'Some', value: next } });
				}
			}
		},
		[handle]
	);

	const runTriage = triage.run;
	const change = useCallback(
		(ids: readonly bigint[], change: Change) => {
			const update = (row: IncidentRow): IncidentRow => {
				switch (change.tag) {
					case 'MoveTo':
						return { ...row, status: change.value };
					case 'Rate':
						return { ...row, severity: change.value };
					case 'AssignTo':
						return { ...row, assignee: change.value };
				}
			};
			return runTriage({ ids: [...ids], change }, { optimistic: preview(ids, update) });
		},
		[runTriage, preview]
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
			discard: (ids: readonly bigint[]) => runRemove({ ids: [...ids] }, { optimistic: preview(ids, () => null) }),
			open: (draft: Draft) => runCreate(draft),
			save: (args: EditArgs) => runEdit(args)
		}),
		[setRoom, change, runRemove, runCreate, runEdit, preview]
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
