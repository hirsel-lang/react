// The status control. A move shows at once (an optimistic preview through the SDK) and the
// Place's answer settles it: a refusal — a Viewer's write, or a backwards move — rolls the row
// back to the Place's own value and says why.
import { ChevronDown, Lock } from 'lucide-react';
import { useBoard } from '../desk/board';
import { STATUSES, statusLabel, type Incident, type Status } from '../desk/model';
import { report } from '../desk/notify';
import { cn } from '../lib/utils';
import { StatusBadge } from './StatusBadge';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger
} from './ui/menus';

export function StatusMenu({ incident, className }: { incident: Incident; className?: string }) {
	const board = useBoard();

	async function move(status: Status['tag']) {
		if (status === incident.status.tag) return;
		report(await board.move([incident.id], status), `#${incident.id} moved to ${statusLabel[status]}.`);
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				className={cn(
					'group/status -mx-2 inline-flex h-8 items-center gap-1 rounded-md px-2 transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none data-[state=open]:bg-muted',
					className
				)}
				aria-label={`Status of #${incident.id}: ${statusLabel[incident.status.tag]}. Change status`}
				data-testid="status-trigger"
				onClick={(event) => event.stopPropagation()}
			>
				<StatusBadge status={incident.status.tag} />
				<ChevronDown className="size-3.5 text-muted-foreground opacity-0 transition-opacity group-hover/status:opacity-100 group-data-[state=open]/status:opacity-100" />
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start" className="w-52">
				<DropdownMenuGroup>
					<DropdownMenuLabel>Move #{incident.id.toString()} to</DropdownMenuLabel>
					{board.role === 'Viewer' && (
						<p className="flex items-start gap-1.5 px-2 pb-1.5 text-xs text-muted-foreground">
							<Lock className="mt-0.5 size-3 shrink-0" />
							Viewers are read-only. The Place will refuse this.
						</p>
					)}
					<DropdownMenuRadioGroup value={incident.status.tag} onValueChange={(value) => void move(value as Status['tag'])}>
						{STATUSES.map((status) => (
							<DropdownMenuRadioItem key={status} value={status} data-testid={`move-${status}`}>
								<StatusBadge status={status} />
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
