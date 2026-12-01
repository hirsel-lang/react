import { CircleCheck, CircleDashed, ScanSearch, ShieldCheck } from 'lucide-react';
import { statusLabel, type Status } from '../desk/model';
import { cn } from '../lib/utils';

const look = {
	Triage: { Icon: CircleDashed, tone: 'text-status-triage' },
	Investigating: { Icon: ScanSearch, tone: 'text-status-investigating' },
	Mitigated: { Icon: ShieldCheck, tone: 'text-status-mitigated' },
	Resolved: { Icon: CircleCheck, tone: 'text-status-resolved' }
} as const;

export function StatusBadge({ status, className }: { status: Status['tag']; className?: string }) {
	const { Icon, tone } = look[status];
	return (
		<span className={cn('inline-flex items-center gap-1.5 text-sm', className)} data-status={status}>
			<Icon className={cn('size-4 shrink-0', tone)} aria-hidden="true" />
			<span>{statusLabel[status]}</span>
		</span>
	);
}
