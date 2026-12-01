import { useBoard } from '../desk/board';
import { PeerAvatar } from './PeerAvatar';
import { Tooltip, TooltipContent, TooltipTrigger } from './ui/menus';

export function PresenceStack() {
	const { viewers } = useBoard();
	const shown = viewers.slice(0, 5);
	const extra = viewers.length - shown.length;
	return (
		<div className="flex items-center" data-testid="presence" aria-label={`${viewers.length} people on the desk`}>
			{shown.map((viewer) => (
				<Tooltip key={viewer.peer}>
					<TooltipTrigger
						className="-ml-1.5 rounded-full first:ml-0 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
						data-testid="peer"
						data-name={viewer.name}
						data-viewing={viewer.viewing?.toString() ?? ''}
					>
						<PeerAvatar name={viewer.name} />
						<span className="sr-only">{viewer.name}</span>
					</TooltipTrigger>
					<TooltipContent side="bottom">
						<p className="font-medium">
							{viewer.name}
							{viewer.self ? ' (you)' : ''}
						</p>
						<p className="text-xs opacity-80">
							{viewer.role ?? 'Guest'} · {viewer.viewing ? `viewing incident #${viewer.viewing}` : 'on the board'}
						</p>
					</TooltipContent>
				</Tooltip>
			))}
			{extra > 0 && (
				<span className="-ml-1.5 inline-flex size-7 items-center justify-center rounded-full bg-muted text-[11px] font-medium ring-2 ring-background">
					+{extra}
				</span>
			)}
		</div>
	);
}
