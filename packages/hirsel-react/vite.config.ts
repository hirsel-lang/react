import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// Hooks run under React DOM in happy-dom, StrictMode included.
export default defineConfig({
	plugins: [react()],
	test: { include: ['tests/**/*.test.{ts,tsx}'], environment: 'happy-dom' }
});
