import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [sveltekit()],
	server: {
		fs: {
			allow: ['ui', 'backend', 'src', '.svelte-kit', 'node_modules']
		}
	},
	test: {
		include: ['src/**/*.{test,spec}.{js,ts}', 'backend/**/*.{test,spec}.{js,ts}']
	}
});
