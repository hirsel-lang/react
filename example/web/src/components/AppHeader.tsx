import { usePlaceStatus } from '@hirsel/react';
import { LogOut } from 'lucide-react';
import { useBoard } from '../desk/board';
import { desk, useDesk } from '../desk/session';
import { Link } from '../lib/router';
import { BrandMark } from './BrandMark';
import { ConnectionStatus } from './ConnectionStatus';
import { PeerAvatar } from './PeerAvatar';
import { PresenceStack } from './PresenceStack';
import { ThemeToggle } from './ThemeToggle';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from './ui/menus';

export function AppHeader() {
	const board = useBoard();
	const status = usePlaceStatus();
	const operator = useDesk().session?.operator ?? '';
	return (
		<header className="sticky top-0 z-30 border-b bg-background/85 backdrop-blur supports-[backdrop-filter]:bg-background/70">
			<div className="mx-auto flex h-14 max-w-[1400px] items-center gap-3 px-4 sm:px-6">
				<Link href="/" className="rounded-md focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none" aria-label="SignalDesk board">
					<BrandMark />
				</Link>
				<span className="hidden text-sm text-muted-foreground lg:inline">Incident &amp; service triage</span>
				<div className="ml-auto flex items-center gap-2 sm:gap-3">
					<div className="hidden sm:block">
						<PresenceStack />
					</div>
					<ConnectionStatus status={status} />
					<ThemeToggle />
					<DropdownMenu>
						<DropdownMenuTrigger
							className="flex items-center gap-2 rounded-full py-0.5 pr-0.5 pl-0.5 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:pl-2.5"
							data-testid="account"
						>
							<span className="hidden text-right leading-tight sm:block">
								<span className="block text-sm font-medium">{operator}</span>
								<span className="block text-[11px] text-muted-foreground" data-testid="role">
									{board.role}
								</span>
							</span>
							<PeerAvatar name={operator} />
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end" className="w-56">
							<DropdownMenuLabel>
								<p className="font-medium text-foreground">{operator}</p>
								<p className="text-xs font-normal text-muted-foreground">{board.role === 'Admin' ? 'Admin · sees restricted incidents' : 'Viewer · read-only'}</p>
							</DropdownMenuLabel>
							<DropdownMenuSeparator />
							<DropdownMenuItem onSelect={() => void desk.signOut()} data-testid="sign-out">
								<LogOut />
								Sign out
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			</div>
		</header>
	);
}
