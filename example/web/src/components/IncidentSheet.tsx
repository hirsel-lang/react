// One incident, opened from the board or straight from `/incidents/<id>`. While it is open
// this tab tells the room which incident it is looking at.
import { Eye, Lock, Pencil, Trash2 } from 'lucide-react';
import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useBoard } from '../desk/board';
import { ago, SEVERITIES, severityHint, severityLabel, stamp, type Severity } from '../desk/model';
import { report } from '../desk/notify';
import { useNow } from '../desk/now';
import { ConfirmRemove } from './ConfirmRemove';
import { IncidentDialog } from './IncidentDialog';
import { IncidentNotes } from './IncidentNotes';
import { PeerAvatar } from './PeerAvatar';
import { SeverityBadge } from './SeverityBadge';
import { StatusMenu } from './StatusMenu';
import { Button } from './ui/button';
import { Input } from './ui/fields';
import { Select, SelectContent, SelectItem, SelectTrigger } from './ui/menus';
import { SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetRoot, SheetTitle } from './ui/overlay';
import { Separator, Skeleton } from './ui/surfaces';

export function IncidentSheet({ id, onClose }: { id: bigint; onClose: () => void }) {
	const board = useBoard();
	const now = useNow();
	const admin = board.role === 'Admin';
	const incident = board.find(id);
	const others = board.viewers.filter((viewer) => !viewer.self && viewer.viewing === id);

	const [editing, setEditing] = useState(false);
	const [removing, setRemoving] = useState(false);
	// The owner field follows the incident until someone starts typing in it.
	const [typed, setTyped] = useState<string | null>(null);
	const owner = typed ?? incident?.assignee ?? '';

	const look = board.look;
	useEffect(() => {
		look(id);
		return () => look(undefined);
	}, [look, id]);

	async function rate(severity: Severity['tag']) {
		if (!incident || severity === incident.severity.tag) return;
		report(await board.rate([id], severity), `#${id} is now ${severityLabel[severity]}.`);
	}

	async function assign(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!incident || owner.trim() === incident.assignee) return;
		const who = owner.trim();
		if (report(await board.assign([id], who), who ? `#${id} assigned to ${who}.` : `#${id} unassigned.`)) setTyped(null);
	}

	return (
		<>
			<SheetRoot open onOpenChange={(value) => !value && onClose()}>
				<SheetContent className="gap-0 overflow-y-auto sm:max-w-md" data-testid="incident-sheet" aria-describedby={undefined}>
					{incident ? (
						<>
							<SheetHeader className="gap-2 border-b px-6 pt-6 pb-5">
								<div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
									<span className="font-mono" data-testid="sheet-id">
										#{incident.id.toString()}
									</span>
									<span aria-hidden="true">·</span>
									<span className="font-mono">{incident.service}</span>
									{incident.restricted && (
										<span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary">
											<Lock className="size-3" /> Restricted
										</span>
									)}
								</div>
								<SheetTitle className="pr-8 font-serif text-2xl leading-tight" data-testid="sheet-title">
									{incident.title}
								</SheetTitle>
								<SheetDescription className="sr-only">Incident #{incident.id.toString()}</SheetDescription>
								{others.length > 0 && (
									<div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground" data-testid="viewing-now">
										<Eye className="size-3.5" />
										<span className="flex">
											{others.map((viewer) => (
												<PeerAvatar key={viewer.peer} name={viewer.name} size="sm" className="-ml-1 first:ml-0" />
											))}
										</span>
										<span>
											{others.map((viewer) => viewer.name).join(', ')} {others.length === 1 ? 'is' : 'are'} viewing this incident
										</span>
									</div>
								)}
							</SheetHeader>

							<div className="grid gap-6 px-6 py-5">
								<dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-3 text-sm sm:grid-cols-[6.5rem_minmax(0,1fr)]">
									<dt className="text-muted-foreground">Status</dt>
									<dd>
										<StatusMenu incident={incident} className="mx-0" />
									</dd>

									<dt className="text-muted-foreground">Severity</dt>
									<dd>
										{admin ? (
											<Select value={incident.severity.tag} onValueChange={(value) => void rate(value as Severity['tag'])}>
												<SelectTrigger size="sm" className="h-8 w-auto gap-2 border-transparent px-2 shadow-none hover:bg-muted" aria-label="Severity">
													<SeverityBadge severity={incident.severity.tag} />
												</SelectTrigger>
												<SelectContent>
													{SEVERITIES.map((option) => (
														<SelectItem key={option} value={option}>
															<SeverityBadge severity={option} />
															<span className="text-muted-foreground">{severityHint[option]}</span>
														</SelectItem>
													))}
												</SelectContent>
											</Select>
										) : (
											<SeverityBadge severity={incident.severity.tag} />
										)}
									</dd>

									<dt className="text-muted-foreground">Owner</dt>
									<dd>
										{admin ? (
											<form className="flex min-w-0 gap-2" onSubmit={(event) => void assign(event)}>
												<Input
													value={owner}
													onChange={(event) => setTyped(event.target.value)}
													placeholder="Unassigned"
													className="h-8 min-w-0 flex-1"
													aria-label="Owner"
													data-testid="owner-input"
												/>
												<Button type="submit" size="sm" variant="secondary" disabled={owner.trim() === incident.assignee}>
													Assign
												</Button>
											</form>
										) : (
											<span className={incident.assignee ? '' : 'text-muted-foreground italic'}>{incident.assignee || 'Unassigned'}</span>
										)}
									</dd>

									<dt className="text-muted-foreground">Opened</dt>
									<dd>
										{incident.opened_by} · {stamp(incident.opened_ms)}
									</dd>

									<dt className="text-muted-foreground">Updated</dt>
									<dd>{ago(incident.updated_ms, now)}</dd>
								</dl>

								<Separator />

								<section className="grid gap-2">
									<h3 className="text-sm font-semibold">Summary</h3>
									{incident.summary ? (
										<p className="text-sm leading-relaxed text-pretty">{incident.summary}</p>
									) : (
										<p className="text-sm text-muted-foreground italic">No summary yet.</p>
									)}
								</section>

								<section className="grid gap-2">
									<h3 className="text-sm font-semibold">Notes</h3>
									<Suspense fallback={<Skeleton className="h-8 w-full" />}>
										<IncidentNotes id={incident.id} />
									</Suspense>
								</section>
							</div>

							<SheetFooter className="mt-auto flex-row gap-2 border-t px-6 py-4">
								{admin ? (
									<>
										<Button variant="outline" onClick={() => setEditing(true)} data-testid="edit-incident">
											<Pencil /> Edit
										</Button>
										<Button variant="destructive" onClick={() => setRemoving(true)} data-testid="remove-incident">
											<Trash2 /> Remove
										</Button>
									</>
								) : (
									<p className="flex items-center gap-1.5 text-xs text-muted-foreground">
										<Lock className="size-3.5" /> Read-only. The Place refuses writes from Viewers.
									</p>
								)}
							</SheetFooter>
						</>
					) : board.incidents === undefined ? (
						<div className="grid gap-4 p-6">
							<SheetTitle className="sr-only">Loading incident #{id.toString()}</SheetTitle>
							<Skeleton className="h-4 w-24" />
							<Skeleton className="h-8 w-3/4" />
							<Skeleton className="h-32 w-full" />
						</div>
					) : (
						<>
							<SheetHeader className="px-6 pt-6">
								<SheetTitle className="font-serif text-2xl">Incident #{id.toString()} isn’t on your desk</SheetTitle>
								<SheetDescription>It was removed, or it is restricted to admins.</SheetDescription>
							</SheetHeader>
							<div className="px-6 py-4">
								<Button variant="outline" onClick={onClose}>
									Back to the board
								</Button>
							</div>
						</>
					)}
				</SheetContent>
			</SheetRoot>
			{incident && (
				<>
					<IncidentDialog open={editing} onOpenChange={setEditing} incident={incident} />
					<ConfirmRemove open={removing} onOpenChange={setRemoving} incidents={[incident]} onRemoved={onClose} />
				</>
			)}
		</>
	);
}
