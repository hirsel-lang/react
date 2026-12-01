import { useEffect } from 'react';
import { BrandMark } from './components/BrandMark';
import { SignIn } from './components/SignIn';
import { Workspace } from './components/Workspace';
import { Toaster } from './components/ui/sonner';
import { TooltipProvider } from './components/ui/menus';
import { desk, useDesk } from './desk/session';

export function App() {
	const { session, place } = useDesk();

	useEffect(() => {
		if (session && !place) void desk.open();
	}, [session, place]);

	return (
		<TooltipProvider delayDuration={200}>
			<Toaster position="bottom-right" closeButton />
			{!session ? (
				<SignIn />
			) : !place ? (
				<div className="grid min-h-dvh place-items-center" role="status">
					<div className="flex flex-col items-center gap-3 text-sm text-muted-foreground">
						<BrandMark />
						Connecting to the Place…
					</div>
				</div>
			) : (
				<Workspace key={session.token} place={place} role={session.role} />
			)}
		</TooltipProvider>
	);
}
