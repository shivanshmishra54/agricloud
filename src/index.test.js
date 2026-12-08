import { describe, it, expect } from 'vitest';
import { downsampleReadings } from '$ui/utils/formatters.js';
import { SUPPORTED_LANGUAGES, translate } from '$ui/i18n/translations.js';

describe('sum test', () => {
	it('adds 1 + 2 to equal 3', () => {
		expect(1 + 2).toBe(3);
	});

	it('downsamples chart readings cleanly (10 -> 5, 60 -> 15) and keeps latest reading', () => {
		const small = [1, 2, 3, 4];
		expect(downsampleReadings(small)).toEqual([1, 2, 3, 4]);

		const ten = Array.from({ length: 10 }, (_, i) => i + 1);
		const sampledTen = downsampleReadings(ten, 2, 15);
		expect(sampledTen).toEqual([2, 4, 6, 8, 10]);
		expect(sampledTen.length).toBe(5);

		const sixty = Array.from({ length: 60 }, (_, i) => i + 1);
		const sampledSixty = downsampleReadings(sixty, 2, 15);
		expect(sampledSixty.length).toBe(15);
		expect(sampledSixty[sampledSixty.length - 1]).toBe(60);
	});

	it('provides translations for English, Hindi, Marathi, Punjabi, and Gujarati with fallback', () => {
		expect(SUPPORTED_LANGUAGES.map((l) => l.code)).toEqual(['en', 'hi', 'mr', 'pa', 'gu']);
		for (const lang of SUPPORTED_LANGUAGES) {
			const val = translate(lang.code, 'nav.overview');
			expect(typeof val).toBe('string');
			expect(val.length).toBeGreaterThan(0);
			expect(val).not.toBe('nav.overview');
		}
		expect(translate('en', 'nav.overview')).toBe('Overview');
		expect(translate('unknown', 'nav.overview')).toBe('Overview');
	});
});
