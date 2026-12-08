import fs from 'node:fs';
import path from 'node:path';
import { getLatestMlReport } from './store.js';
import {
	getSoilTypeProfile,
	getSugarcaneVarietyProfile,
	resolveFarmLocation,
	computePlantingTimeline
} from './agronomy.js';

const ACTIVE_SENSOR_IDS = ['SOIL_01', 'SOIL_02'];

const STAGE_ENCODING = {
	UNKNOWN: 0.0,
	GERMINATION: 1.0,
	TILLERING: 2.0,
	GRAND_GROWTH: 3.0,
	MATURITY_RIPENING: 4.0
};

const STAGE_PROFILES = {
	UNKNOWN: {
		id: 'UNKNOWN',
		label: 'Growth Stage Not Set (Default Conservative Profile)',
		lowPct: 35,
		optimalMinPct: 45,
		optimalMaxPct: 75,
		notes: 'Configure sugarcane growth stage in Settings for stage-aware agronomic context.'
	},
	GERMINATION: {
		id: 'GERMINATION',
		label: 'Germination & Emergence (0–45 days)',
		lowPct: 45,
		optimalMinPct: 55,
		optimalMaxPct: 78,
		notes: 'Young buds need steady topsoil moisture without waterlogging.'
	},
	TILLERING: {
		id: 'TILLERING',
		label: 'Tillering / Formative Stage (45–120 days)',
		lowPct: 40,
		optimalMinPct: 50,
		optimalMaxPct: 78,
		notes: 'Moisture-sensitive formative phase; shoot count depends on avoiding deficit stress.'
	},
	GRAND_GROWTH: {
		id: 'GRAND_GROWTH',
		label: 'Grand Growth Phase (120–240 days)',
		lowPct: 38,
		optimalMinPct: 48,
		optimalMaxPct: 75,
		notes: 'Peak stalk elongation and canopy evapotranspiration demand.'
	},
	MATURITY_RIPENING: {
		id: 'MATURITY_RIPENING',
		label: 'Maturity & Ripening (240–360 days)',
		lowPct: 28,
		optimalMinPct: 35,
		optimalMaxPct: 62,
		notes: 'Mild drying supports sucrose accumulation; avoid over-irrigation.'
	}
};

function filterActiveSoilSensors(soilSensors = []) {
	return (soilSensors || []).filter((s) => s && ACTIVE_SENSOR_IDS.includes(s.sensorId));
}

function resolveStageKey(latestReading, plots = [], settings = {}) {
	if (settings?.cropGrowthStage && STAGE_PROFILES[settings.cropGrowthStage]) {
		return settings.cropGrowthStage;
	}
	const plotStage = (plots || []).find((p) => p?.cropGrowthStage && STAGE_PROFILES[p.cropGrowthStage])?.cropGrowthStage;
	if (plotStage) return plotStage;
	if (latestReading?.cropGrowthStage && STAGE_PROFILES[latestReading.cropGrowthStage]) {
		return latestReading.cropGrowthStage;
	}
	return 'UNKNOWN';
}

function buildMissingInfoList(latestReading, activeSensors, stageKey) {
	const missing = [];
	const s1 = activeSensors.find((s) => s.sensorId === 'SOIL_01');
	const s2 = activeSensors.find((s) => s.sensorId === 'SOIL_02');

	if (!s1) {
		missing.push('Soil Moisture Sensor 1 (SOIL_01) reading is unavailable.');
	} else if (s1.moisturePercentage === null || s1.moisturePercentage === undefined) {
		missing.push('SOIL_01 has raw ADC only; dry/wet calibration is required for calibrated moisture %.');
	}

	if (!s2) {
		missing.push('Soil Moisture Sensor 2 (SOIL_02) reading is unavailable.');
	} else if (s2.moisturePercentage === null || s2.moisturePercentage === undefined) {
		missing.push('SOIL_02 has raw ADC only; dry/wet calibration is required for calibrated moisture %.');
	}

	const env = latestReading?.environment || {};
	if (env.temperatureC === null || env.temperatureC === undefined) {
		missing.push('DHT22 temperature reading is unavailable.');
	}
	if (env.humidityPercentage === null || env.humidityPercentage === undefined) {
		missing.push('DHT22 humidity reading is unavailable in current telemetry.');
	}
	if (stageKey === 'UNKNOWN') {
		missing.push('Sugarcane crop growth stage is not configured; using default configurable thresholds.');
	}
	return missing;
}

/**
 * Generates a transparent sugarcane-specific rule-based advisory from the 2 active soil sensors,
 * DHT22 temperature (+ conditional humidity), and relay status. Never fabricates flow or rain inputs.
 */
export function generateRuleBasedAdvisory({
	latestReading,
	plots = [],
	settings,
	weatherForecast = null
}) {
	const stageKey = resolveStageKey(latestReading, plots, settings);
	const stageProfile = STAGE_PROFILES[stageKey] || STAGE_PROFILES.UNKNOWN;
	const soilProfile = getSoilTypeProfile(settings?.soilType);
	const varietyProfile = getSugarcaneVarietyProfile(settings?.sugarcaneVariety);
	const locationProfile = resolveFarmLocation(settings?.farmLocation);
	const plantingTimeline = computePlantingTimeline(settings?.plantingDate);
	const agronomyProfile = {
		soilTypeId: soilProfile.id,
		soilTypeLabel: soilProfile.label,
		varietyId: varietyProfile.id,
		varietyLabel: varietyProfile.label,
		locationId: locationProfile.id,
		locationLabel: locationProfile.label,
		growthStageId: stageKey,
		growthStageLabel: stageProfile.label,
		plantingTimeline
	};

	if (!latestReading) {
		return {
			advisoryId: `adv_rule_${Date.now()}`,
			advisoryType: 'RULE_BASED',
			cropType: 'SUGARCANE',
			dataSource: settings?.mode || 'MOCK',
			soilCondition: 'INSUFFICIENT_DATA',
			recommendedAction: 'NO_ACTION',
			decision: 'Waiting for sugarcane field telemetry.',
			urgency: 'NONE',
			reason: 'No telemetry readings are available yet for SOIL_01, SOIL_02, or DHT22.',
			cropGrowthStage: stageKey,
			stageProfile,
			agronomyProfile,
			weatherForecast,
			pumpAutomationAllowed: false,
			missingInformation: ['No sensor readings received yet from ESP32 or demo dataset.'],
			limitations: [
				'Rule-based thresholds are baseline engineering defaults and require local field soil calibration.',
				'Current hardware prototype has no water-flow sensor or rain gauge.'
			],
			createdAt: new Date().toISOString()
		};
	}

	const activeSensors = filterActiveSoilSensors(latestReading.soilSensors);
	const calibratedSensors = activeSensors.filter(
		(s) => s.moisturePercentage !== null && s.moisturePercentage !== undefined
	);
	const missingInformation = buildMissingInfoList(latestReading, activeSensors, stageKey);

	const pumpLockNotice =
		settings?.mode === 'LIVE' &&
		settings?.hardwareConfirmed &&
		settings?.powerSupplyVerified &&
		settings?.pumpAutomationEnabled;

	if (calibratedSensors.length === 0) {
		return {
			advisoryId: `adv_rule_${Date.now()}`,
			advisoryType: 'RULE_BASED',
			cropType: 'SUGARCANE',
			dataSource: latestReading.dataSource || settings?.mode || 'LIVE',
			soilCondition: 'RAW_ONLY_UNVERIFIED',
			recommendedAction: 'WAIT_FOR_CALIBRATION',
			decision: 'Calibration required before threshold irrigation advice.',
			urgency: 'LOW',
			reason:
				'Only uncalibrated raw ADC readings are available for active soil sensors (SOIL_01/SOIL_02). Calibrate dry and wet endpoints per sensor in Settings before trusting moisture percentages.',
			cropGrowthStage: stageKey,
			stageProfile,
			agronomyProfile,
			weatherForecast,
			pumpAutomationAllowed: Boolean(pumpLockNotice),
			missingInformation,
			limitations: [
				'Cannot convert raw capacitive ADC counts to % VWC safely without sensor-specific dry/wet calibration.',
				'No rainfall or water-flow sensor inputs exist in the current hardware setup.'
			],
			createdAt: new Date().toISOString()
		};
	}

	const thresholds = settings?.thresholds || {};
	const lowThreshold = Number.isFinite(Number(thresholds.moistureLowPct))
		? Number(thresholds.moistureLowPct)
		: stageProfile.lowPct;
	const optMin = Number.isFinite(Number(thresholds.moistureOptimalMinPct))
		? Number(thresholds.moistureOptimalMinPct)
		: stageProfile.optimalMinPct;
	const optMax = Number.isFinite(Number(thresholds.moistureOptimalMaxPct))
		? Number(thresholds.moistureOptimalMaxPct)
		: stageProfile.optimalMaxPct;

	const s1 = activeSensors.find((s) => s.sensorId === 'SOIL_01') || null;
	const s2 = activeSensors.find((s) => s.sensorId === 'SOIL_02') || null;
	const avgMoisture =
		calibratedSensors.reduce((sum, s) => sum + s.moisturePercentage, 0) / calibratedSensors.length;
	const minSensor = [...calibratedSensors].sort(
		(a, b) => a.moisturePercentage - b.moisturePercentage
	)[0];

	const temp = latestReading.environment?.temperatureC ?? null;
	const hum = latestReading.environment?.humidityPercentage ?? null;
	const pumpStatus = latestReading.pump?.status || 'UNKNOWN';

	let soilCondition = 'OPTIMAL_RANGE';
	let recommendedAction = 'HOLD_IRRIGATION';
	let decision = 'Maintain current schedule (within optimal moisture band).';
	let urgency = 'LOW';
	const reasons = [];

	if (minSensor.moisturePercentage < lowThreshold - 8) {
		soilCondition = 'CRITICALLY_LOW_MOISTURE';
		recommendedAction = 'IRRIGATE_RECOMMENDED';
		decision = 'Irrigation recommended (critically low sugarcane root-zone moisture).';
		urgency = 'HIGH';
		reasons.push(
			`${minSensor.sensorId} is at ${minSensor.moisturePercentage.toFixed(1)}% (below critical sugarcane threshold ${(lowThreshold - 8).toFixed(0)}% for ${stageProfile.label}).`
		);
	} else if (minSensor.moisturePercentage < lowThreshold) {
		if (
			weatherForecast?.available &&
			weatherForecast?.rainExpectedSoon &&
			settings?.skipPumpOnRainForecast !== false
		) {
			soilCondition = 'LOW_MOISTURE';
			recommendedAction = 'SKIP_FOR_RAIN';
			decision = 'Rain expected soon — pause watering to save water & power.';
			urgency = 'LOW';
			reasons.push(
				`Moisture is ${minSensor.moisturePercentage.toFixed(1)}% (${lowThreshold}% threshold), but ${weatherForecast.next6hRainProbPct}% chance of rain (${weatherForecast.next6hRainMm} mm) expected within 6 hours.`
			);
		} else {
			soilCondition = 'LOW_MOISTURE';
			recommendedAction = 'IRRIGATE_RECOMMENDED';
			decision = 'Irrigation recommended (below configured moisture threshold).';
			urgency = 'MODERATE';
			reasons.push(
				`${minSensor.sensorId} is at ${minSensor.moisturePercentage.toFixed(1)}% (below configured ${lowThreshold}% threshold).`
			);
		}
	} else if (avgMoisture > optMax) {
		soilCondition = 'HIGH_MOISTURE';
		recommendedAction = 'HOLD_IRRIGATION';
		decision = 'Hold irrigation (moisture above upper target band).';
		urgency = 'LOW';
		reasons.push(
			`Average calibrated moisture across active sensors is ${avgMoisture.toFixed(1)}% (above ${optMax}% upper band). Avoid waterlogging sugarcane roots.`
		);
	} else if (minSensor.moisturePercentage < optMin) {
		if (
			weatherForecast?.available &&
			weatherForecast?.rainExpectedSoon &&
			settings?.skipPumpOnRainForecast !== false
		) {
			soilCondition = 'PARTIAL_PLOT_LOW';
			recommendedAction = 'SKIP_FOR_RAIN';
			decision = 'Rain expected soon — wait before watering.';
			urgency = 'LOW';
			reasons.push(
				`Moisture is mildly low (${minSensor.moisturePercentage.toFixed(1)}%), and ${weatherForecast.next6hRainProbPct}% rain chance is forecast within 6 hours.`
			);
		} else {
			soilCondition = 'PARTIAL_PLOT_LOW';
			recommendedAction = 'INSPECT_PLOT_MOISTURE';
			decision = 'Inspect root-zone moisture before irrigating.';
			urgency = 'MODERATE';
			reasons.push(
				`${minSensor.sensorId} is at ${minSensor.moisturePercentage.toFixed(1)}%, slightly below optimal ${optMin}% for sugarcane ${stageProfile.label}.`
			);
		}
	} else {
		reasons.push(
			`Active sensors average ${avgMoisture.toFixed(1)}% (SOIL_01: ${s1?.moisturePercentage !== null && s1?.moisturePercentage !== undefined ? s1.moisturePercentage.toFixed(1) + '%' : 'N/A'}, SOIL_02: ${s2?.moisturePercentage !== null && s2?.moisturePercentage !== undefined ? s2.moisturePercentage.toFixed(1) + '%' : 'N/A'}), within ${optMin}–${optMax}% optimal sugarcane band.`
		);
	}

	if (temp !== null && temp >= 35) {
		reasons.push(
			`High ambient temperature (${temp.toFixed(1)} °C) increases sugarcane evaporative demand.`
		);
	} else if (temp !== null) {
		reasons.push(`Ambient DHT22 temperature: ${temp.toFixed(1)} °C.`);
	}

	if (hum !== null) {
		if (hum <= 35 && recommendedAction === 'INSPECT_PLOT_MOISTURE') {
			reasons.push(
				`Low relative humidity (${hum.toFixed(1)}%) increases vapor pressure deficit.`
			);
		} else {
			reasons.push(`Relative humidity: ${hum.toFixed(1)}%.`);
		}
	}

	if (weatherForecast?.available && weatherForecast?.weatherGuidance?.todayPoint) {
		reasons.push(weatherForecast.weatherGuidance.todayPoint);
		if (weatherForecast.weatherGuidance.irrigationPlan) {
			reasons.push(weatherForecast.weatherGuidance.irrigationPlan);
		}
	}

	if (pumpStatus === 'ON' && recommendedAction === 'IRRIGATE_RECOMMENDED') {
		reasons.push('Relay/pump is currently ON; verify wetting progression on active soil sensor.');
	} else if (!pumpLockNotice) {
		reasons.push('Advisory only: autonomous relay pump switching remains locked by safety policy.');
	}

	return {
		advisoryId: `adv_rule_${Date.now()}`,
		advisoryType: 'RULE_BASED',
		cropType: 'SUGARCANE',
		dataSource: latestReading.dataSource || settings?.mode || 'MOCK',
		soilCondition,
		recommendedAction,
		decision,
		urgency,
		reason: reasons.join(' '),
		cropGrowthStage: stageKey,
		stageProfile,
		agronomyProfile,
		weatherForecast,
		weatherGuidance: weatherForecast?.available ? weatherForecast.weatherGuidance : null,
		thresholdConfigNote:
			'Rule thresholds are configurable baseline guidelines for sugarcane and require local soil calibration.',
		pumpAutomationAllowed: Boolean(pumpLockNotice),
		missingInformation,
		limitations: [
			'Rule-based thresholds do not account for rainfall events or irrigation flow volume (no rain gauge or flow sensor connected).',
			'Assumes dry/wet sensor calibration accurately reflects local soil texture.'
		],
		createdAt: new Date().toISOString()
	};
}

function readModelArtifactFromDisk() {
	try {
		const artifactPath = path.resolve(process.cwd(), 'ml', 'artifacts', 'model_report.json');
		if (!fs.existsSync(artifactPath)) return null;
		return JSON.parse(fs.readFileSync(artifactPath, 'utf-8'));
	} catch {
		return null;
	}
}

function isCompatibleTrainedReport(report) {
	if (!report || report.status !== 'TRAINED') return false;
	if (String(report.cropType || '').toLowerCase() !== 'sugarcane') return false;
	const weights = report.selectedModel?.inferenceWeights;
	if (!weights || typeof weights.intercept !== 'number' || !weights.coefficients) return false;
	const features = report.datasetSummary?.features || [];
	return features.includes('moisture_pct') && features.includes('sensor_index');
}

function extractSensorHistoryAsc(readings = [], latestReading, previousReading, sensorId) {
	let ordered = [];
	if (Array.isArray(readings) && readings.length > 0) {
		ordered = [...readings]
			.filter(Boolean)
			.sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());
	} else {
		if (previousReading) ordered.push(previousReading);
		if (latestReading) ordered.push(latestReading);
	}

	const points = [];
	for (const r of ordered) {
		const s = filterActiveSoilSensors(r.soilSensors).find((item) => item.sensorId === sensorId);
		if (!s) continue;
		points.push({
			timestamp: r.timestamp || null,
			rawValue: s.rawValue ?? null,
			moisturePct: s.moisturePercentage ?? null,
			tempC: r.environment?.temperatureC ?? null,
			humidityPct: r.environment?.humidityPercentage ?? null,
			pumpOn: r.pump?.status === 'ON' ? 1.0 : 0.0
		});
	}
	return points;
}

function detectLiveSensorAnomaly(points, sensorId) {
	const notes = [];
	if (!points || points.length === 0) {
		return { sensorId, status: 'UNAVAILABLE', issueType: 'MISSING_SENSOR', message: 'No recent readings for this sensor.' };
	}
	const latest = points[points.length - 1];
	if (latest.rawValue === null || latest.rawValue === undefined || latest.rawValue < 0 || latest.rawValue > 4095) {
		return {
			sensorId,
			status: 'FAULT_SUSPECTED',
			issueType: 'OUT_OF_RANGE_OR_DISCONNECTED',
			message: `Raw ADC is ${latest.rawValue ?? 'null'} (expected 0–4095). Check wiring/probe.`
		};
	}

	const recentCal = points.slice(-4).map((p) => p.moisturePct).filter((v) => v !== null && v !== undefined);
	if (recentCal.length >= 4 && Math.max(...recentCal) - Math.min(...recentCal) === 0) {
		notes.push('Stuck reading (zero variation across last 4 observations).');
	}

	if (points.length >= 2) {
		const prev = points[points.length - 2];
		if (
			latest.moisturePct !== null &&
			prev.moisturePct !== null &&
			latest.pumpOn === 0 &&
			Math.abs(latest.moisturePct - prev.moisturePct) > 20
		) {
			notes.push(`Sudden jump of ${(latest.moisturePct - prev.moisturePct).toFixed(1)}% with pump OFF.`);
		}
	}

	if (notes.length > 0) {
		return {
			sensorId,
			status: 'ANOMALY_FLAGGED',
			issueType: 'SENSOR_ANOMALY',
			message: notes.join(' ')
		};
	}
	return { sensorId, status: 'OK', issueType: null, message: 'Sensor signal pattern appears plausible.' };
}

function inferSensorForecast({ sensorId, sensorIndex, points, weights, stageCode }) {
	const valid = points.filter((p) => p.moisturePct !== null && p.moisturePct !== undefined);
	if (valid.length === 0) {
		return {
			sensorId,
			currentMoisturePct: null,
			predictedNextMoisturePct: null,
			expectedChangePct: null,
			trend: 'UNAVAILABLE',
			status: 'UNCALIBRATED_OR_MISSING'
		};
	}

	const curr = valid[valid.length - 1];
	const prev = valid.length >= 2 ? valid[valid.length - 2] : curr;
	const prev2 = valid.length >= 3 ? valid[valid.length - 3] : prev;

	const m0 = curr.moisturePct;
	const m1 = prev.moisturePct;
	const m2 = prev2.moisturePct;
	const rollingMean3 = (m0 + m1 + m2) / 3.0;
	const rollingTrend3 = valid.length >= 3 ? (m0 - m2) / 2.0 : m0 - m1;

	const temp0 = curr.tempC ?? 28.0;
	const temp1 = prev.tempC ?? temp0;
	const hum0 = curr.humidityPct ?? 55.0;
	const hum1 = prev.humidityPct ?? hum0;

	let hoursSinceIrr = 24.0;
	for (let i = valid.length - 1; i >= 0; i--) {
		if (valid[i].pumpOn > 0.5) {
			const diffMs = new Date(curr.timestamp || Date.now()).getTime() - new Date(valid[i].timestamp || Date.now()).getTime();
			hoursSinceIrr = Math.max(0, diffMs / 3600000);
			break;
		}
	}

	const ts = curr.timestamp ? new Date(curr.timestamp) : new Date();
	const hourOfDay = Number.isNaN(ts.getTime()) ? 12 : ts.getUTCHours() + ts.getUTCMinutes() / 60;

	const features = {
		moisture_pct: m0,
		moisture_lag_1: m1,
		moisture_delta_1: m0 - m1,
		rolling_mean_3: rollingMean3,
		rolling_trend_3: rollingTrend3,
		temperature_c: temp0,
		temp_delta_1: temp0 - temp1,
		humidity_pct: hum0,
		humidity_delta_1: hum0 - hum1,
		pump_on: curr.pumpOn,
		time_since_irrigation_hrs: hoursSinceIrr,
		hour_of_day: hourOfDay,
		stage_code: stageCode,
		sensor_index: sensorIndex
	};

	const coeffs = weights.coefficients || {};
	let pred = Number(weights.intercept || 0);
	for (const [k, w] of Object.entries(coeffs)) {
		pred += Number(features[k] ?? 0) * Number(w || 0);
	}
	pred = Math.max(0, Math.min(100, Number(pred.toFixed(2))));
	const delta = Number((pred - m0).toFixed(2));
	const trend = delta > 0.4 ? 'INCREASING' : delta < -0.4 ? 'DECREASING' : 'STABLE';

	return {
		sensorId,
		currentMoisturePct: Number(m0.toFixed(2)),
		predictedNextMoisturePct: pred,
		expectedChangePct: delta,
		trend,
		sourceTimestamp: curr.timestamp || null,
		humidityAssumedFallback: curr.humidityPct === null || curr.humidityPct === undefined,
		status: 'OK'
	};
}

function computeFreshness(latestReading) {
	if (!latestReading?.timestamp) {
		return { status: 'UNAVAILABLE', ageMinutes: null, label: 'No timestamp' };
	}
	const ageMs = Date.now() - new Date(latestReading.timestamp).getTime();
	if (Number.isNaN(ageMs)) {
		return { status: 'UNKNOWN', ageMinutes: null, label: 'Invalid timestamp' };
	}
	const ageMinutes = Math.max(0, Math.round(ageMs / 60000));
	const status = ageMinutes <= 15 ? 'FRESH' : ageMinutes <= 90 ? 'DELAYED' : 'STALE';
	return {
		status,
		ageMinutes,
		label: ageMinutes < 1 ? 'Just now' : `${ageMinutes} min ago`
	};
}

/**
 * Generates dual-sensor sugarcane ML forecast + anomaly diagnostics from MongoDB `ml_models`
 * or disk `ml/artifacts/model_report.json`. Never presents DEMO_DATA models as real field telemetry.
 */
export async function getMlAdvisory({
	latestReading,
	previousReading,
	readings = [],
	activeMode = 'MOCK',
	settings = {}
}) {
	let report = null;
	try {
		report = await getLatestMlReport();
	} catch {
		report = null;
	}
	if (!report) {
		report = readModelArtifactFromDisk();
	}

	const freshness = computeFreshness(latestReading);
	const stageKey = resolveStageKey(latestReading, [], settings);
	const stageProfile = STAGE_PROFILES[stageKey] || STAGE_PROFILES.UNKNOWN;

	if (!report || report.status !== 'TRAINED' || !isCompatibleTrainedReport(report)) {
		const isInsufficient = report?.status === 'INSUFFICIENT_DATA';
		return {
			advisoryType: 'ML_PREDICTION',
			cropType: 'sugarcane',
			modelStatus: isInsufficient ? 'INSUFFICIENT_DATA' : 'MODEL_NOT_TRAINED',
			transparencyLabel: isInsufficient ? 'INSUFFICIENT DATA' : 'MODEL NOT TRAINED',
			trainedOn: report?.trainedOn || null,
			isDemoModel: false,
			modelName: null,
			modelVersion: report?.modelVersion || null,
			trainedAt: report?.trainedAt || null,
			soilMoisture1Future: null,
			soilMoisture2Future: null,
			predictedNextMoisturePct: null,
			sensorForecasts: null,
			actualVsPredicted: [],
			anomalyDetection: report?.anomalyDetection || null,
			dataQuality: report?.dataQuality || null,
			trainingReadiness: report?.trainingReadiness || null,
			metrics: null,
			datasetSummary: report?.datasetSummary || null,
			modelsCompared: report?.modelsCompared || [],
			classification: report?.classification || {
				status: 'NOT_TRAINED',
				reason: 'No validated irrigation target labels available.'
			},
			recommendedAction: 'USE_RULE_BASED_ADVISORY',
			decision: 'ML forecast unavailable; follow Rule-Based Advisory.',
			reason:
				report?.reason ||
				'No trained sugarcane dual-sensor ML model is active yet. Run `python ml/pipeline.py --mode train --crop sugarcane` once valid data exists.',
			note: 'Rule-based sugarcane advisory remains active independently.',
			missingInformation: buildMissingInfoList(
				latestReading,
				filterActiveSoilSensors(latestReading?.soilSensors),
				stageKey
			),
			limitations: report?.limitations || [
				'Model has not been trained on sufficient compatible sugarcane telemetry.',
				'No water-flow sensor or rain gauge inputs are available.'
			],
			dataFreshness: freshness
		};
	}

	// Enforce strict scientific honesty: never run a DEMO_DATA model on LIVE field readings as a live prediction
	if (activeMode === 'LIVE' && report.trainedOn === 'DEMO_DATA') {
		return {
			advisoryType: 'ML_PREDICTION',
			cropType: 'sugarcane',
			modelStatus: 'MODEL_NOT_TRAINED',
			transparencyLabel: 'MODEL NOT TRAINED (LIVE)',
			trainedOn: 'DEMO_DATA',
			isDemoModel: true,
			modelName: report.selectedModel?.name || null,
			modelVersion: report.modelVersion || null,
			trainedAt: report.trainedAt || null,
			soilMoisture1Future: null,
			soilMoisture2Future: null,
			predictedNextMoisturePct: null,
			sensorForecasts: null,
			actualVsPredicted: [],
			anomalyDetection: null,
			dataQuality: report.dataQuality || null,
			trainingReadiness: report.trainingReadiness || null,
			metrics: report.selectedModel?.metrics || null,
			datasetSummary: report.datasetSummary || null,
			modelsCompared: report.modelsCompared || [],
			classification: report.classification || null,
			recommendedAction: 'USE_RULE_BASED_ADVISORY',
			decision: 'Live ML forecast blocked until trained on real ESP32 telemetry.',
			reason:
				'The stored ML model was trained on synthetic DEMO_DATA only and is intentionally blocked from predicting in LIVE mode. Collect calibrated LIVE readings and retrain with `--source live`.',
			note: 'Demo model cannot be used as a real sugarcane field model in LIVE mode.',
			missingInformation: [
				'Real calibrated LIVE sugarcane telemetry (>= 30 sequential readings for smoke test; >= 200 across irrigation cycles for field validation).'
			],
			limitations: [
				...(report.limitations || []),
				'DEMO_DATA predictions are suppressed in LIVE mode to preserve scientific honesty.'
			],
			dataFreshness: freshness
		};
	}

	const s1Points = extractSensorHistoryAsc(readings, latestReading, previousReading, 'SOIL_01');
	const s2Points = extractSensorHistoryAsc(readings, latestReading, previousReading, 'SOIL_02');
	const weights = report.selectedModel.inferenceWeights;
	const stageCode = STAGE_ENCODING[stageKey] ?? 0.0;

	const liveF1 = inferSensorForecast({
		sensorId: 'SOIL_01',
		sensorIndex: 1.0,
		points: s1Points,
		weights,
		stageCode
	});
	const liveF2 = inferSensorForecast({
		sensorId: 'SOIL_02',
		sensorIndex: 2.0,
		points: s2Points,
		weights,
		stageCode
	});

	const anomaly1 = detectLiveSensorAnomaly(s1Points, 'SOIL_01');
	const anomaly2 = detectLiveSensorAnomaly(s2Points, 'SOIL_02');

	const pred1 = liveF1.predictedNextMoisturePct;
	const pred2 = liveF2.predictedNextMoisturePct;
	const validPreds = [pred1, pred2].filter((v) => v !== null && v !== undefined);
	const minPred = validPreds.length > 0 ? Math.min(...validPreds) : null;

	const missingInformation = buildMissingInfoList(
		latestReading,
		filterActiveSoilSensors(latestReading?.soilSensors),
		stageKey
	);

	let recommendedAction = 'HOLD_IRRIGATION';
	let decision = 'Predicted sugarcane root-zone moisture remains within safe operating band.';
	let reason = '';

	if (validPreds.length === 0) {
		recommendedAction = 'WAIT_FOR_CALIBRATION';
		decision = 'ML forecast waiting for calibrated SOIL_01 / SOIL_02 readings.';
		reason =
			'Active sensors lack calibrated moisture % in the latest reading; calibrate dry and wet ADC points before trusting ML forecasts.';
	} else if (minPred < stageProfile.lowPct) {
		recommendedAction = 'PREPARE_IRRIGATION';
		decision = `Projected moisture drops to ${minPred.toFixed(1)}% (below ${stageProfile.lowPct}% for ${stageProfile.label}).`;
		reason = `Next-step forecast indicates drying toward ${minPred.toFixed(1)}%. Inspect field soil and schedule irrigation manually if confirmed.`;
	} else {
		reason = `Projected next-step moisture: SOIL_01 ${pred1 !== null ? pred1.toFixed(1) + '%' : 'N/A'}, SOIL_02 ${pred2 !== null ? pred2.toFixed(1) + '%' : 'N/A'} (stage threshold ${stageProfile.lowPct}%).`;
	}

	const isDemo = report.trainedOn === 'DEMO_DATA';
	const isExternalField = report.trainedOn === 'EXTERNAL_REAL_SUGARCANE';
	const dqWarnings = [];
	if (report.dataQuality?.outliersFlagged > 0) {
		dqWarnings.push(`${report.dataQuality.outliersFlagged} outlier observations flagged during cleaning.`);
	}
	if ((report.trainingReadiness?.warnings || []).length > 0) {
		dqWarnings.push(...report.trainingReadiness.warnings);
	}

	return {
		advisoryType: 'ML_PREDICTION',
		cropType: 'sugarcane',
		modelStatus: 'TRAINED',
		transparencyLabel: isDemo ? 'DEMO MODEL' : isExternalField ? 'EXTERNAL SUGARCANE MODEL' : 'LIVE DATA MODEL',
		trainedOn: report.trainedOn,
		isDemoModel: isDemo,
		modelName: report.selectedModel?.name || 'LinearRegression',
		modelVersion: report.modelVersion || null,
		trainedAt: report.trainedAt || null,
		soilMoisture1Future: pred1,
		soilMoisture2Future: pred2,
		predictedNextMoisturePct: minPred,
		sensorForecasts: {
			SOIL_01: liveF1,
			SOIL_02: liveF2,
			trainingBaseline: report.sensorForecasts || null
		},
		actualVsPredicted: (report.actualVsPredicted || []).slice(-60),
		anomalyDetection: {
			trainingSummary: report.anomalyDetection || null,
			liveChecks: {
				SOIL_01: anomaly1,
				SOIL_02: anomaly2
			}
		},
		dataQuality: report.dataQuality || null,
		dataQualityWarnings: dqWarnings,
		trainingReadiness: report.trainingReadiness || null,
		metrics: report.selectedModel?.metrics || null,
		datasetSummary: report.datasetSummary || null,
		modelsCompared: report.modelsCompared || [],
		classification: report.classification || {
			status: 'NOT_TRAINED',
			reason: 'No validated irrigation target labels available.'
		},
		recommendedAction,
		decision,
		reason,
		note: isDemo
			? 'DEMO MODEL: trained on simulated sugarcane data strictly for pipeline verification, not calibrated field validation.'
			: isExternalField
				? 'EXTERNAL SUGARCANE MODEL: trained on Manzano et al. (2022) Paraguay sugarcane field telemetry; verify local ESP32 calibration before irrigating.'
				: 'LIVE DATA MODEL: trained on recorded ESP32 telemetry; always verify physical soil moisture before irrigating.',
		missingInformation,
		limitations: report.limitations || [
			'No rainfall or water-flow sensor inputs available.',
			'Short-horizon forecast depends on recent calibration and sampling cadence.'
		],
		dataFreshness: freshness
	};
}
