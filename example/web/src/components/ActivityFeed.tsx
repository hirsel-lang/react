// The live activity feed. Feeds deliver as things happen and are never replayed, so after a
// reconnect the list marks a gap instead of pretending it is complete.
import { Unplug } from 'lucide-react';
import { useBoard } from '../desk/board';
import { ago, severityLabel, statusLabel, type Activity } from '../desk/model';
import { useNow } from '../desk/now';
import { Link } from '../lib/router';
import { cn } from '../lib/utils';
import { PeerAvatar } from './PeerAvatar';
import { ScrollArea } from './ui/surfaces';

function verb(entry: Activity): string {
	switch (entry.action.tag) {
		case 'Opened':
			return 'opened';
		case 'Edited':
			return 'edited';
		case 'Moved':
			return `moved to ${statusLabel[entry.action.value.tag]}`;
		case 'Rated':
			return `rated ${severityLabel[entry.action.value.tag]}`;
		case 'Assigned':
			return entry.action.value ? `assigned to ${entry.action.value}` : 'unassigned';
		case 'Removed':
			return 'removed';
	}
}

export function ActivityFeed({ className }: { className?: string }) {
	const board = useBoard();
	const now = useNow();
	const entries = board.feed.entries;
	return (
		<section className={cn('flex min-h-0 flex-col rounded-xl border bg-card', className)} aria-labelledby="activity-heading">
			<header className="flex items-center justify-between gap-2 border-b px-4 py-3">
				<h2 id="activity-heading" className="text-base font-semibold">
					Activity
				</h2>
				<span className="text-xs text-muted-foreground">{board.role === 'Admin' ? 'All incidents' : 'Public incidents'}</span>
			</header>
			<ScrollArea className="min-h-0 flex-1">
				<ol className="px-4 py-2" data-testid="feed" aria-live="polite">
					{entries.length === 0 && (
						<li className="py-8 text-center text-sm text-muted-foreground">Changes appear here the moment they commit.</li>
					)}
					{entries.map((entry) => {
						if (entry.kind === 'gap') {
							return (
								<li key={entry.key} className="my-2 flex items-center gap-2 text-xs text-muted-foreground" data-testid="feed-gap">
									<span className="h-px flex-1 border-t border-dashed" />
									<Unplug className="size-3.5" />
									Reconnected · changes while offline aren’t listed
									<span className="h-px flex-1 border-t border-dashed" />
								</li>
							);
						}
						const item = entry.payload;
						return (
							<li
								key={entry.key}
								className="flex gap-3 border-b border-paper-line py-2.5 last:border-0"
								data-testid="feed-entry"
								data-version={entry.version.toString()}
								data-order={entry.order}
								data-id={item.id.toString()}
							>
								<PeerAvatar name={item.actor} size="sm" className="mt-0.5" />
								<p className="min-w-0 flex-1 text-sm leading-snug">
									<span className="font-medium">{item.actor}</span> <span className="text-muted-foreground">{verb(item)}</span>{' '}
									{item.action.tag === 'Removed' ? (
										<span className="text-muted-foreground line-through">
											#{item.id.toString()} {item.title}
										</span>
									) : (
										<Link href={`/incidents/${item.id}`} className="underline-offset-2 hover:underline">
											<span className="font-mono text-xs text-muted-foreground">#{item.id.toString()}</span> {item.title}
										</Link>
									)}
									<span className="mt-0.5 block text-xs text-muted-foreground">{ago(item.at_ms, now)}</span>
								</p>
							</li>
						);
					})}
				</ol>
			</ScrollArea>
		</section>
	);
}
