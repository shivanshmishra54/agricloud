/** @type {import('tailwindcss').Config} */
export default {
	content: [
		'./src/**/*.{html,js,svelte,ts}',
		'./ui/**/*.{html,js,svelte,ts}',
		'./node_modules/flowbite-svelte/**/*.{html,js,svelte,ts}'
	],
	darkMode: 'selector',
	theme: {
		extend: {
			colors: {
				primary: {
					50: '#F2F7F4',
					100: '#E1EDE6',
					200: '#C3DBC9',
					300: '#9BC4A8',
					400: '#6DA680',
					500: '#52B788',
					600: '#2D6A4F',
					700: '#1B4332',
					800: '#143628',
					900: '#0D241B'
				},
				cane: {
					forest: '#1B4332',
					deep: '#143628',
					stalk: '#2D6A4F',
					leaf: '#52B788',
					sprout: '#74C69D',
					cream: '#FAF8F3',
					beige: '#F3EFE6',
					sage: '#D8E2DC',
					sageDark: '#B7C9BF',
					charcoal: '#1F2924',
					muted: '#526058'
				}
			},
			fontFamily: {
				sans: [
					'Plus Jakarta Sans',
					'Inter',
					'system-ui',
					'-apple-system',
					'Segoe UI',
					'Roboto',
					'sans-serif'
				]
			}
		}
	},
	plugins: [require('@tailwindcss/typography')]
};
