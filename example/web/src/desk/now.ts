// A wall clock that ticks while something on screen shows a relative time.
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let current = Date.now();

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	if (!timer) {
		current = Date.now();
		timer = setInterval(() => {
			current = Date.now();
			for (const notify of [...listeners]) notify();
		}, 15_000);
	}
	return () => {
		listeners.delete(listener);
		if (listeners.size === 0) {
			clearInterval(timer);
			timer = undefined;
		}
	};
}

export function useNow(): number {
	return useSyncExternalStore(subscribe, () => current);
}
