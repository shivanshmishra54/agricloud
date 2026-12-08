import { resolveFarmLocation } from './agronomy.js';

const CACHE_TTL_MS = 15 * 60 * 1000;
const weatherCache = new Map();

function getCacheKey(lat, lon) {
	return `${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
}

function buildWeatherGuidance({
	rainExpectedSoon,
	heavyRainRisk,
	drySpellRisk,
	heatStressRisk,
	highWindRisk,
	next6hRainProbPct,
	next6hRainMm,
	next5dRainTotalMm,
	dryDaysAhead,
	rainyDaysAhead,
	maxTempNext5dC,
	et0TodayMm
}) {
	let todayPoint = '';
	let irrigationPlan = '';
	const cropProtectionTips = [];

	if (rainExpectedSoon) {
		todayPoint = `Weather outlook: ${next6hRainProbPct}% rain chance (${next6hRainMm} mm) expected within 6 hours.`;
		irrigationPlan = 'Delay pump start until rainfall passes and check natural topsoil wetting.';
	} else if (rainyDaysAhead >= 2 || next5dRainTotalMm >= 10) {
		todayPoint = `Weather outlook: ${rainyDaysAhead} rainy day(s) ahead (${next5dRainTotalMm} mm expected over 5 days).`;
		irrigationPlan = 'Irrigate lightly only if root zone dries critically; rely on upcoming rain.';
	} else if (drySpellRisk) {
		todayPoint = `Weather outlook: No significant rain expected for the next ${dryDaysAhead} days (${next5dRainTotalMm} mm over 5 days).`;
		irrigationPlan = 'Plan scheduled irrigation cycles whenever root-zone moisture drops below optimal target.';
	} else {
		todayPoint = `Weather outlook: Light/mixed rain (${next5dRainTotalMm} mm over 5 days); monitor sensor moisture closely.`;
		irrigationPlan = 'Follow sensor-based moisture thresholds for next irrigation.';
	}

	if (heavyRainRisk) {
		cropProtectionTips.push(
			'Heavy rain expected: keep field drainage channels open to prevent sugarcane root waterlogging, and delay fertilizer or foliar sprays until rain stops.'
		);
	} else if (rainExpectedSoon) {
		cropProtectionTips.push(
			'Rain likely soon: pause chemical/fertilizer spraying today so rain does not wash nutrients away.'
		);
	}

	if (drySpellRisk || heatStressRisk || (et0TodayMm !== null && et0TodayMm >= 5)) {
		const heatNote =
			maxTempNext5dC !== null && maxTempNext5dC >= 38
				? `High daytime heat (up to ${maxTempNext5dC} °C) ahead`
				: 'Dry spell ahead';
		cropProtectionTips.push(
			`${heatNote}: use sugarcane trash mulching to lock in soil moisture, and irrigate early morning or evening to reduce water loss.`
		);
	}

	if (highWindRisk) {
		cropProtectionTips.push(
			'Strong winds expected: avoid over-watering tall sugarcane stalks before windy gusts to reduce crop lodging.'
		);
	}

	if (cropProtectionTips.length === 0) {
		cropProtectionTips.push(
			'Calm weather ahead: good conditions for normal sugarcane root growth, routine weeding, and moisture monitoring.'
		);
	}

	return {
		todayPoint,
		irrigationPlan,
		cropProtectionTips
	};
}

/**
 * Summarize Open-Meteo hourly + 5-day daily forecast payload into farmer-actionable rain, heat, and crop protection signals.
 */
export function summarizeOpenMeteoForecast(data, locationLabel = '') {
	const hourly = data?.hourly || {};
	const daily = data?.daily || {};
	const probs = Array.isArray(hourly.precipitation_probability) ? hourly.precipitation_probability : [];
	const rains = Array.isArray(hourly.precipitation) ? hourly.precipitation : [];
	const et0s = Array.isArray(hourly.et0_fao_evapotranspiration) ? hourly.et0_fao_evapotranspiration : [];

	if (probs.length === 0 && rains.length === 0) {
		return { available: false, reason: 'Forecast hourly series unavailable' };
	}

	const slice6Probs = probs.slice(0, 6).map(Number).filter(Number.isFinite);
	const slice6Rain = rains.slice(0, 6).map(Number).filter(Number.isFinite);
	const slice24Probs = probs.slice(0, 24).map(Number).filter(Number.isFinite);
	const slice24Rain = rains.slice(0, 24).map(Number).filter(Number.isFinite);
	const slice24Et0 = et0s.slice(0, 24).map(Number).filter(Number.isFinite);

	const next6hRainProbPct = slice6Probs.length ? Math.round(Math.max(...slice6Probs)) : 0;
	const next6hRainMm = Number(slice6Rain.reduce((a, b) => a + b, 0).toFixed(1));
	const next24hRainProbPct = slice24Probs.length ? Math.round(Math.max(...slice24Probs)) : 0;
	const next24hRainMm = Number(slice24Rain.reduce((a, b) => a + b, 0).toFixed(1));
	const et0TodayMm = slice24Et0.length
		? Number(slice24Et0.reduce((a, b) => a + b, 0).toFixed(1))
		: null;

	const dailyDates = Array.isArray(daily.time) ? daily.time : [];
	const dailyRainSum = Array.isArray(daily.precipitation_sum) ? daily.precipitation_sum : [];
	const dailyRainProb = Array.isArray(daily.precipitation_probability_max)
		? daily.precipitation_probability_max
		: [];
	const dailyTMax = Array.isArray(daily.temperature_2m_max) ? daily.temperature_2m_max : [];
	const dailyTMin = Array.isArray(daily.temperature_2m_min) ? daily.temperature_2m_min : [];
	const dailyWindMax = Array.isArray(daily.wind_speed_10m_max) ? daily.wind_speed_10m_max : [];
	const dailyEt0 = Array.isArray(daily.et0_fao_evapotranspiration)
		? daily.et0_fao_evapotranspiration
		: [];

	const dailyOutlook = dailyDates.slice(0, 5).map((dateStr, idx) => ({
		date: dateStr,
		rainMm: Number(Number(dailyRainSum[idx] ?? 0).toFixed(1)),
		rainProbPct: Math.round(Number(dailyRainProb[idx] ?? 0)),
		tempMaxC: dailyTMax[idx] !== undefined && dailyTMax[idx] !== null ? Number(Number(dailyTMax[idx]).toFixed(1)) : null,
		tempMinC: dailyTMin[idx] !== undefined && dailyTMin[idx] !== null ? Number(Number(dailyTMin[idx]).toFixed(1)) : null,
		windMaxKmh: dailyWindMax[idx] !== undefined && dailyWindMax[idx] !== null ? Math.round(Number(dailyWindMax[idx])) : null,
		et0Mm: dailyEt0[idx] !== undefined && dailyEt0[idx] !== null ? Number(Number(dailyEt0[idx]).toFixed(1)) : null
	}));

	const next5dRainTotalMm =
		dailyOutlook.length > 0
			? Number(dailyOutlook.reduce((sum, d) => sum + d.rainMm, 0).toFixed(1))
			: next24hRainMm;

	const dryDaysAhead =
		dailyOutlook.length > 0
			? dailyOutlook.filter((d) => d.rainMm < 1.0 && d.rainProbPct < 35).length
			: next24hRainProbPct < 35 && next24hRainMm < 1.0
				? 1
				: 0;
	const rainyDaysAhead =
		dailyOutlook.length > 0
			? dailyOutlook.filter((d) => d.rainMm >= 2.0 || d.rainProbPct >= 55).length
			: next24hRainProbPct >= 55 || next24hRainMm >= 2.0
				? 1
				: 0;

	const validTMax = dailyOutlook.map((d) => d.tempMaxC).filter((v) => v !== null);
	const validTMin = dailyOutlook.map((d) => d.tempMinC).filter((v) => v !== null);
	const validWind = dailyOutlook.map((d) => d.windMaxKmh).filter((v) => v !== null);

	const maxTempNext5dC = validTMax.length ? Number(Math.max(...validTMax).toFixed(1)) : null;
	const minTempNext5dC = validTMin.length ? Number(Math.min(...validTMin).toFixed(1)) : null;
	const maxWindNext5dKmh = validWind.length ? Math.max(...validWind) : null;

	const rainExpectedSoon = next6hRainProbPct >= 60 || next6hRainMm >= 2.0;
	const heavyRainRisk = dailyOutlook.some((d) => d.rainMm >= 20 || (d.rainProbPct >= 80 && d.rainMm >= 10));
	const drySpellRisk =
		dailyOutlook.length >= 3
			? next5dRainTotalMm < 2.0 && dryDaysAhead >= Math.min(4, dailyOutlook.length)
			: !rainExpectedSoon && next24hRainProbPct < 30 && next24hRainMm < 1.0;
	const heatStressRisk = maxTempNext5dC !== null && maxTempNext5dC >= 38;
	const highWindRisk = maxWindNext5dKmh !== null && maxWindNext5dKmh >= 35;

	const weatherGuidance = buildWeatherGuidance({
		rainExpectedSoon,
		heavyRainRisk,
		drySpellRisk,
		heatStressRisk,
		highWindRisk,
		next6hRainProbPct,
		next6hRainMm,
		next5dRainTotalMm,
		dryDaysAhead,
		rainyDaysAhead,
		maxTempNext5dC,
		et0TodayMm
	});

	return {
		available: true,
		provider: 'Open-Meteo (Free Weather API)',
		locationLabel,
		next6hRainProbPct,
		next6hRainMm,
		next24hRainProbPct,
		next24hRainMm,
		next5dRainTotalMm,
		dryDaysAhead,
		rainyDaysAhead,
		maxTempNext5dC,
		minTempNext5dC,
		maxWindNext5dKmh,
		et0TodayMm,
		rainExpectedSoon,
		heavyRainRisk,
		drySpellRisk,
		heatStressRisk,
		highWindRisk,
		dailyOutlook,
		weatherGuidance,
		fetchedAt: new Date().toISOString()
	};
}

/**
 * Return cached forecast instantaneously (used on low-latency ESP32 /api/pump/command polls).
 */
export function getCachedWeatherForecast(settings) {
	const loc = resolveFarmLocation(settings?.farmLocation);
	if (loc.lat === null || loc.lon === null) return null;
	const entry = weatherCache.get(getCacheKey(loc.lat, loc.lon));
	if (!entry) return null;
	if (Date.now() - entry.ts > CACHE_TTL_MS * 2) return null;
	return entry.data;
}

/**
 * Fetch 5-day hourly + daily Open-Meteo weather forecast for the farmer's region
 * with zero API key or extra field weather hardware required.
 */
export async function getWeatherForecastForSettings(settings, { fetchFn = fetch, skipCache = false } = {}) {
	const loc = resolveFarmLocation(settings?.farmLocation);
	if (loc.lat === null || loc.lon === null) {
		return { available: false, reason: 'Farm location not configured' };
	}

	// Avoid external network calls in Vitest unless custom fetchFn is injected
	if (process.env.NODE_ENV === 'test' && fetchFn === fetch) {
		return { available: false, reason: 'Skipped external weather fetch in test mode' };
	}

	const key = getCacheKey(loc.lat, loc.lon);
	const cached = weatherCache.get(key);
	if (!skipCache && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
		return cached.data;
	}

	const url =
		`https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(loc.lat)}` +
		`&longitude=${encodeURIComponent(loc.lon)}` +
		`&hourly=precipitation_probability,precipitation,et0_fao_evapotranspiration` +
		`&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,et0_fao_evapotranspiration` +
		`&forecast_days=5&timezone=auto`;

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), 4000);
	try {
		const res = await fetchFn(url, { signal: controller.signal });
		if (!res.ok) {
			return cached?.data || { available: false, reason: `Weather API HTTP ${res.status}` };
		}
		const payload = await res.json();
		const summary = summarizeOpenMeteoForecast(payload, loc.label);
		if (summary.available) {
			weatherCache.set(key, { ts: Date.now(), data: summary });
		}
		return summary;
	} catch (err) {
		return cached?.data || { available: false, reason: err?.message || 'Weather API unreachable' };
	} finally {
		clearTimeout(timer);
	}
}
