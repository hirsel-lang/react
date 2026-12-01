import { useBoard } from '../desk/board';
import type { Incident } from '../desk/model';
import { report } from '../desk/notify';
import { Button } from './ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/overlay';

export function ConfirmRemove({
	open,
	onOpenChange,
	incidents,
	onRemoved
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	incidents: readonly Incident[];
	onRemoved?: () => void;
}) {
	const board = useBoard();
	const label = incidents.length === 1 ? `#${incidents[0]?.id}` : `${incidents.length} incidents`;

	async function confirm() {
		const ids = incidents.map((item) => item.id);
		onOpenChange(false);
		// The rows leave the board at once; a refusal puts them back.
		if (report(await board.discard(ids), `Removed ${label}.`)) onRemoved?.();
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle className="font-serif text-xl">Remove {label}?</DialogTitle>
					<DialogDescription>This deletes the record for everyone. The activity feed keeps a line saying it happened.</DialogDescription>
				</DialogHeader>
				<ul className="max-h-40 overflow-auto rounded-lg border bg-muted/40 px-3 py-2 text-sm">
					{incidents.map((item) => (
						<li key={item.id.toString()} className="truncate py-0.5">
							<span className="font-mono text-xs text-muted-foreground">#{item.id.toString()}</span> {item.title}
						</li>
					))}
				</ul>
				<DialogFooter>
					<Button variant="ghost" onClick={() => onOpenChange(false)}>
						Keep
					</Button>
					<Button variant="destructive" onClick={() => void confirm()} data-testid="confirm-remove">
						Remove
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
