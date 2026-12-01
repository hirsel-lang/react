// The board: views, search, sorting, selection and bulk triage over the live incident list.
import { ArrowDown, ArrowUp, ArrowUpDown, Inbox, Lock, Plus, Search, Trash2, X } from 'lucide-react';
import { useState, type MouseEvent, type ReactNode } from 'react';
import { useBoard } from '../desk/board';
import { ago, SEVERITIES, severityLabel, STATUSES, statusLabel, type Incident } from '../desk/model';
import { report } from '../desk/notify';
import { useNow } from '../desk/now';
import { Link, navigate } from '../lib/router';
import { cn } from '../lib/utils';
import { ConfirmRemove } from './ConfirmRemove';
import { IncidentDialog } from './IncidentDialog';
import { RowViewers } from './RowViewers';
import { SeverityBadge } from './SeverityBadge';
import { StatusBadge } from './StatusBadge';
import { StatusMenu } from './StatusMenu';
import { Button } from './ui/button';
import { Checkbox, Input } from './ui/fields';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from './ui/menus';
import { Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Tabs, TabsList, TabsTrigger } from './ui/surfaces';

type View = 'open' | 'all' | 'resolved';
type Column = 'id' | 'title' | 'severity' | 'status' | 'assignee' | 'updated';
interface Sorting {
	readonly column: Column;
	readonly desc: boolean;
}

const COLUMNS: readonly { id: Column; label: string }[] = [
	{ id: 'id', label: '#' },
	{ id: 'title', label: 'Incident' },
	{ id: 'severity', label: 'Severity' },
	{ id: 'status', label: 'Status' },
	{ id: 'assignee', label: 'Owner' },
	{ id: 'updated', label: 'Updated' }
];

const compare: Record<Column, (a: Incident, b: Incident) => number> = {
	id: (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
	title: (a, b) => a.title.localeCompare(b.title),
	severity: (a, b) => SEVERITIES.indexOf(a.severity.tag) - SEVERITIES.indexOf(b.severity.tag),
	status: (a, b) => STATUSES.indexOf(a.status.tag) - STATUSES.indexOf(b.status.tag),
	assignee: (a, b) => a.assignee.localeCompare(b.assignee),
	updated: (a, b) => Number(a.updated_ms - b.updated_ms)
};

const narrow: Record<string, string> = {
	select: 'w-10',
	id: 'hidden w-14 md:table-cell',
	severity: 'hidden w-28 md:table-cell',
	status: 'w-40',
	assignee: 'hidden w-36 lg:table-cell',
	updated: 'hidden w-32 xl:table-cell'
};

const dot: Record<Incident['severity']['tag'], string> = { Sev1: 'bg-sev1', Sev2: 'bg-sev2', Sev3: 'bg-sev3', Sev4: 'bg-sev4' };

export function IncidentTable() {
	const board = useBoard();
	const now = useNow();
	const admin = board.role === 'Admin';
	const all = board.incidents ?? [];

	const [view, setView] = useState<View>('open');
	const [query, setQuery] = useState('');
	const [sorting, setSorting] = useState<Sorting | null>(null);
	const [picked, setPicked] = useState<ReadonlySet<bigint>>(new Set());
	const [creating, setCreating] = useState(false);
	const [removing, setRemoving] = useState(false);

	const needle = query.trim().toLowerCase();
	const shown = all.filter((item) => {
		if (view === 'open' && item.status.tag === 'Resolved') return false;
		if (view === 'resolved' && item.status.tag !== 'Resolved') return false;
		if (!needle) return true;
		return (
			`#${item.id}`.includes(needle) ||
			item.title.toLowerCase().includes(needle) ||
			item.service.toLowerCase().includes(needle) ||
			item.assignee.toLowerCase().includes(needle)
		);
	});
	if (sorting) {
		const by = compare[sorting.column];
		shown.sort((a, b) => (sorting.desc ? -by(a, b) : by(a, b)));
	}
	const resolved = all.filter((item) => item.status.tag === 'Resolved').length;
	const counts = { open: all.length - resolved, all: all.length, resolved };

	// Selection follows the rows: an incident that leaves the board leaves the selection.
	const selected = all.filter((item) => picked.has(item.id));
	const ids = () => selected.map((item) => item.id);
	const shownPicked = shown.filter((item) => picked.has(item.id)).length;
	const allShown = shown.length > 0 && shownPicked === shown.length;

	function toggle(id: bigint, on: boolean) {
		setPicked((current) => {
			const next = new Set(current);
			if (on) next.add(id);
			else next.delete(id);
			return next;
		});
	}

	function toggleShown(on: boolean) {
		setPicked(on ? new Set(shown.map((item) => item.id)) : new Set());
	}

	function openRow(event: MouseEvent, item: Incident) {
		const target = event.target as HTMLElement;
		// React bubbles clicks out of portals (an open status menu) through the row.
		if (!event.currentTarget.contains(target)) return;
		if (target.closest('button, a, input, [role="checkbox"], [role="menuitem"]')) return;
		navigate(`/incidents/${item.id}`);
	}

	async function bulk(run: ReturnType<typeof board.move>, done: string) {
		if (report(await run, done)) setPicked(new Set());
	}

	function sortable(column: Column, label: string): ReactNode {
		const sorted = sorting?.column === column ? (sorting.desc ? 'desc' : 'asc') : false;
		return (
			<button
				type="button"
				className="-ml-1.5 inline-flex items-center gap-1 rounded px-1.5 py-1 hover:bg-muted hover:text-foreground"
				onClick={() => setSorting({ column, desc: sorted === 'asc' })}
			>
				{label}
				{sorted === 'asc' ? <ArrowUp className="size-3" /> : sorted === 'desc' ? <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
			</button>
		);
	}

	const span = COLUMNS.length + (admin ? 1 : 0);

	return (
		<>
			<section className="rounded-xl border bg-card" aria-labelledby="board-heading">
				<div className="flex flex-wrap items-center gap-3 border-b px-4 py-3">
					<h2 id="board-heading" className="mr-auto text-lg font-semibold">
						Incidents
					</h2>
					<Tabs value={view} onValueChange={(value) => setView(value as View)}>
						<TabsList>
							<TabsTrigger value="open" data-testid="view-open">
								Open <span className="ml-1 tabular-nums opacity-60">{counts.open}</span>
							</TabsTrigger>
							<TabsTrigger value="resolved">
								Resolved <span className="ml-1 tabular-nums opacity-60">{counts.resolved}</span>
							</TabsTrigger>
							<TabsTrigger value="all" data-testid="view-all">
								All <span className="ml-1 tabular-nums opacity-60">{counts.all}</span>
							</TabsTrigger>
						</TabsList>
					</Tabs>
					<div className="relative order-last w-full sm:order-none sm:w-56">
						<Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
						<Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search incidents" className="pl-8" aria-label="Search incidents" type="search" />
					</div>
					{admin && (
						<Button onClick={() => setCreating(true)} data-testid="new-incident">
							<Plus /> New incident
						</Button>
					)}
				</div>

				{admin && selected.length > 0 && (
					<div className="flex flex-wrap items-center gap-2 border-b bg-accent/50 px-4 py-2 text-sm" data-testid="bulk-bar" role="toolbar" aria-label="Selected incidents">
						<span className="mr-1 font-medium tabular-nums">{selected.length} selected</span>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button variant="outline" size="sm" data-testid="bulk-move">
									Move to…
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="start">
								{STATUSES.map((status) => (
									<DropdownMenuItem
										key={status}
										onSelect={() => void bulk(board.move(ids(), status), `Moved ${selected.length} to ${statusLabel[status]}.`)}
										data-testid={`bulk-move-${status}`}
									>
										<StatusBadge status={status} />
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button variant="outline" size="sm">
									Severity…
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent align="start">
								{SEVERITIES.map((severity) => (
									<DropdownMenuItem key={severity} onSelect={() => void bulk(board.rate(ids(), severity), `Rated ${selected.length} ${severityLabel[severity]}.`)}>
										<SeverityBadge severity={severity} />
									</DropdownMenuItem>
								))}
							</DropdownMenuContent>
						</DropdownMenu>
						<Button variant="destructive" size="sm" onClick={() => setRemoving(true)} data-testid="bulk-remove">
							<Trash2 /> Remove
						</Button>
						<Button variant="ghost" size="sm" className="ml-auto" onClick={() => setPicked(new Set())}>
							<X /> Clear
						</Button>
					</div>
				)}

				<Table className="table-fixed" data-testid="incident-table">
					<TableHeader>
						<TableRow className="hover:bg-transparent">
							{admin && (
								<TableHead className={cn('text-xs font-medium text-muted-foreground', narrow.select)}>
									<Checkbox
										checked={allShown ? true : shownPicked > 0 ? 'indeterminate' : false}
										onCheckedChange={(value) => toggleShown(value === true)}
										aria-label="Select every incident shown"
									/>
								</TableHead>
							)}
							{COLUMNS.map((column) => (
								<TableHead key={column.id} className={cn('text-xs font-medium text-muted-foreground', narrow[column.id])}>
									{sortable(column.id, column.label)}
								</TableHead>
							))}
						</TableRow>
					</TableHeader>
					<TableBody>
						{board.incidents === undefined ? (
							[0, 1, 2, 3, 4].map((i) => (
								<TableRow key={i}>
									<TableCell colSpan={span}>
										<Skeleton className="h-9 w-full" />
									</TableCell>
								</TableRow>
							))
						) : shown.length === 0 ? (
							<TableRow className="hover:bg-transparent">
								<TableCell colSpan={span} className="py-14 text-center">
									<Inbox className="mx-auto mb-2 size-6 text-muted-foreground" />
									<p className="font-medium">{query ? 'Nothing matches that search.' : view === 'resolved' ? 'Nothing resolved yet.' : 'The desk is quiet.'}</p>
									<p className="text-sm text-muted-foreground">{admin ? 'Open an incident when something breaks.' : 'New incidents appear here as they are opened.'}</p>
								</TableCell>
							</TableRow>
						) : (
							shown.map((item) => {
								const cell = (column: string) => cn('py-2.5 align-top whitespace-normal', narrow[column]);
								return (
									<TableRow
										key={item.id.toString()}
										data-state={picked.has(item.id) ? 'selected' : undefined}
										data-testid="incident-row"
										data-id={item.id.toString()}
										className="cursor-pointer"
										onClick={(event) => openRow(event, item)}
									>
										{admin && (
											<TableCell className={cell('select')}>
												<Checkbox
													checked={picked.has(item.id)}
													onCheckedChange={(value) => toggle(item.id, value === true)}
													aria-label={`Select #${item.id}`}
													data-testid="row-select"
												/>
											</TableCell>
										)}
										<TableCell className={cell('id')}>
											<span className="font-mono text-xs text-muted-foreground">#{item.id.toString()}</span>
										</TableCell>
										<TableCell className={cell('title')}>
											<div className="flex min-w-0 items-start gap-2.5">
												<span className={cn('mt-1.5 size-2 shrink-0 rounded-full md:hidden', dot[item.severity.tag])} aria-hidden="true" />
												<div className="min-w-0 flex-1">
													<Link
														href={`/incidents/${item.id}`}
														className="line-clamp-2 font-medium underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none"
														data-testid="incident-link"
													>
														{item.title}
													</Link>
													<div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
														<span className="font-mono md:hidden">#{item.id.toString()}</span>
														<span className="font-mono">{item.service}</span>
														{item.restricted && (
															<span className="inline-flex items-center gap-1 text-primary" data-testid="restricted-badge">
																<Lock className="size-3" /> Restricted
															</span>
														)}
														<RowViewers id={item.id} />
													</div>
												</div>
											</div>
										</TableCell>
										<TableCell className={cell('severity')}>
											<SeverityBadge severity={item.severity.tag} />
										</TableCell>
										<TableCell className={cell('status')}>
											<StatusMenu incident={item} className="-my-1.5" />
										</TableCell>
										<TableCell className={cell('assignee')}>
											{item.assignee ? <span className="truncate text-sm">{item.assignee}</span> : <span className="text-sm text-muted-foreground italic">Unassigned</span>}
										</TableCell>
										<TableCell className={cell('updated')}>
											<span className="text-sm whitespace-nowrap text-muted-foreground tabular-nums">{ago(item.updated_ms, now)}</span>
										</TableCell>
									</TableRow>
								);
							})
						)}
					</TableBody>
				</Table>
			</section>

			<IncidentDialog open={creating} onOpenChange={setCreating} onSaved={(id) => navigate(`/incidents/${id}`)} />
			<ConfirmRemove open={removing} onOpenChange={setRemoving} incidents={selected} onRemoved={() => setPicked(new Set())} />
		</>
	);
}
