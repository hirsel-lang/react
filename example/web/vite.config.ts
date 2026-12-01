import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `hirsel dev` serves the Place; `vite` proxies its socket and status so the app talks to the
// real Place from the dev server's origin. In production the Place serves `dist` itself.
const place = process.env.HIRSEL_PLACE ?? 'http://127.0.0.1:7900';

export default defineConfig({
	plugins: [react(), tailwindcss()],
	server: {
		proxy: {
			'/hirsel': { target: place, ws: true, changeOrigin: false }
		}
	},
	build: { outDir: 'dist', emptyOutDir: true, sourcemap: false }
});
