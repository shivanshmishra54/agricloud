import { json } from '@sveltejs/kit';
import { getCorsHeaders, isModeSwitchAllowed } from '$backend/services/config.js';
import { getSettings, updateSettings } from '$backend/services/store.js';
import {
	SOIL_TYPES,
	SUGARCANE_VARIETIES,
	FARM_LOCATIONS,
	getSoilTypeProfile,
	getSugarcaneVarietyProfile,
	resolveFarmLocation,
	computeRecommendedThresholds,
	computePlantingTimeline
} from '$backend/services/agronomy.js';

export const OPTIONS = async ({ request }) => {
	return new Response(null, { status: 204, headers: getCorsHeaders(request) });
};

export const GET = async ({ request }) => {
	const headers = getCorsHeaders(request);
	try {
		const settings = await getSettings();
		return json(
			{
				...settings,
				modeSwitchAllowed: isModeSwitchAllowed(),
				agronomyCatalog: {
					soilTypes: SOIL_TYPES,
					varieties: SUGARCANE_VARIETIES,
					locations: FARM_LOCATIONS
				},
				recommendedThresholds: computeRecommendedThresholds(settings),
				plantingTimeline: computePlantingTimeline(settings.plantingDate)
			},
			{ headers }
		);
	} catch (err) {
		return json({ ok: false, error: String(err) }, { status: 500, headers });
	}
};

export const POST = async ({ request }) => {
	const headers = getCorsHeaders(request);
	try {
		const body = await request.json();
		if (!body || typeof body !== 'object') {
			return json({ ok: false, error: 'Invalid JSON payload' }, { status: 400, headers });
		}

		const current = await getSettings();
		const updates = {};
		if (body.threshold !== undefined) updates.threshold = Number(body.threshold);
		if (body.systemStatus !== undefined) updates.systemStatus = Number(body.systemStatus);
		if (body.plant !== undefined) updates.selectedPlant = body.plant;
		if (body.cropGrowthStage !== undefined) {
			updates.cropGrowthStage = String(body.cropGrowthStage).toUpperCase();
		}
		if (body.soilType !== undefined) {
			updates.soilType = getSoilTypeProfile(String(body.soilType).toUpperCase()).id;
		}
		if (body.sugarcaneVariety !== undefined) {
			updates.sugarcaneVariety = getSugarcaneVarietyProfile(
				String(body.sugarcaneVariety).toUpperCase()
			).id;
		}
		if (body.farmLocation !== undefined && typeof body.farmLocation === 'object') {
			const resolved = resolveFarmLocation(body.farmLocation);
			updates.farmLocation = {
				id: resolved.id,
				label: resolved.label,
				lat: resolved.lat,
				lon: resolved.lon
			};
		}
		if (body.skipPumpOnRainForecast !== undefined) {
			updates.skipPumpOnRainForecast = Boolean(body.skipPumpOnRainForecast);
		}
		if (body.autoStageFromPlanting !== undefined) {
			updates.autoStageFromPlanting = Boolean(body.autoStageFromPlanting);
		}
		if (body.plantingDate !== undefined) {
			if (!body.plantingDate) {
				updates.plantingDate = null;
			} else {
				const tl = computePlantingTimeline(String(body.plantingDate));
				if (tl) {
					updates.plantingDate = tl.plantingDate;
					const shouldAutoStage =
						updates.autoStageFromPlanting !== undefined
							? updates.autoStageFromPlanting
							: current.autoStageFromPlanting !== false;
					if (shouldAutoStage && body.cropGrowthStage === undefined) {
						updates.cropGrowthStage = tl.autoStageId;
					}
				}
			}
		}
		if (body.maxPumpRuntimeMin !== undefined) {
			const mins = Number(body.maxPumpRuntimeMin);
			if (Number.isFinite(mins) && mins >= 5 && mins <= 240) {
				updates.maxPumpRuntimeMin = Math.round(mins);
			}
		}
		if (body.deviceOfflineTimeoutSec !== undefined) {
			const timeout = Number(body.deviceOfflineTimeoutSec);
			if (Number.isFinite(timeout) && timeout >= 10 && timeout <= 86400) {
				updates.deviceOfflineTimeoutSec = timeout;
			}
		}
		if (body.hardwareConfirmed !== undefined) {
			updates.hardwareConfirmed = Boolean(body.hardwareConfirmed);
		}
		if (body.powerSupplyVerified !== undefined) {
			updates.powerSupplyVerified = Boolean(body.powerSupplyVerified);
		}
		if (body.pumpAutomationEnabled !== undefined) {
			updates.pumpAutomationEnabled = Boolean(body.pumpAutomationEnabled);
		}
		if (body.pumpControlMode !== undefined) {
			const modeVal = String(body.pumpControlMode).trim().toUpperCase();
			if (!['AUTO', 'MANUAL_ON', 'MANUAL_OFF'].includes(modeVal)) {
				return json({ ok: false, error: 'pumpControlMode must be AUTO, MANUAL_ON, or MANUAL_OFF' }, { status: 400 });
			}
			updates.pumpControlMode = modeVal;
		}
		if (body.thresholds && typeof body.thresholds === 'object') {
			const t = body.thresholds;
			const cleanThresholds = {};
			for (const key of [
				'moistureLowPct',
				'moistureOptimalMinPct',
				'moistureOptimalMaxPct',
				'moistureHighPct',
				'rawDryThreshold',
				'rawWetThreshold',
				'tempHighC',
				'tempLowC',
				'humidityLowPct',
				'humidityHighPct',
				'flowMaxLpm'
			]) {
				if (t[key] !== undefined && Number.isFinite(Number(t[key]))) {
					cleanThresholds[key] = Number(t[key]);
				}
			}
			if (t.calibrated !== undefined) cleanThresholds.calibrated = Boolean(t.calibrated);
			updates.thresholds = cleanThresholds;
		}
		if (body.applyRecommendedThresholds === true) {
			updates.thresholds = {
				...(updates.thresholds || {}),
				...computeRecommendedThresholds({
					cropGrowthStage: updates.cropGrowthStage || current.cropGrowthStage,
					soilType: updates.soilType || current.soilType,
					sugarcaneVariety: updates.sugarcaneVariety || current.sugarcaneVariety
				})
			};
		}
		if (body.mode !== undefined && isModeSwitchAllowed()) {
			const mode = String(body.mode).toUpperCase();
			if (mode === 'LIVE' || mode === 'MOCK') {
				updates.mode = mode;
			}
		}

		const saved = await updateSettings(updates);
		return json({ ok: true, settings: saved }, { headers });
	} catch (err) {
		return json({ ok: false, error: String(err) }, { status: 500, headers });
	}
};
