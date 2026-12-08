/**
 * Shared safety-gated pump/relay evaluation helper used by telemetry ingestion
 * and lightweight ESP32 fast-command polling (/api/pump/command).
 */

export const VALID_PUMP_CONTROL_MODES = ['AUTO', 'MANUAL_ON', 'MANUAL_OFF'];

const MAX_TELEMETRY_STEP_MIN = 10;

/**
 * Compute daily pump runtime (minutes today) and current continuous ON streak
 * purely from telemetry history timestamps, capping gaps so offline intervals never inflate totals.
 */
export function computePumpRuntimeSummary(readingsDesc = [], settings = {}, nowDate = new Date()) {
	const maxAutoRuntimeMin = Number(settings?.maxPumpRuntimeMin ?? 30);
	const list = [...(readingsDesc || [])]
		.filter((r) => r && r.timestamp)
		.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

	if (list.length === 0) {
		return {
			runtimeTodayMin: 0,
			currentRunMin: 0,
			maxAutoRuntimeMin,
			lastPumpStatus: 'UNKNOWN'
		};
	}

	const refMs = nowDate instanceof Date ? nowDate.getTime() : Date.now();
	const todayIsoPrefix = new Date(refMs).toISOString().slice(0, 10);

	let runtimeTodayMin = 0;
	let currentRunMin = 0;

	for (let i = 0; i < list.length; i++) {
		const curr = list[i];
		const currOn = String(curr?.pump?.status || '').toUpperCase() === 'ON';
		const currMs = new Date(curr.timestamp).getTime();
		if (!Number.isFinite(currMs)) continue;

		let stepMin = 0.5;
		if (i > 0) {
			const prevMs = new Date(list[i - 1].timestamp).getTime();
			if (Number.isFinite(prevMs) && currMs > prevMs) {
				stepMin = Math.min(MAX_TELEMETRY_STEP_MIN, (currMs - prevMs) / 60000);
			}
		}

		if (currOn) {
			currentRunMin += stepMin;
			if (new Date(currMs).toISOString().slice(0, 10) === todayIsoPrefix) {
				runtimeTodayMin += stepMin;
			}
		} else {
			currentRunMin = 0;
		}
	}

	const latest = list[list.length - 1];
	const lastPumpStatus = String(latest?.pump?.status || 'UNKNOWN').toUpperCase();

	return {
		runtimeTodayMin: Math.round(runtimeTodayMin),
		currentRunMin: Number(currentRunMin.toFixed(1)),
		maxAutoRuntimeMin,
		lastPumpStatus
	};
}

export function evaluatePumpControl(latestReading, previousReading, settings, options = {}) {
	const automationAllowed = Boolean(
		settings?.pumpAutomationEnabled &&
			settings?.hardwareConfirmed &&
			settings?.powerSupplyVerified
	);

	let controlMode = VALID_PUMP_CONTROL_MODES.includes(settings?.pumpControlMode)
		? settings.pumpControlMode
		: 'AUTO';

	if (!automationAllowed) {
		return {
			pumpAutomationEnabled: false,
			pumpControlMode: 'AUTO',
			recommendedPumpState: 'OFF',
			reason: 'Pump automation locked pending hardware safety confirmation.'
		};
	}

	if (controlMode === 'MANUAL_ON') {
		return {
			pumpAutomationEnabled: true,
			pumpControlMode: 'MANUAL_ON',
			recommendedPumpState: 'ON',
			reason: 'Manual override active: Pump ON requested from dashboard or SehyoG AI.'
		};
	}

	if (controlMode === 'MANUAL_OFF') {
		return {
			pumpAutomationEnabled: true,
			pumpControlMode: 'MANUAL_OFF',
			recommendedPumpState: 'OFF',
			reason: 'Manual override active: Pump OFF requested from dashboard or SehyoG AI.'
		};
	}

	const calibratedMoistures = (latestReading?.soilSensors || [])
		.map((s) => s?.moisturePercentage)
		.filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)))
		.map(Number);

	if (calibratedMoistures.length === 0) {
		return {
			pumpAutomationEnabled: true,
			pumpControlMode: 'AUTO',
			recommendedPumpState: 'OFF',
			reason: 'No calibrated soil moisture reading available; pump held OFF for safety.'
		};
	}

	const avgMoisture =
		calibratedMoistures.reduce((sum, val) => sum + val, 0) / calibratedMoistures.length;
	const minPct = Number(settings?.thresholds?.moistureOptimalMinPct ?? 45);
	const lowPct = Number(settings?.thresholds?.moistureLowPct ?? 35);
	const rawMaxPct = Number(settings?.thresholds?.moistureOptimalMaxPct ?? 75);
	const maxPct = rawMaxPct > minPct ? rawMaxPct : minPct + 10;
	const prevPumpOn = String(previousReading?.pump?.status || '').toUpperCase() === 'ON';
	const weatherForecast = options?.weatherForecast || null;
	const skipRain = settings?.skipPumpOnRainForecast !== false;
	const runtimeReadings =
		options?.recentReadings || [previousReading, latestReading].filter(Boolean);
	const runtimeSummary = computePumpRuntimeSummary(runtimeReadings, settings);

	if (avgMoisture >= maxPct) {
		return {
			pumpAutomationEnabled: true,
			pumpControlMode: 'AUTO',
			recommendedPumpState: 'OFF',
			reason: `Auto mode: average calibrated moisture (${avgMoisture.toFixed(1)}%) reached upper target (${maxPct}%).`
		};
	}

	if (prevPumpOn && runtimeSummary.currentRunMin >= runtimeSummary.maxAutoRuntimeMin) {
		return {
			pumpAutomationEnabled: true,
			pumpControlMode: 'AUTO',
			recommendedPumpState: 'OFF',
			safetyCutoffTriggered: true,
			reason: `Auto safety stop: motor reached max continuous runtime limit (${runtimeSummary.maxAutoRuntimeMin} min).`
		};
	}

	if (avgMoisture < minPct) {
		if (skipRain && weatherForecast?.available && weatherForecast?.rainExpectedSoon && avgMoisture >= lowPct - 8) {
			return {
				pumpAutomationEnabled: true,
				pumpControlMode: 'AUTO',
				recommendedPumpState: 'OFF',
				pausedForRain: true,
				reason: `Auto mode paused: rain forecast within 6h (${weatherForecast.next6hRainProbPct}% chance, ${weatherForecast.next6hRainMm} mm).`
			};
		}
		return {
			pumpAutomationEnabled: true,
			pumpControlMode: 'AUTO',
			recommendedPumpState: 'ON',
			reason: `Auto mode: average calibrated moisture (${avgMoisture.toFixed(1)}%) is below target minimum (${minPct}%).`
		};
	}

	const heldState = prevPumpOn ? 'ON' : 'OFF';
	return {
		pumpAutomationEnabled: true,
		pumpControlMode: 'AUTO',
		recommendedPumpState: heldState,
		reason: `Auto mode: moisture (${avgMoisture.toFixed(1)}%) inside ${minPct}%–${maxPct}% hysteresis band; holding ${heldState}.`
	};
}
