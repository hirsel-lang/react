import type { CSSProperties } from 'react';
import { initials } from '../desk/model';
import { cn } from '../lib/utils';

// Warm hues only: clay, amber, olive, sage, teal, rust.
const HUES = [38, 62, 95, 145, 190, 24];

export function PeerAvatar({ name, size = 'md', className }: { name: string; size?: 'sm' | 'md'; className?: string }) {
	const hue = HUES[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % HUES.length];
	return (
		<span
			className={cn(
				'peer-avatar inline-flex shrink-0 items-center justify-center rounded-full font-medium text-[oklch(0.28_0.04_var(--hue))] ring-2 ring-background select-none dark:text-[oklch(0.95_0.03_var(--hue))]',
				size === 'sm' ? 'size-5 text-[9px]' : 'size-7 text-[11px]',
				className
			)}
			style={{ '--hue': hue, backgroundColor: `oklch(var(--peer-l) 0.075 ${hue})` } as CSSProperties}
			aria-hidden="true"
		>
			{initials(name)}
		</span>
	);
}
