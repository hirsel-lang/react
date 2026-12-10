// Who is signed in, and the Place connection that carries their credential.
import { settle } from '@hirsel/react';
import { useSyncExternalStore } from 'react';
import { connect, type DeskPlace } from './place';
import { signInErrorText, type Role } from './model';

const KEY = 'signaldesk.session';
const ENDED = 'Your session ended: the Place no longer accepts its token. Sign in again.';

export interface Session {
	readonly token: string;
	readonly operator: string;
	readonly role: Role;
	readonly expiresAt: number;
}

export interface DeskState {
	readonly session: Session | null;
	readonly place: DeskPlace | null;
	readonly notice: string | null;
}

function load(): Session | null {
	try {
		const raw = sessionStorage.getItem(KEY);
		if (!raw) return null;
		const session = JSON.parse(raw) as Session;
		return session.expiresAt > Date.now() ? session : null;
	} catch {
		return null;
	}
}

function save(session: Session | null): void {
	try {
		if (session) sessionStorage.setItem(KEY, JSON.stringify(session));
		else sessionStorage.removeItem(KEY);
	} catch {
		// Private mode: the session lasts as long as the page.
	}
}

class Desk {
	#state: DeskState = { session: load(), place: null, notice: null };
	readonly #listeners = new Set<() => void>();
	#opening: Promise<void> | null = null;

	get state(): DeskState {
		return this.#state;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	};

	#set(next: Partial<DeskState>): void {
		this.#state = { ...this.#state, ...next };
		for (const listener of [...this.#listeners]) listener();
	}

	/** Signs in through a short-lived anonymous connection, then opens the operator's own. */
	async signIn(operator: string, role: Role, passcode: string): Promise<string | null> {
		const guest = await connect();
		try {
			const result = settle(await guest.api.call.modules.auth.entries.sign_in({ operator, role: { tag: role }, passcode }));
			if (!result.ok) {
				if (result.refusal) return signInErrorText[result.refusal.tag];
				return `Sign-in failed (${result.unknown ?? result.failure}).`;
			}
			const signed = result.value;
			const session: Session = {
				token: signed.token,
				operator: signed.operator,
				role: signed.role.tag,
				expiresAt: Number(signed.expires_at_ms)
			};
			save(session);
			this.#set({ session, notice: null });
			return null;
		} finally {
			await guest.close();
		}
	}

	/** Opens the operator's connection once per session; a refused credential ends it. */
	open(): Promise<void> {
		const session = this.#state.session;
		if (!session || this.#state.place) return Promise.resolve();
		this.#opening ??= connect(new TextEncoder().encode(session.token))
			.then(
				(place) => {
					if (this.#state.session === session) this.#set({ place });
					else void place.close();
				},
				(error: unknown) => {
					const code = error instanceof Error ? error.message : '';
					return this.signOut(
						code === 'ConnectDenied' || code === 'Unbound' || code === 'CredentialNeeded' || code === 'BindingRevoked'
							? ENDED
							: `Could not reach the Place${code ? ` (${code})` : ''}. Sign in again when it is back.`
					);
				}
			)
			.finally(() => {
				this.#opening = null;
			});
		return this.#opening;
	}

	/** Ends the session after the Place stopped accepting its token. */
	expire(): Promise<void> {
		return this.signOut(ENDED);
	}

	async signOut(notice: string | null = null): Promise<void> {
		const place = this.#state.place;
		save(null);
		this.#set({ session: null, place: null, notice });
		await place?.close();
	}
}

export const desk = new Desk();

export function useDesk(): DeskState {
	return useSyncExternalStore(desk.subscribe, () => desk.state);
}
