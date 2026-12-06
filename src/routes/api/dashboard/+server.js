import { json } from '@sveltejs/kit';
import { getCorsHeaders, isModeSwitchAllowed } from '$lib/server/config.js';
import {
	getSettings,
	getStorageInfo,
	getDevices,
	getPlots,
	getSensors,
	getReadings,
	getIrrigationEvents,
	getAlerts
} from '$lib/server/store.js';
import { computeDeviceConnectivity } from '$lib/server/alerts.js';
import { generateRuleBasedAdvisory, getMlAdvisory } from '$lib/server/advisory.js';
import { ensureMockDataSeeded } from '$lib/server/mockData.js';
import { SUGARCANE_GROWTH_STAGES } from '$lib/server/defaults.js';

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

		const [storage, devicesRaw, plots, sensors, readings, irrigationEvents, alerts] =
			await Promise.all([
				getStorageInfo(),
				getDevices(),
				getPlots(),
				getSensors(),
				getReadings({ dataSource: activeMode, limit }),
				getIrrigationEvents({ dataSource: activeMode, limit: 50 }),
				getAlerts({ dataSource: activeMode, limit: 100 })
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

		const ruleAdvisory = generateRuleBasedAdvisory({
			latestReading,
			plots,
			settings
		});

		const mlAdvisory = await getMlAdvisory({
			latestReading,
			previousReading,
			readings: readings.slice(0, 12),
			activeMode,
			settings
		});

		return json(
			{
				ok: true,
				mode: activeMode,
				modeSwitchAllowed: isModeSwitchAllowed(),
				storage,
				settings,
				growthStages: SUGARCANE_GROWTH_STAGES,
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
