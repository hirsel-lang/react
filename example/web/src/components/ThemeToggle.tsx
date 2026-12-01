import { Moon, Sun } from 'lucide-react';
import { setTheme, useTheme } from '../lib/theme';
import { Button } from './ui/button';

export function ThemeToggle() {
	const dark = useTheme() === 'dark';
	return (
		<Button
			variant="ghost"
			size="icon-sm"
			onClick={() => setTheme(dark ? 'light' : 'dark')}
			aria-label={dark ? 'Switch to light theme' : 'Switch to dark theme'}
			data-testid="theme-toggle"
		>
			{dark ? <Sun /> : <Moon />}
		</Button>
	);
}
