/**
 * Payload validation and calibration helpers for AgriCloud.
 */

const VALID_PUMP_STATUSES = new Set(['ON', 'OFF', 'UNKNOWN']);
const VALID_DATA_SOURCES = new Set(['LIVE', 'MOCK']);
const VALID_MULCH_STATUSES = new Set(['MULCHED', 'NON_MULCHED', 'UNASSIGNED']);
const VALID_GROWTH_STAGES = new Set([
	'GERMINATION',
	'TILLERING',
	'GRAND_GROWTH',
	'MATURITY_RIPENING'
]);

function isFiniteNum(v) {
	return typeof v === 'number' && Number.isFinite(v);
}

function toNullableNum(v) {
	if (v === null || v === undefined || v === '') return null;
	const n = Number(v);
	return Number.isFinite(n) ? n : NaN;
}

export function normalizePumpStatus(status) {
	if (status === 1 || status === '1' || status === true) return 'ON';
	if (status === 0 || status === '0' || status === false) return 'OFF';
	if (typeof status === 'string') {
		const upper = status.trim().toUpperCase();
		if (VALID_PUMP_STATUSES.has(upper)) return upper;
	}
	return 'UNKNOWN';
}

/**
 * Computes calibrated soil moisture percentage from a raw ADC value.
 * Returns null when calibration parameters are incomplete or unverified.
 */
export function computeCalibratedMoisture(rawValue, calibration) {
	if (!isFiniteNum(rawValue)) return null;
	if (!calibration || !calibration.isCalibrated) return null;
	const dryRaw = Number(calibration.dryRaw);
	const wetRaw = Number(calibration.wetRaw);
	if (!Number.isFinite(dryRaw) || !Number.isFinite(wetRaw) || dryRaw === wetRaw) {
		return null;
	}
	const pct = ((dryRaw - rawValue) / (dryRaw - wetRaw)) * 100;
	const clamped = Math.max(0, Math.min(100, pct));
	return Math.round(clamped * 10) / 10;
}

/**
 * Validates and normalizes ESP32 / mock telemetry payload matching docs/AGRICLOUD_IOT_INTEGRATION.md.
 */
export function validateTelemetryPayload(body, options = {}) {
	const errors = [];
	if (!body || typeof body !== 'object' || Array.isArray(body)) {
		return { valid: false, errors: ['Request body must be a JSON object'] };
	}

	const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
	if (!deviceId || deviceId.length > 64 || !/^[A-Za-z0-9_-]+$/.test(deviceId)) {
		errors.push('deviceId is required and must match [A-Za-z0-9_-]+ (1-64 chars)');
	}

	const defaultSource = options.defaultDataSource || 'LIVE';
	const dataSource = body.dataSource
		? String(body.dataSource).trim().toUpperCase()
		: defaultSource;
	if (!VALID_DATA_SOURCES.has(dataSource)) {
		errors.push('dataSource must be LIVE or MOCK');
	}

	// Timestamp handling: allow null/omitted -> server time; validate if provided
	let timestampIso = new Date().toISOString();
	let timestampSource = 'SERVER';
	if (body.timestamp !== null && body.timestamp !== undefined && body.timestamp !== '') {
		const parsed = new Date(body.timestamp);
		if (Number.isNaN(parsed.getTime())) {
			errors.push('timestamp must be a valid ISO-8601 date string or null');
		} else if (parsed.getUTCFullYear() < 2024) {
			// Unsynced ESP32 RTC/epoch fallback
			timestampSource = 'SERVER_CLOCK_FALLBACK';
		} else {
			timestampIso = parsed.toISOString();
			timestampSource = 'DEVICE';
		}
	}

	// Soil sensors array (configurable 1..8)
	if (!Array.isArray(body.soilSensors) || body.soilSensors.length === 0) {
		errors.push('soilSensors must be a non-empty array');
	} else if (body.soilSensors.length > 8) {
		errors.push('soilSensors cannot exceed 8 entries');
	}

	const normalizedSoil = [];
	if (Array.isArray(body.soilSensors)) {
		const seenIds = new Set();
		body.soilSensors.forEach((sensor, idx) => {
			if (!sensor || typeof sensor !== 'object') {
				errors.push(`soilSensors[${idx}] must be an object`);
				return;
			}
			const sensorId = typeof sensor.sensorId === 'string' ? sensor.sensorId.trim() : '';
			if (!sensorId || sensorId.length > 48 || !/^[A-Za-z0-9_-]+$/.test(sensorId)) {
				errors.push(`soilSensors[${idx}].sensorId is invalid`);
				return;
			}
			if (seenIds.has(sensorId)) {
				errors.push(`Duplicate sensorId "${sensorId}" in soilSensors`);
				return;
			}
			seenIds.add(sensorId);

			const rawValue = toNullableNum(sensor.rawValue);
			const moisturePercentage = toNullableNum(sensor.moisturePercentage);
			const depthCm = toNullableNum(sensor.depthCm);

			if (Number.isNaN(rawValue) || (rawValue !== null && (rawValue < 0 || rawValue > 4095))) {
				errors.push(`soilSensors[${idx}].rawValue must be between 0 and 4095 or null`);
			}
			if (
				Number.isNaN(moisturePercentage) ||
				(moisturePercentage !== null && (moisturePercentage < 0 || moisturePercentage > 100))
			) {
				errors.push(`soilSensors[${idx}].moisturePercentage must be between 0 and 100 or null`);
			}
			if (rawValue === null && moisturePercentage === null) {
				// Allow disconnected sensor marker only if explicitly marked offline, otherwise still record null with warning
			}
			if (Number.isNaN(depthCm) || (depthCm !== null && (depthCm < 0 || depthCm > 200))) {
				errors.push(`soilSensors[${idx}].depthCm must be between 0 and 200 or null`);
			}

			const plotId =
				sensor.plotId === null || sensor.plotId === undefined || sensor.plotId === ''
					? null
					: String(sensor.plotId).trim();

			normalizedSoil.push({
				sensorId,
				rawValue: Number.isNaN(rawValue) ? null : rawValue,
				moisturePercentage: Number.isNaN(moisturePercentage) ? null : moisturePercentage,
				plotId,
				depthCm: Number.isNaN(depthCm) ? null : depthCm
			});
		});
	}

	// Environment (DHT22)
	const envIn = body.environment && typeof body.environment === 'object' ? body.environment : {};
	const temperatureC = toNullableNum(envIn.temperatureC);
	const humidityPercentage = toNullableNum(envIn.humidityPercentage);

	if (
		Number.isNaN(temperatureC) ||
		(temperatureC !== null && (temperatureC < -40 || temperatureC > 80))
	) {
		errors.push('environment.temperatureC must be between -40 and 80 or null');
	}
	if (
		Number.isNaN(humidityPercentage) ||
		(humidityPercentage !== null && (humidityPercentage < 0 || humidityPercentage > 100))
	) {
		errors.push('environment.humidityPercentage must be between 0 and 100 or null');
	}

	// Water flow (YF-S201)
	const flowIn = body.waterFlow && typeof body.waterFlow === 'object' ? body.waterFlow : {};
	const pulseCount = toNullableNum(flowIn.pulseCount);
	const flowRate = toNullableNum(flowIn.flowRate);
	const totalLitres = toNullableNum(flowIn.totalLitres);

	if (Number.isNaN(pulseCount) || (pulseCount !== null && pulseCount < 0)) {
		errors.push('waterFlow.pulseCount must be >= 0 or null');
	}
	if (Number.isNaN(flowRate) || (flowRate !== null && (flowRate < 0 || flowRate > 100))) {
		errors.push('waterFlow.flowRate must be between 0 and 100 L/min or null');
	}
	if (Number.isNaN(totalLitres) || (totalLitres !== null && totalLitres < 0)) {
		errors.push('waterFlow.totalLitres must be >= 0 or null');
	}

	// Pump
	const pumpIn = body.pump && typeof body.pump === 'object' ? body.pump : {};
	const pumpStatus = normalizePumpStatus(pumpIn.status);
	if (
		pumpIn.status !== undefined &&
		pumpIn.status !== null &&
		typeof pumpIn.status === 'string' &&
		!VALID_PUMP_STATUSES.has(pumpIn.status.trim().toUpperCase())
	) {
		errors.push('pump.status must be ON, OFF, or UNKNOWN');
	}

	if (errors.length > 0) {
		return { valid: false, errors };
	}

	return {
		valid: true,
		errors: [],
		data: {
			deviceId,
			firmwareVersion:
				typeof body.firmwareVersion === 'string' && body.firmwareVersion.trim()
					? body.firmwareVersion.trim().slice(0, 32)
					: null,
			timestamp: timestampIso,
			timestampSource,
			dataSource,
			soilSensors: normalizedSoil,
			environment: {
				temperatureC: Number.isNaN(temperatureC) ? null : temperatureC,
				humidityPercentage: Number.isNaN(humidityPercentage) ? null : humidityPercentage
			},
			waterFlow: {
				pulseCount: Number.isNaN(pulseCount) ? null : pulseCount,
				flowRate: Number.isNaN(flowRate) ? null : flowRate,
				totalLitres: Number.isNaN(totalLitres) ? null : totalLitres
			},
			pump: {
				status: pumpStatus
			}
		}
	};
}

/**
 * Converts legacy single-sensor POST /api/update payloads into AgriCloud telemetry shape.
 */
export function adaptLegacyUpdatePayload(body) {
	if (!body || typeof body !== 'object') return null;
	if (Array.isArray(body.soilSensors)) {
		return body;
	}
	const rawMoisture = toNullableNum(body.moisture);
	const temp = toNullableNum(body.temperature);
	const hum = toNullableNum(body.humidity);
	const flowRate = toNullableNum(body.flowRate);
	const totalLitres = toNullableNum(body.totalLitres);

	return {
		deviceId: body.deviceId || 'AGRICLOUD_ESP32_01',
		timestamp: body.timestamp || null,
		dataSource: body.dataSource || 'LIVE',
		soilSensors: [
			{
				sensorId: body.sensorId || 'SOIL_01',
				rawValue: Number.isNaN(rawMoisture) ? null : rawMoisture,
				moisturePercentage: null,
				plotId: body.plotId || 'PLOT_01',
				depthCm: null
			}
		],
		environment: {
			temperatureC: Number.isNaN(temp) ? null : temp,
			humidityPercentage: Number.isNaN(hum) ? null : hum
		},
		waterFlow: {
			pulseCount: null,
			flowRate: Number.isNaN(flowRate) ? null : flowRate,
			totalLitres: Number.isNaN(totalLitres) ? null : totalLitres
		},
		pump: {
			status: normalizePumpStatus(body.pumpStatus)
		}
	};
}

export function validatePlotPayload(body) {
	const errors = [];
	if (!body || typeof body !== 'object') {
		return { valid: false, errors: ['Plot payload must be an object'] };
	}
	const plotId = typeof body.plotId === 'string' ? body.plotId.trim() : '';
	const plotName = typeof body.plotName === 'string' ? body.plotName.trim() : '';
	if (!plotId || !/^[A-Za-z0-9_-]+$/.test(plotId)) {
		errors.push('plotId is required and must be alphanumeric/underscore/hyphen');
	}
	if (!plotName) errors.push('plotName is required');

	const mulchingStatus = String(body.mulchingStatus || 'UNASSIGNED').toUpperCase();
	if (!VALID_MULCH_STATUSES.has(mulchingStatus)) {
		errors.push('mulchingStatus must be MULCHED, NON_MULCHED, or UNASSIGNED');
	}

	const cropGrowthStage = String(body.cropGrowthStage || 'TILLERING').toUpperCase();
	if (!VALID_GROWTH_STAGES.has(cropGrowthStage)) {
		errors.push('Invalid cropGrowthStage');
	}

	if (errors.length > 0) return { valid: false, errors };
	return {
		valid: true,
		errors: [],
		data: {
			plotId,
			plotName,
			plotType: typeof body.plotType === 'string' && body.plotType.trim() ? body.plotType.trim() : 'TESTBED',
			mulchingStatus,
			cropType: typeof body.cropType === 'string' && body.cropType.trim() ? body.cropType.trim() : 'Sugarcane',
			cropGrowthStage,
			notes: typeof body.notes === 'string' ? body.notes.trim() : ''
		}
	};
}

export function validateSensorConfigPayload(body) {
	const errors = [];
	if (!body || typeof body !== 'object') {
		return { valid: false, errors: ['Sensor payload must be an object'] };
	}
	const sensorId = typeof body.sensorId === 'string' ? body.sensorId.trim() : '';
	if (!sensorId) errors.push('sensorId is required');

	const depthCm = toNullableNum(body.depthCm);
	if (Number.isNaN(depthCm) || (depthCm !== null && (depthCm < 0 || depthCm > 200))) {
		errors.push('depthCm must be between 0 and 200 or null');
	}

	let calibration = undefined;
	if (body.calibration && typeof body.calibration === 'object') {
		const dryRaw = toNullableNum(body.calibration.dryRaw);
		const wetRaw = toNullableNum(body.calibration.wetRaw);
		const pulsesPerLitre = toNullableNum(body.calibration.pulsesPerLitre);
		if (Number.isNaN(dryRaw) || (dryRaw !== null && (dryRaw < 0 || dryRaw > 4095))) {
			errors.push('calibration.dryRaw must be 0..4095 or null');
		}
		if (Number.isNaN(wetRaw) || (wetRaw !== null && (wetRaw < 0 || wetRaw > 4095))) {
			errors.push('calibration.wetRaw must be 0..4095 or null');
		}
		if (
			dryRaw !== null &&
			wetRaw !== null &&
			!Number.isNaN(dryRaw) &&
			!Number.isNaN(wetRaw) &&
			dryRaw === wetRaw
		) {
			errors.push('calibration.dryRaw and calibration.wetRaw cannot be equal');
		}
		if (
			Number.isNaN(pulsesPerLitre) ||
			(pulsesPerLitre !== null && (pulsesPerLitre <= 0 || pulsesPerLitre > 10000))
		) {
			errors.push('calibration.pulsesPerLitre must be > 0 and <= 10000 or null');
		}
		calibration = {
			...body.calibration,
			dryRaw: Number.isNaN(dryRaw) ? null : dryRaw,
			wetRaw: Number.isNaN(wetRaw) ? null : wetRaw,
			pulsesPerLitre: Number.isNaN(pulsesPerLitre) ? null : pulsesPerLitre,
			isCalibrated: Boolean(body.calibration.isCalibrated)
		};
	}

	if (errors.length > 0) return { valid: false, errors };
	return {
		valid: true,
		errors: [],
		data: {
			sensorId,
			label: typeof body.label === 'string' ? body.label.trim() : undefined,
			plotId:
				body.plotId === null || body.plotId === ''
					? null
					: typeof body.plotId === 'string'
						? body.plotId.trim()
						: undefined,
			depthCm: Number.isNaN(depthCm) ? null : depthCm,
			calibration
		}
	};
}
