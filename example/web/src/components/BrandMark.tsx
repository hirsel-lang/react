import { cn } from '../lib/utils';

export function BrandMark({ className }: { className?: string }) {
	return (
		<span className={cn('inline-flex items-center gap-2.5', className)}>
			<svg viewBox="0 0 32 32" className="size-7 shrink-0" aria-hidden="true">
				<rect width="32" height="32" rx="8" className="fill-primary" />
				<path
					d="M5 17h6l2.5-6 4 12 3-8 1.5 2H27"
					fill="none"
					strokeWidth="2.4"
					strokeLinecap="round"
					strokeLinejoin="round"
					className="stroke-primary-foreground"
				/>
			</svg>
			<span className="font-serif text-xl leading-none font-semibold tracking-tight">SignalDesk</span>
		</span>
	);
}
