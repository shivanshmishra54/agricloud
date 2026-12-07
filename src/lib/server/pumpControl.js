/**
 * Shared safety-gated pump/relay evaluation helper used by telemetry ingestion
 * and lightweight ESP32 fast-command polling (/api/pump/command).
 */

export const VALID_PUMP_CONTROL_MODES = ['AUTO', 'MANUAL_ON', 'MANUAL_OFF'];

export function evaluatePumpControl(latestReading, previousReading, settings) {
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
	const rawMaxPct = Number(settings?.thresholds?.moistureOptimalMaxPct ?? 75);
	const maxPct = rawMaxPct > minPct ? rawMaxPct : minPct + 10;
	const prevPumpOn = String(previousReading?.pump?.status || '').toUpperCase() === 'ON';

	if (avgMoisture < minPct) {
		return {
			pumpAutomationEnabled: true,
			pumpControlMode: 'AUTO',
			recommendedPumpState: 'ON',
			reason: `Auto mode: average calibrated moisture (${avgMoisture.toFixed(1)}%) is below target minimum (${minPct}%).`
		};
	}

	if (avgMoisture >= maxPct) {
		return {
			pumpAutomationEnabled: true,
			pumpControlMode: 'AUTO',
			recommendedPumpState: 'OFF',
			reason: `Auto mode: average calibrated moisture (${avgMoisture.toFixed(1)}%) reached upper target (${maxPct}%).`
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
