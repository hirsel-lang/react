// What a triage or a removal shows on the board before the Place answers. The SDK runs each
// preview for every unsettled call of its entry and drops it when the Place answers, so a
// refusal restores the Place's own rows.
import type { Live, Projection } from '#client/signals.js';
import type { Api } from './place';
import type { Change, IncidentRow, TriageArgs } from './model';

function changed(row: IncidentRow, change: Change): IncidentRow {
	switch (change.tag) {
		case 'MoveTo':
			return { ...row, status: change.value };
		case 'Rate':
			return { ...row, severity: change.value };
		case 'AssignTo':
			return { ...row, assignee: change.value };
	}
}

export function previews(api: Api) {
	// Shows `update` applied to each listed row of the board. An incident lives in exactly one of
	// the two slots; each is spelled out so the generated row type for that slot checks the write.
	const apply = (
		projection: Projection,
		live: Live,
		ids: readonly bigint[],
		update: (row: IncidentRow) => IncidentRow | null
	) => {
		const board = live(api.subscribeDecoded.modules.incidents.entries.board(undefined));
		for (const id of ids) {
			const open = projection.get(board, 'incidents', id);
			if (open?.value.tag === 'Some') {
				const next = update(open.value.value);
				if (next === null) projection.delete(board, 'incidents', id);
				else projection.put(board, 'incidents', id, { ...open, value: { tag: 'Some', value: next } });
			}
			const hidden = projection.get(board, 'restricted', id);
			if (hidden?.value.tag === 'Some') {
				const next = update(hidden.value.value);
				if (next === null) projection.delete(board, 'restricted', id);
				else projection.put(board, 'restricted', id, { ...hidden, value: { tag: 'Some', value: next } });
			}
		}
	};
	return {
		'incidents/triage': (args: TriageArgs, projection: Projection, live: Live) =>
			apply(projection, live, args.ids, (row) => changed(row, args.change)),
		'incidents/remove': (args: { ids: readonly bigint[] }, projection: Projection, live: Live) =>
			apply(projection, live, args.ids, () => null)
	};
}
