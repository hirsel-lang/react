import { useBoard } from '../desk/board';
import { cn } from '../lib/utils';
import { Skeleton } from './ui/surfaces';

export function KpiStrip() {
	const all = useBoard().incidents;
	let tiles: { key: string; label: string; value: number; note: string; alert: boolean }[] | undefined;
	if (all) {
		const open = all.filter((item) => item.status.tag !== 'Resolved');
		const critical = open.filter((item) => item.severity.tag === 'Sev1').length;
		tiles = [
			{ key: 'open', label: 'Open', value: open.length, note: `${all.length} on the desk`, alert: false },
			{ key: 'sev1', label: 'Open Sev 1', value: critical, note: critical ? 'Customer-facing' : 'None burning', alert: critical > 0 },
			{
				key: 'unassigned',
				label: 'Unassigned',
				value: open.filter((item) => item.assignee === '').length,
				note: 'Open, no owner',
				alert: false
			},
			{ key: 'resolved', label: 'Resolved', value: all.length - open.length, note: 'Closed out', alert: false }
		];
	}
	return (
		<section aria-label="Desk summary" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
			{tiles
				? tiles.map((tile) => (
						<div
							key={tile.key}
							className={cn(
								'relative overflow-hidden rounded-xl border bg-card px-4 py-3.5',
								tile.alert && 'border-sev1/35 bg-[color-mix(in_oklch,var(--card),var(--sev1)_6%)]'
							)}
							data-testid={`kpi-${tile.key}`}
						>
							<p className="text-[11px] font-medium tracking-[0.08em] text-muted-foreground uppercase">{tile.label}</p>
							<p className={cn('mt-1 font-serif text-4xl leading-none font-semibold tabular-nums', tile.alert && 'text-sev1')} data-testid="kpi-value">
								{tile.value}
							</p>
							<p className="mt-1.5 truncate text-xs text-muted-foreground">{tile.note}</p>
						</div>
					))
				: [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[94px] rounded-xl" />)}
		</section>
	);
}
