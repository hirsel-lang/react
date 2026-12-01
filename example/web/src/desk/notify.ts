// Turns a settled call into a toast: typed refusals in the domain's words, anything else
// as what happened to the call.
import type { Settled } from '@hirsel/react';
import { toast } from 'sonner';
import { refusalText, type Refusal } from './model';

/** A call whose outcome is unknown: it may or may not have applied. */
export const unknownText = 'The connection dropped before the Place answered; the change may not have applied.';

export function failureText(failure: string): string {
	if (failure === 'Abandoned') return 'The call was abandoned before it reached the Place.';
	if (failure === 'Connecting' || failure === 'Backoff') {
		return 'Not connected to the Place right now. Try again once the status shows Live.';
	}
	return `The Place did not run the call (${failure}).`;
}

/** Shows a refusal or failure as an error toast; returns whether the call succeeded. */
export function report<T>(settled: Settled<T, Refusal>, success?: string): settled is { ok: true; value: T } {
	if (settled.ok) {
		if (success) toast.success(success);
		return true;
	}
	if (settled.unknown) toast.warning(unknownText);
	else toast.error(settled.refusal ? refusalText(settled.refusal) : failureText(settled.failure));
	return false;
}
