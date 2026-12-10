// Private notes on one incident, held in a compute machine in this tab. Adding or removing a
// line is one step; the list is one view, re-read after each step.
import { useMachine, useView } from '@hirsel/react';
import { X } from 'lucide-react';
import { use, useState, type FormEvent } from 'react';
import { NOTE_LIMITS, NOTE_WINDOW, notesCompute } from '../desk/notes';
import { Button } from './ui/button';
import { Input } from './ui/fields';

export function IncidentNotes({ id }: { id: bigint }) {
	const compute = use(notesCompute);
	const doc = useMachine(`notes:${id}`, () => compute.open.modules.notes.entries.open([], NOTE_LIMITS));
	const lines = useView(doc, (m) => m.view.modules.notes.entries.window(0n, NOTE_WINDOW, NOTE_LIMITS), []);
	const [draft, setDraft] = useState('');

	if (doc.tag === 'Unopened' || doc.tag === 'Retired') {
		return <p className="text-sm text-destructive" data-testid="notes-error">These notes stopped working. Reopen the incident to start again.</p>;
	}
	const shown = lines?.tag === 'Returned' ? lines.value : [];

	function add(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const text = draft.trim();
		if (!text) return;
		const at = BigInt(shown.length);
		const done = doc.step((m) => m.step.modules.notes.entries.apply({ tag: 'Insert', values: [at, text] }, NOTE_LIMITS));
		if (done.tag === 'Returned' && done.value.tag === 'Ok') setDraft('');
	}

	return (
		<div className="grid gap-2" data-testid="incident-notes">
			{shown.length > 0 ? (
				<ol className="grid gap-1 text-sm">
					{shown.map((line, index) => (
						<li key={`${index}:${line}`} className="group flex items-start gap-2" data-testid="note">
							<span className="min-w-0 flex-1 leading-relaxed break-words">{line}</span>
							<Button
								size="icon"
								variant="ghost"
								className="size-6 opacity-60 group-hover:opacity-100"
								aria-label={`Remove note ${index + 1}`}
								onClick={() => doc.step((m) => m.step.modules.notes.entries.apply({ tag: 'Remove', value: BigInt(index) }, NOTE_LIMITS))}
							>
								<X className="size-3.5" />
							</Button>
						</li>
					))}
				</ol>
			) : (
				<p className="text-sm text-muted-foreground italic">No notes yet. Only this tab sees them.</p>
			)}
			<form className="flex min-w-0 gap-2" onSubmit={add}>
				<Input
					value={draft}
					onChange={(event) => setDraft(event.target.value)}
					placeholder="Add a note"
					className="h-8 min-w-0 flex-1"
					aria-label="New note"
					data-testid="note-input"
				/>
				<Button type="submit" size="sm" variant="secondary" disabled={!draft.trim()}>
					Add
				</Button>
			</form>
		</div>
	);
}
