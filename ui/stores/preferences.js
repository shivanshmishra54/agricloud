import { derived, writable } from 'svelte/store';
import { SUPPORTED_LANGUAGES, translate } from '$ui/i18n/translations.js';

const THEME_STORAGE_KEY = 'agricloud_theme';
const LANG_STORAGE_KEY = 'agricloud_lang';
const VALID_LANGS = new Set(SUPPORTED_LANGUAGES.map((l) => l.code));

export const theme = writable('light');
export const language = writable('en');

export const t = derived(language, ($lang) => (key) => translate($lang, key));

function applyThemeClass(nextTheme) {
	if (typeof document === 'undefined') return;
	document.documentElement.classList.toggle('dark', nextTheme === 'dark');
}

export function initPreferences() {
	if (typeof window === 'undefined') return;
	try {
		const savedTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
		const initialTheme = savedTheme === 'dark' ? 'dark' : 'light';
		theme.set(initialTheme);
		applyThemeClass(initialTheme);

		const savedLang = window.localStorage.getItem(LANG_STORAGE_KEY);
		if (savedLang && VALID_LANGS.has(savedLang)) {
			language.set(savedLang);
		}
	} catch {
		applyThemeClass('light');
	}
}

export function toggleTheme() {
	theme.update((curr) => {
		const next = curr === 'dark' ? 'light' : 'dark';
		applyThemeClass(next);
		if (typeof window !== 'undefined') {
			try {
				window.localStorage.setItem(THEME_STORAGE_KEY, next);
			} catch {
				// Ignore storage quota errors
			}
		}
		return next;
	});
}

export function setLanguage(code) {
	const next = VALID_LANGS.has(code) ? code : 'en';
	language.set(next);
	if (typeof window !== 'undefined') {
		try {
			window.localStorage.setItem(LANG_STORAGE_KEY, next);
		} catch {
			// Ignore storage quota errors
		}
	}
}
