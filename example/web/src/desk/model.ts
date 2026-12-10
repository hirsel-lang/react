// Types derived from the generated bindings, plus the words the UI uses for them.
import type { Payload6 } from '#sdk/codec.js';
import type { Api } from './place';

type Calls = Api['call']['modules'];
type Returned<F extends (...args: never[]) => Promise<unknown>> = Extract<
	Awaited<ReturnType<F>>,
	{ tag: 'Returned' }
>['value'];

export type Draft = Parameters<Calls['incidents']['entries']['create']>[0];
export type EditArgs = Parameters<Calls['incidents']['entries']['edit']>[0];
export type TriageArgs = Parameters<Calls['incidents']['entries']['triage']>[0];
export type Change = TriageArgs['change'];
export type Severity = Draft['severity'];
export type Status = Extract<Change, { tag: 'MoveTo' }>['value'];
export type Refusal = Extract<Returned<Calls['incidents']['entries']['create']>, { tag: 'Error' }>['value'];
export type Field = Extract<Refusal, { tag: 'Invalid' }>['values'][0]['tag'];
export type SignInArgs = Parameters<Calls['auth']['entries']['sign_in']>[0];
export type Role = SignInArgs['role']['tag'];
export type SignInError = Extract<Returned<Calls['auth']['entries']['sign_in']>, { tag: 'Error' }>['value'];

export type BoardSub = ReturnType<Api['subscribeDecoded']['modules']['incidents']['entries']['board']>;
type BoardSlots = NonNullable<BoardSub['__subscriptionTypes']>['slots'];
export type Slot = keyof BoardSlots;
export type BoardRow = BoardSlots['incidents'];
export type IncidentRow = Extract<BoardRow['value'], { tag: 'Some' }>['value'];

/** The payload of one `activity.stream` event, as the generated codec decodes it. */
export type Activity = Payload6;
export type Topic = Parameters<Api['subscribeDecoded']['modules']['activity']['entries']['stream']>[0];

type RoomHandlers = NonNullable<Parameters<Api['room']['modules']['desk']['entries']['presence']>[1]>;
export type PresenceState = NonNullable<
	Parameters<NonNullable<RoomHandlers['onPeers']>>[0] extends ReadonlyMap<number, infer P>
		? P extends { state: infer S }
			? S
			: never
		: never
>;
export type Nudge = Parameters<NonNullable<RoomHandlers['onMessage']>>[1];

/** One incident as the board shows it. */
export interface Incident extends IncidentRow {
	readonly id: bigint;
	readonly restricted: boolean;
}

export const SEVERITIES = ['Sev1', 'Sev2', 'Sev3', 'Sev4'] as const satisfies readonly Severity['tag'][];
export const STATUSES = ['Triage', 'Investigating', 'Mitigated', 'Resolved'] as const satisfies readonly Status['tag'][];

export const severityLabel: Record<Severity['tag'], string> = {
	Sev1: 'Sev 1',
	Sev2: 'Sev 2',
	Sev3: 'Sev 3',
	Sev4: 'Sev 4'
};

export const severityHint: Record<Severity['tag'], string> = {
	Sev1: 'Critical — customer-facing outage',
	Sev2: 'Major — degraded for many',
	Sev3: 'Minor — limited impact',
	Sev4: 'Low — cosmetic or internal'
};

export const statusLabel: Record<Status['tag'], string> = {
	Triage: 'Triage',
	Investigating: 'Investigating',
	Mitigated: 'Mitigated',
	Resolved: 'Resolved'
};

export const fieldLabel: Record<Field, string> = {
	Title: 'title',
	Service: 'service',
	Summary: 'summary',
	Assignee: 'assignee',
	Ids: 'selection'
};

/** The sentence a refusal shows. Field refusals also name the field for inline errors. */
export function refusalText(refusal: Refusal): string {
	switch (refusal.tag) {
		case 'Forbidden':
			return 'Viewers can’t change incidents. The Place refused the write.';
		case 'Missing':
			return `Incident #${refusal.value} no longer exists.`;
		case 'Invalid':
			return refusal.values[1];
		case 'Transition':
			return `${statusLabel[refusal.values[0].tag]} work can’t move back to ${statusLabel[refusal.values[1].tag]}.`;
		case 'Store':
			return 'The Place could not save the change. Try again.';
	}
}

export const signInErrorText: Record<SignInError['tag'], string> = {
	BadName: 'Use 1–32 letters, digits, spaces, dots or hyphens.',
	BadPasscode: 'That passcode does not match the role.',
	Unavailable: 'The Place cannot sign anyone in right now.'
};

/** `admin:Rosa Diaz` → ("Admin", "Rosa Diaz"); anything else is a guest. */
export function whoIs(subject: Uint8Array): { role: Role | undefined; name: string } {
	const text = new TextDecoder().decode(subject);
	if (text.startsWith('admin:')) return { role: 'Admin', name: text.slice(6) };
	if (text.startsWith('viewer:')) return { role: 'Viewer', name: text.slice(7) };
	return { role: undefined, name: 'Guest' };
}

export function initials(name: string): string {
	const parts = name.trim().split(/\s+/).filter(Boolean);
	const first = parts[0]?.[0] ?? '?';
	const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '';
	return (first + last).toUpperCase();
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

export function ago(ms: bigint, now: number): string {
	const seconds = Math.round((Number(ms) - now) / 1000);
	const abs = Math.abs(seconds);
	if (abs < 45) return 'just now';
	if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute');
	if (abs < 86400) return relative.format(Math.round(seconds / 3600), 'hour');
	return relative.format(Math.round(seconds / 86400), 'day');
}

export function stamp(ms: bigint): string {
	return new Date(Number(ms)).toLocaleString('en-GB', {
		day: 'numeric',
		month: 'short',
		hour: '2-digit',
		minute: '2-digit'
	});
}
