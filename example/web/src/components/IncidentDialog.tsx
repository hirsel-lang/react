// Create or edit an incident. The form sends what was typed; the Place validates it and a
// field refusal comes back typed, so it lands under the field it names.
import { useState, type FormEvent } from 'react';
import { useBoard } from '../desk/board';
import { SEVERITIES, severityHint, type Field, type Incident, type Severity } from '../desk/model';
import { report } from '../desk/notify';
import { SeverityBadge } from './SeverityBadge';
import { Button } from './ui/button';
import { Input, Label, Switch, Textarea } from './ui/fields';
import { Select, SelectContent, SelectItem, SelectTrigger } from './ui/menus';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './ui/overlay';

interface Props {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	incident?: Incident;
	onSaved?: (id: bigint) => void;
}

export function IncidentDialog(props: Props) {
	return (
		<Dialog open={props.open} onOpenChange={props.onOpenChange}>
			<DialogContent className="sm:max-w-lg">
				{/* The content mounts on each opening, so the form starts from the incident as it
				    is then; live updates while it is open do not overwrite what is being typed. */}
				<IncidentForm {...props} />
			</DialogContent>
		</Dialog>
	);
}

function IncidentForm({ onOpenChange, incident, onSaved }: Props) {
	const board = useBoard();
	const [title, setTitle] = useState(incident?.title ?? '');
	const [service, setService] = useState(incident?.service ?? '');
	const [summary, setSummary] = useState(incident?.summary ?? '');
	const [assignee, setAssignee] = useState(incident?.assignee ?? '');
	const [severity, setSeverity] = useState<Severity['tag']>(incident?.severity.tag ?? 'Sev3');
	const [restricted, setRestricted] = useState(incident?.restricted ?? false);
	const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
	const [saving, setSaving] = useState(false);

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSaving(true);
		setErrors({});
		try {
			const settled = incident
				? await board.save({ id: incident.id, title, service, summary, assignee, restricted })
				: await board.open({ title, service, summary, assignee, restricted, severity: { tag: severity } });
			if (!settled.ok && settled.refusal?.tag === 'Invalid') {
				const [field, message] = settled.refusal.values;
				setErrors({ [field.tag]: message });
				return;
			}
			if (report(settled, incident ? `Saved #${incident.id}.` : `Opened #${settled.ok ? settled.value : ''}.`)) {
				onOpenChange(false);
				onSaved?.(settled.value);
			}
		} finally {
			setSaving(false);
		}
	}

	const problem = (field: Field) =>
		errors[field] && (
			<p className="text-xs text-destructive" id={`${field}-error`} data-testid={`error-${field}`}>
				{errors[field]}
			</p>
		);
	const invalid = (field: Field) => ({
		'aria-invalid': errors[field] ? true : undefined,
		'aria-describedby': errors[field] ? `${field}-error` : undefined
	});

	return (
		<form onSubmit={(event) => void submit(event)} className="grid gap-5" noValidate data-testid="incident-form">
			<DialogHeader>
				<DialogTitle className="font-serif text-xl">{incident ? `Edit #${incident.id}` : 'Open an incident'}</DialogTitle>
				<DialogDescription>
					{incident ? 'Status, severity and owner change from the incident panel.' : 'The Place checks every field and names any it refuses.'}
				</DialogDescription>
			</DialogHeader>

			<div className="grid gap-2">
				<Label htmlFor="title">Title</Label>
				<Input id="title" name="title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Checkout latency above 2 s" {...invalid('Title')} />
				{problem('Title')}
			</div>

			<div className="grid gap-4 sm:grid-cols-2">
				<div className="grid gap-2">
					<Label htmlFor="service">Service</Label>
					<Input
						id="service"
						name="service"
						value={service}
						onChange={(e) => setService(e.target.value)}
						placeholder="checkout-api"
						className="font-mono"
						{...invalid('Service')}
					/>
					{problem('Service')}
				</div>
				<div className="grid gap-2">
					<Label htmlFor="assignee">Assignee</Label>
					<Input id="assignee" name="assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)} placeholder="Unassigned" {...invalid('Assignee')} />
					{problem('Assignee')}
				</div>
			</div>

			{!incident && (
				<div className="grid gap-2">
					<Label htmlFor="severity">Severity</Label>
					<Select value={severity} onValueChange={(value) => setSeverity(value as Severity['tag'])}>
						<SelectTrigger id="severity" className="w-full" data-testid="severity-select">
							<span className="flex min-w-0 items-center gap-1.5">
								<SeverityBadge severity={severity} />
								<span className="truncate text-muted-foreground">{severityHint[severity]}</span>
							</span>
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
				</div>
			)}

			<div className="grid gap-2">
				<Label htmlFor="summary">Summary</Label>
				<Textarea
					id="summary"
					name="summary"
					value={summary}
					onChange={(e) => setSummary(e.target.value)}
					rows={3}
					placeholder="What customers see, and what you know so far."
					aria-invalid={errors.Summary ? true : undefined}
				/>
				{problem('Summary')}
			</div>

			<label className="flex items-start gap-3 rounded-lg border p-3">
				<Switch checked={restricted} onCheckedChange={setRestricted} className="mt-0.5" data-testid="restricted-switch" />
				<span className="grid gap-0.5">
					<span className="text-sm font-medium">Restricted</span>
					<span className="text-xs text-muted-foreground">Only admins see it. The Place keeps it out of every Viewer’s board and feed.</span>
				</span>
			</label>

			<DialogFooter>
				<Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
					Cancel
				</Button>
				<Button type="submit" disabled={saving} data-testid="save-incident">
					{saving ? 'Saving…' : incident ? 'Save changes' : 'Open incident'}
				</Button>
			</DialogFooter>
		</form>
	);
}
