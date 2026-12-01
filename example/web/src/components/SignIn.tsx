import { Eye, ShieldCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { Role } from '../desk/model';
import { desk, useDesk } from '../desk/session';
import { cn } from '../lib/utils';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from './ThemeToggle';
import { Button } from './ui/button';
import { Input, Label } from './ui/fields';
import { Alert, AlertDescription } from './ui/surfaces';

const ROLES = [
	{ value: 'Admin', Icon: ShieldCheck, title: 'Admin', detail: 'Opens, triages and removes. Sees restricted incidents.' },
	{ value: 'Viewer', Icon: Eye, title: 'Viewer', detail: 'Reads public incidents. Every write is refused.' }
] as const;

export function SignIn() {
	const { notice } = useDesk();
	const [role, setRole] = useState<Role>('Admin');
	const [operator, setOperator] = useState('Rosa Diaz');
	const [passcode, setPasscode] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	function pick(next: Role) {
		setRole(next);
		if (operator === 'Rosa Diaz' || operator === 'Theo Brandt') setOperator(next === 'Admin' ? 'Rosa Diaz' : 'Theo Brandt');
	}

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setBusy(true);
		setError(null);
		try {
			setError(await desk.signIn(operator.trim(), role, passcode));
		} catch (cause) {
			setError(cause instanceof Error ? `Could not reach the Place (${cause.message}).` : 'Could not reach the Place.');
		} finally {
			setBusy(false);
		}
	}

	return (
		<div className="relative grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
			<aside className="relative hidden overflow-hidden border-r bg-secondary/60 p-12 lg:flex lg:flex-col">
				<BrandMark />
				<div className="mt-auto max-w-md">
					<p className="font-serif text-4xl leading-[1.1] font-medium tracking-tight text-balance">Every incident, every hand on it, as it happens.</p>
					<p className="mt-4 text-muted-foreground">
						One Hirsel Place serves this page, signs your session, stores the desk and streams every change to each open tab. There is no other server.
					</p>
				</div>
				<svg className="pointer-events-none absolute -right-24 bottom-40 w-[520px] text-primary/15" viewBox="0 0 400 120" aria-hidden="true">
					<path d="M0 70h90l18-40 30 80 24-56 14 16h224" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
				</svg>
			</aside>

			<main className="flex flex-col px-4 py-6 sm:px-10">
				<div className="flex items-center justify-between">
					<span className="lg:invisible">
						<BrandMark />
					</span>
					<ThemeToggle />
				</div>
				<div className="m-auto w-full max-w-sm py-10">
					<h1 className="text-3xl font-semibold tracking-tight">Sign in to the desk</h1>
					<p className="mt-2 text-sm text-muted-foreground">The Place checks your passcode and signs a session token for an hour.</p>

					{notice && (
						<Alert className="mt-6" data-testid="notice">
							<AlertDescription>{notice}</AlertDescription>
						</Alert>
					)}

					<form className="mt-8 grid gap-5" onSubmit={(event) => void submit(event)} data-testid="sign-in">
						<fieldset className="grid gap-2">
							<legend className="mb-2 text-sm font-medium">Role</legend>
							<div className="grid grid-cols-2 gap-2">
								{ROLES.map(({ value, Icon, title, detail }) => (
									<label
										key={value}
										className={cn(
											'flex cursor-pointer flex-col gap-1 rounded-lg border bg-card p-3 text-sm transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
											role === value ? 'border-primary ring-1 ring-primary' : 'hover:bg-muted/60'
										)}
									>
										<input
											type="radio"
											name="role"
											value={value}
											checked={role === value}
											onChange={() => pick(value)}
											className="sr-only"
											data-testid={`role-${value}`}
										/>
										<span className="flex items-center gap-1.5 font-medium">
											<Icon className="size-4 text-primary" />
											{title}
										</span>
										<span className="text-xs leading-snug text-muted-foreground">{detail}</span>
									</label>
								))}
							</div>
						</fieldset>
						<div className="grid gap-2">
							<Label htmlFor="operator">Your name</Label>
							<Input id="operator" value={operator} onChange={(e) => setOperator(e.target.value)} autoComplete="name" data-testid="operator" />
						</div>
						<div className="grid gap-2">
							<Label htmlFor="passcode">Passcode</Label>
							<Input
								id="passcode"
								type="password"
								value={passcode}
								onChange={(e) => setPasscode(e.target.value)}
								autoComplete="current-password"
								data-testid="passcode"
							/>
							<p className="text-xs text-muted-foreground">
								Demo passcodes: <code className="font-mono">admin-demo</code> and <code className="font-mono">viewer-demo</code>.
							</p>
						</div>
						{error && (
							<p className="text-sm text-destructive" role="alert" data-testid="sign-in-error">
								{error}
							</p>
						)}
						<Button type="submit" size="lg" disabled={busy} data-testid="sign-in-submit">
							{busy ? 'Signing in…' : `Sign in as ${role === 'Admin' ? 'an admin' : 'a viewer'}`}
						</Button>
					</form>
				</div>
			</main>
		</div>
	);
}
