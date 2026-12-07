import { json } from '@sveltejs/kit';
import { getCorsHeaders, isModeSwitchAllowed } from '$lib/server/config.js';
import { getSettings, updateSettings } from '$lib/server/store.js';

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
				modeSwitchAllowed: isModeSwitchAllowed()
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

		const updates = {};
		if (body.threshold !== undefined) updates.threshold = Number(body.threshold);
		if (body.systemStatus !== undefined) updates.systemStatus = Number(body.systemStatus);
		if (body.plant !== undefined) updates.selectedPlant = body.plant;
		if (body.cropGrowthStage !== undefined) {
			updates.cropGrowthStage = String(body.cropGrowthStage).toUpperCase();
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
