import { Eye } from 'lucide-react';
import { useBoard } from '../desk/board';
import { PeerAvatar } from './PeerAvatar';

export function RowViewers({ id }: { id: bigint }) {
	const here = useBoard().viewers.filter((viewer) => !viewer.self && viewer.viewing === id);
	if (!here.length) return null;
	const names = here.map((viewer) => viewer.name).join(', ');
	return (
		<span
			className="inline-flex items-center gap-1 rounded-full bg-accent py-0.5 pr-1 pl-1.5 text-[11px] text-accent-foreground"
			data-testid="row-viewers"
			title={`Viewing now: ${names}`}
		>
			<Eye className="size-3" aria-hidden="true" />
			<span className="flex">
				{here.slice(0, 3).map((viewer) => (
					<PeerAvatar key={viewer.peer} name={viewer.name} size="sm" className="-ml-1 ring-accent first:ml-0" />
				))}
			</span>
			<span className="sr-only">Viewing now: {names}</span>
		</span>
	);
}
