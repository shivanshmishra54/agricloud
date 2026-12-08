import { json } from '@sveltejs/kit';
import { getCorsHeaders, isModeSwitchAllowed } from '$backend/services/config.js';
import {
	getSettings,
	getStorageInfo,
	getDevices,
	getPlots,
	getSensors,
	getReadings,
	getIrrigationEvents,
	getAlerts
} from '$backend/services/store.js';
import { computeDeviceConnectivity } from '$backend/services/alerts.js';
import { generateRuleBasedAdvisory, getMlAdvisory } from '$backend/services/advisory.js';
import { ensureMockDataSeeded } from '$backend/services/mockData.js';
import { SUGARCANE_GROWTH_STAGES } from '$backend/services/defaults.js';
import {
	SOIL_TYPES,
	SUGARCANE_VARIETIES,
	FARM_LOCATIONS,
	computeRecommendedThresholds,
	computePlantingTimeline
} from '$backend/services/agronomy.js';
import { getWeatherForecastForSettings } from '$backend/services/weather.js';
import { computePumpRuntimeSummary, evaluatePumpControl } from '$backend/services/pumpControl.js';

export const GET = async ({ url, request }) => {
	const headers = getCorsHeaders(request);
	try {
		const settings = await getSettings();
		const activeMode = settings.mode === 'MOCK' ? 'MOCK' : 'LIVE';
		const limit = Math.max(10, Math.min(500, parseInt(url.searchParams.get('limit') || '60', 10)));

		// Auto-seed demo dataset ONLY in MOCK mode when no MOCK readings exist yet
		if (activeMode === 'MOCK') {
			await ensureMockDataSeeded();
		}

		const [storage, devicesRaw, plots, sensors, readings, irrigationEvents, alerts, weatherForecast] =
			await Promise.all([
				getStorageInfo(),
				getDevices(),
				getPlots(),
				getSensors(),
				getReadings({ dataSource: activeMode, limit }),
				getIrrigationEvents({ dataSource: activeMode, limit: 50 }),
				getAlerts({ dataSource: activeMode, limit: 100 }),
				getWeatherForecastForSettings(settings)
			]);

		const devices = devicesRaw.map((d) => {
			const conn = computeDeviceConnectivity(d, settings.deviceOfflineTimeoutSec || 120);
			return {
				...d,
				connectivity: activeMode === 'MOCK' ? { ...conn, status: 'MOCK_SIMULATED' } : conn
			};
		});

		const latestReading = readings[0] || null;
		const previousReading = readings[1] || null;
		const plantingTimeline = computePlantingTimeline(settings.plantingDate);
		const pumpRuntime = computePumpRuntimeSummary(readings, settings);
		const pumpEvaluation = evaluatePumpControl(latestReading, previousReading, settings, {
			weatherForecast,
			recentReadings: readings
		});

		const ruleAdvisory = generateRuleBasedAdvisory({
			latestReading,
			plots,
			settings,
			weatherForecast
		});

		const mlAdvisory = await getMlAdvisory({
			latestReading,
			previousReading,
			readings: readings.slice(0, 12),
			activeMode,
			settings,
			weatherForecast
		});

		return json(
			{
				ok: true,
				mode: activeMode,
				modeSwitchAllowed: isModeSwitchAllowed(),
				storage,
				settings,
				growthStages: SUGARCANE_GROWTH_STAGES,
				agronomyCatalog: {
					soilTypes: SOIL_TYPES,
					varieties: SUGARCANE_VARIETIES,
					locations: FARM_LOCATIONS
				},
				recommendedThresholds: computeRecommendedThresholds(settings),
				plantingTimeline,
				pumpRuntime: {
					...pumpRuntime,
					safetyCutoffTriggered: Boolean(pumpEvaluation.safetyCutoffTriggered),
					pausedForRain: Boolean(pumpEvaluation.pausedForRain)
				},
				weatherForecast,
				devices,
				plots,
				sensors,
				latestReading,
				readings,
				irrigationEvents,
				alerts,
				ruleAdvisory,
				mlAdvisory
			},
			{ headers }
		);
	} catch (err) {
		console.error('GET /api/dashboard error', err);
		return json({ ok: false, error: err.message }, { status: 500, headers });
	}
};
