import type { ConnectionState } from '@hirsel/react';
import { cn } from '../lib/utils';

const LABEL: Partial<Record<ConnectionState, string>> = {
	Ready: 'Live',
	Connecting: 'Connecting',
	Backoff: 'Reconnecting',
	Behind: 'Replica behind',
	BookmarkReset: 'Bookmark reset required',
	Incompatible: 'Incompatible',
	Closed: 'Offline'
};

export function ConnectionStatus({ status }: { status: ConnectionState }) {
	const live = status === 'Ready';
	const waiting = status === 'Connecting' || status === 'Backoff';
	return (
		<span
			className="inline-flex h-7 items-center gap-2 rounded-full border bg-card px-2.5 text-xs font-medium"
			role="status"
			data-testid="connection"
			data-state={status}
			title={`Connection: ${status}`}
		>
			<span className="relative flex size-2">
				{live && (
					<span className="absolute inline-flex size-full animate-ping rounded-full bg-live opacity-50 motion-reduce:animate-none" />
				)}
				<span className={cn('relative inline-flex size-2 rounded-full', live ? 'bg-live' : waiting ? 'bg-sev2' : 'bg-destructive')} />
			</span>
			{LABEL[status] ?? 'Disconnected'}
		</span>
	);
}
