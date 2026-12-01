// Two routes need no router library: the path is an external store over the History API.
import { useSyncExternalStore, type AnchorHTMLAttributes, type MouseEvent } from 'react';

const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	window.addEventListener('popstate', listener);
	return () => {
		listeners.delete(listener);
		window.removeEventListener('popstate', listener);
	};
}

export function navigate(to: string, { replace = false } = {}): void {
	if (to === location.pathname) return;
	if (replace) history.replaceState(null, '', to);
	else history.pushState(null, '', to);
	for (const listener of [...listeners]) listener();
}

export function usePath(): string {
	return useSyncExternalStore(subscribe, () => location.pathname);
}

/** `/incidents/7` → 7n; anything else → undefined. */
export function incidentId(path: string): bigint | undefined {
	const match = /^\/incidents\/(\d{1,19})\/?$/.exec(path);
	return match?.[1] ? BigInt(match[1]) : undefined;
}

/** An anchor that navigates in place for a plain left click and behaves normally otherwise. */
export function Link({ href, onClick, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
	function click(event: MouseEvent<HTMLAnchorElement>) {
		onClick?.(event);
		if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		navigate(href);
	}
	return <a href={href} onClick={click} {...props} />;
}
