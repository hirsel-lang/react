// Turns a settled call into a toast: typed refusals in the domain's words, anything else
// as what happened to the call.
import type { Settled } from '@hirsel/react';
import { toast } from 'sonner';
import { refusalText, type Refusal } from './model';

export function failureText(failure: string): string {
	if (failure === 'InDoubt' || failure === 'LocallyUnknown') {
		return 'The connection dropped before the Place answered; the change may not have applied.';
	}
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
	toast.error(settled.refusal ? refusalText(settled.refusal) : failureText(settled.failure));
	return false;
}
