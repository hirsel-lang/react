// Light or dark, saved per browser; `index.html` applies it before the first paint.
import { useSyncExternalStore } from 'react';

export type Theme = 'light' | 'dark';
const KEY = 'signaldesk.theme';
const listeners = new Set<() => void>();

function current(): Theme {
	return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function setTheme(theme: Theme): void {
	document.documentElement.classList.toggle('dark', theme === 'dark');
	document.documentElement.style.colorScheme = theme;
	try {
		localStorage.setItem(KEY, theme);
	} catch {
		// Private mode: the theme lasts as long as the page.
	}
	for (const listener of [...listeners]) listener();
}

export function useTheme(): Theme {
	return useSyncExternalStore(
		(listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		current
	);
}
