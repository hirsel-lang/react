// The signed-in desk: one Board per Place connection, shared with every component below.
import { PlaceProvider, usePlaceStatus } from '@hirsel/react';
import { useEffect, useRef } from 'react';
import { BoardProvider, useBoard } from '../desk/board';
import type { Role } from '../desk/model';
import { report } from '../desk/notify';
import type { DeskPlace } from '../desk/place';
import { desk } from '../desk/session';
import { incidentId, navigate, usePath } from '../lib/router';
import { ActivityFeed } from './ActivityFeed';
import { AppHeader } from './AppHeader';
import { IncidentSheet } from './IncidentSheet';
import { IncidentTable } from './IncidentTable';
import { KpiStrip } from './KpiStrip';
import { PresenceStack } from './PresenceStack';

export function Workspace({ place, role }: { place: DeskPlace; role: Role }) {
	return (
		<PlaceProvider place={place}>
			<BoardProvider role={role}>
				<Desk />
			</BoardProvider>
		</PlaceProvider>
	);
}

function Desk() {
	const board = useBoard();
	const status = usePlaceStatus();
	const path = usePath();
	const id = incidentId(path);

	// A credential the Place no longer accepts (it expired, or the Place restarted with a new
	// signing key) ends the session; the sign-in screen says why.
	useEffect(() => {
		if (status === 'ConnectDenied' || status === 'Unbound' || status === 'CredentialNeeded' || status === 'BindingRevoked') void desk.expire();
	}, [status]);

	// An admin's first board on an empty Store plants the sample incidents. The Place seeds
	// only once per Store, so a second admin or a later reload changes nothing.
	const seeded = useRef(false);
	const runSeed = board.seed.run;
	useEffect(() => {
		if (board.role !== 'Admin' || seeded.current || board.incidents?.length !== 0) return;
		seeded.current = true;
		void runSeed(undefined).then((settled) => report(settled));
	}, [board.role, board.incidents, runSeed]);

	useEffect(() => {
		document.title = id === undefined ? 'SignalDesk' : `#${id} · SignalDesk`;
	}, [id]);

	const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

	return (
		<>
			<div className="min-h-dvh">
				<AppHeader />
				<main className="mx-auto grid max-w-[1400px] gap-5 px-4 py-5 sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,1fr)_340px]">
					<div className="grid min-w-0 content-start gap-5">
						<div className="flex items-end justify-between gap-4">
							<div>
								<p className="text-xs font-medium tracking-[0.08em] text-muted-foreground uppercase">{today}</p>
								<h1 className="mt-1 text-3xl font-semibold tracking-tight sm:text-4xl">Incident desk</h1>
							</div>
							<div className="sm:hidden">
								<PresenceStack />
							</div>
						</div>
						<KpiStrip />
						<IncidentTable />
					</div>
					<ActivityFeed className="max-h-[420px] lg:sticky lg:top-20 lg:h-[calc(100dvh-6.5rem)] lg:max-h-none" />
				</main>
			</div>
			{path.startsWith('/incidents/') && <IncidentSheet key={path} id={id ?? 0n} onClose={() => navigate('/')} />}
		</>
	);
}
