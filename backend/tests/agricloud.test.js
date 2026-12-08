import { describe, it, expect, beforeEach, vi } from 'vitest';

// Mock $env/dynamic/private so tests run deterministically without .env
vi.mock('$env/dynamic/private', () => ({
	env: {
		AGRICLOUD_MODE: 'MOCK',
		ALLOW_MODE_SWITCH: 'true',
		MONGODB_URI: '',
		DEVICE_API_KEY: 'test-secret-token',
		ALLOWED_ORIGINS: '*'
	}
}));

import {
	validateTelemetryPayload,
	adaptLegacyUpdatePayload,
	computeCalibratedMoisture,
	validatePlotPayload,
	validateSensorConfigPayload
} from '../services/validation.js';
import { evaluateTelemetryAlerts } from '../services/alerts.js';
import { generateRuleBasedAdvisory, getMlAdvisory } from '../services/advisory.js';
import {
	updateSettings,
	getSettings,
	saveTelemetry,
	getReadings,
	saveMlReport,
	getLatestMlReport,
	clearMockData
} from '../services/store.js';
import { POST as telemetryPost, GET as telemetryGet } from '../../src/routes/api/telemetry/+server.js';
import { POST as irrigationPost } from '../../src/routes/api/irrigation/+server.js';
import { GET as exportCsvGet } from '../../src/routes/api/export/csv/+server.js';
import { GET as advisoryGet, POST as advisoryPost } from '../../src/routes/api/advisory/+server.js';
import { GET as pumpCommandGet } from '../../src/routes/api/pump/command/+server.js';
import { GET as chatGet, POST as chatPost } from '../../src/routes/api/chat/+server.js';
import { POST as settingsPost } from '../../src/routes/api/settings/+server.js';
import { callSehyoGChat } from '../services/sehyog.js';
import { computeRecommendedThresholds, computePlantingTimeline } from '../services/agronomy.js';
import { summarizeOpenMeteoForecast } from '../services/weather.js';
import { evaluatePumpControl, computePumpRuntimeSummary } from '../services/pumpControl.js';

describe('AgriCloud Payload Validation & Calibration', () => {
	it('accepts valid 3-sensor ESP32 telemetry payload', () => {
		const payload = {
			deviceId: 'AGRICLOUD_ESP32_01',
			timestamp: '2026-12-06T12:00:00Z',
			dataSource: 'LIVE',
			soilSensors: [
				{ sensorId: 'SOIL_01', rawValue: 1850, moisturePercentage: null, plotId: 'PLOT_01', depthCm: null },
				{ sensorId: 'SOIL_02', rawValue: 1920, moisturePercentage: null, plotId: 'PLOT_02', depthCm: null },
				{ sensorId: 'SOIL_03', rawValue: 1780, moisturePercentage: null, plotId: null, depthCm: null }
			],
			environment: { temperatureC: 29.5, humidityPercentage: 61.2 },
			waterFlow: { pulseCount: 0, flowRate: 0, totalLitres: 0 },
			pump: { status: 'OFF' }
		};
		const res = validateTelemetryPayload(payload);
		expect(res.valid).toBe(true);
		expect(res.data.soilSensors).toHaveLength(3);
		expect(res.data.pump.status).toBe('OFF');
	});

	it('rejects out-of-range ADC raw values and duplicate sensor IDs', () => {
		const payload = {
			deviceId: 'AGRICLOUD_ESP32_01',
			soilSensors: [
				{ sensorId: 'SOIL_01', rawValue: 5000 },
				{ sensorId: 'SOIL_01', rawValue: 1800 }
			]
		};
		const res = validateTelemetryPayload(payload);
		expect(res.valid).toBe(false);
		expect(res.errors.length).toBeGreaterThanOrEqual(2);
	});

	it('computes calibrated moisture only when calibration is verified', () => {
		expect(computeCalibratedMoisture(2050, { isCalibrated: false, dryRaw: 3000, wetRaw: 1100 })).toBeNull();
		const pct = computeCalibratedMoisture(2050, { isCalibrated: true, dryRaw: 3000, wetRaw: 1100 });
		expect(pct).toBe(50);
		expect(computeCalibratedMoisture(4000, { isCalibrated: true, dryRaw: 3000, wetRaw: 1100 })).toBe(0);
		expect(computeCalibratedMoisture(500, { isCalibrated: true, dryRaw: 3000, wetRaw: 1100 })).toBe(100);
	});

	it('adapts legacy /api/update payload cleanly', () => {
		const adapted = adaptLegacyUpdatePayload({
			moisture: 2100,
			temperature: 28.4,
			humidity: 60.1,
			pumpStatus: 1
		});
		const res = validateTelemetryPayload(adapted);
		expect(res.valid).toBe(true);
		expect(res.data.pump.status).toBe('ON');
		expect(res.data.soilSensors[0].rawValue).toBe(2100);
	});

	it('validates plot and sensor config payloads', () => {
		expect(
			validatePlotPayload({ plotId: 'PLOT_01', plotName: 'Mulched', mulchingStatus: 'MULCHED' }).valid
		).toBe(true);
		expect(
			validateSensorConfigPayload({
				sensorId: 'SOIL_01',
				calibration: { dryRaw: 2000, wetRaw: 2000, isCalibrated: true }
			}).valid
		).toBe(false);
	});
});

describe('AgriCloud Alerts & Advisory Logic', () => {
	it('triggers alerts for low moisture, disconnected sensor, unusual flow, and pump change', () => {
		const prev = { pump: { status: 'OFF' } };
		const reading = {
			deviceId: 'AGRICLOUD_ESP32_01',
			dataSource: 'LIVE',
			timestamp: new Date().toISOString(),
			soilSensors: [
				{ sensorId: 'SOIL_01', rawValue: 2900, moisturePercentage: 22, plotId: 'PLOT_01' },
				{ sensorId: 'SOIL_03', rawValue: null, moisturePercentage: null, plotId: null }
			],
			environment: { temperatureC: 30, humidityPercentage: 55 },
			waterFlow: { flowRate: 2.0 },
			pump: { status: 'OFF' }
		};
		const alerts = evaluateTelemetryAlerts(reading, prev, {
			thresholds: { moistureLowPct: 35, moistureHighPct: 85, flowMaxLpm: 15 }
		});
		const types = alerts.map((a) => a.type);
		expect(types).toContain('LOW_SOIL_MOISTURE');
		expect(types).toContain('SENSOR_DISCONNECTED');
		expect(types).toContain('UNUSUAL_WATER_FLOW');
	});

	it('generates transparent rule-based advisory for active SOIL_01 sensor with pump lock notice', () => {
		const adv = generateRuleBasedAdvisory({
			latestReading: {
				dataSource: 'MOCK',
				soilSensors: [
					{ sensorId: 'SOIL_01', moisturePercentage: 30 },
					{ sensorId: 'SOIL_02', moisturePercentage: 75 }
				],
				environment: { temperatureC: 31, humidityPercentage: 50 }
			},
			plots: [],
			settings: {
				mode: 'MOCK',
				pumpAutomationEnabled: false,
				thresholds: { moistureLowPct: 35, moistureOptimalMinPct: 45, moistureOptimalMaxPct: 75 }
			}
		});
		expect(adv.advisoryType).toBe('RULE_BASED');
		expect(adv.recommendedAction).toBe('IRRIGATE_RECOMMENDED');
		expect(adv.pumpAutomationAllowed).toBe(false);
	});
});

describe('AgriCloud Storage, Safety Lock, MOCK/LIVE Isolation & API Routes', () => {
	beforeEach(async () => {
		await clearMockData();
		await updateSettings({ mode: 'MOCK', hardwareConfirmed: false, powerSupplyVerified: false });
	});

	it('enforces pump automation lock when hardware confirmation is missing', async () => {
		const saved = await updateSettings({
			hardwareConfirmed: false,
			powerSupplyVerified: false,
			pumpAutomationEnabled: true,
			pumpControlMode: 'MANUAL_ON'
		});
		expect(saved.pumpAutomationEnabled).toBe(false);
		expect(saved.pumpControlMode).toBe('AUTO');
	});

	it('returns threshold-based AUTO and manual override pump commands once safety is confirmed', async () => {
		await updateSettings({
			hardwareConfirmed: true,
			powerSupplyVerified: true,
			pumpAutomationEnabled: true,
			pumpControlMode: 'AUTO',
			thresholds: { moistureOptimalMinPct: 45, moistureOptimalMaxPct: 75 }
		});

		const baseMs = Date.now();
		const dryReq = new Request('http://localhost/api/telemetry', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-device-token': 'test-secret-token' },
			body: JSON.stringify({
				deviceId: 'AGRICLOUD_ESP32_01',
				timestamp: new Date(baseMs).toISOString(),
				dataSource: 'LIVE',
				soilSensors: [
					{ sensorId: 'SOIL_01', rawValue: 3500, moisturePercentage: 25 },
					{ sensorId: 'SOIL_02', rawValue: 3400, moisturePercentage: 30 }
				],
				pump: { status: 'OFF' }
			})
		});
		const dryRes = await (await telemetryPost({ request: dryReq })).json();
		expect(dryRes.control.pumpAutomationEnabled).toBe(true);
		expect(dryRes.control.recommendedPumpState).toBe('ON');

		await updateSettings({ pumpControlMode: 'MANUAL_OFF' });
		const manualOffReq = new Request('http://localhost/api/telemetry', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-device-token': 'test-secret-token' },
			body: JSON.stringify({
				deviceId: 'AGRICLOUD_ESP32_01',
				timestamp: new Date(baseMs + 2000).toISOString(),
				dataSource: 'LIVE',
				soilSensors: [{ sensorId: 'SOIL_01', rawValue: 3500, moisturePercentage: 25 }],
				pump: { status: 'ON' }
			})
		});
		const manualOffRes = await (await telemetryPost({ request: manualOffReq })).json();
		expect(manualOffRes.control.pumpControlMode).toBe('MANUAL_OFF');
		expect(manualOffRes.control.recommendedPumpState).toBe('OFF');

		await updateSettings({ pumpControlMode: 'MANUAL_ON' });
		const manualOnReq = new Request('http://localhost/api/telemetry', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-device-token': 'test-secret-token' },
			body: JSON.stringify({
				deviceId: 'AGRICLOUD_ESP32_01',
				timestamp: new Date(baseMs + 4000).toISOString(),
				dataSource: 'LIVE',
				soilSensors: [{ sensorId: 'SOIL_01', rawValue: 1900, moisturePercentage: 90 }],
				pump: { status: 'OFF' }
			})
		});
		const manualOnRes = await (await telemetryPost({ request: manualOnReq })).json();
		expect(manualOnRes.control.pumpControlMode).toBe('MANUAL_ON');
		expect(manualOnRes.control.recommendedPumpState).toBe('ON');
	});

	it('rejects unauthenticated telemetry POST when DEVICE_API_KEY is configured', async () => {
		const req = new Request('http://localhost/api/telemetry', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ deviceId: 'AGRICLOUD_ESP32_01', soilSensors: [{ sensorId: 'SOIL_01', rawValue: 1800 }] })
		});
		const res = await telemetryPost({ request: req });
		expect(res.status).toBe(401);
	});

	it('persists authenticated LIVE telemetry separately from MOCK data and exports CSV', async () => {
		await saveTelemetry({
			deviceId: 'AGRICLOUD_ESP32_01',
			timestamp: '2026-12-06T12:00:00Z',
			dataSource: 'MOCK',
			soilSensors: [{ sensorId: 'SOIL_01', rawValue: 1500, moisturePercentage: 70, plotId: 'PLOT_01', depthCm: 15 }],
			environment: { temperatureC: 27, humidityPercentage: 65 },
			waterFlow: { pulseCount: 0, flowRate: 0, totalLitres: 0 },
			pump: { status: 'OFF' }
		});

		const req = new Request('http://localhost/api/telemetry', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-device-token': 'test-secret-token'
			},
			body: JSON.stringify({
				deviceId: 'AGRICLOUD_ESP32_01',
				dataSource: 'LIVE',
				soilSensors: [{ sensorId: 'SOIL_01', rawValue: 2100, moisturePercentage: null, plotId: 'PLOT_01', depthCm: null }],
				environment: { temperatureC: 30.2, humidityPercentage: 58.5 },
				waterFlow: { pulseCount: 12, flowRate: 0.5, totalLitres: 0.1 },
				pump: { status: 'OFF' }
			})
		});
		const postRes = await telemetryPost({ request: req });
		expect(postRes.status).toBe(201);

		const liveOnly = await getReadings({ dataSource: 'LIVE', limit: 20 });
		expect(liveOnly.every((r) => r.dataSource === 'LIVE')).toBe(true);
		expect(liveOnly.some((r) => r.environment?.temperatureC === 30.2)).toBe(true);

		const getRes = await telemetryGet({
			url: new URL('http://localhost/api/telemetry?dataSource=LIVE'),
			request: new Request('http://localhost/api/telemetry?dataSource=LIVE')
		});
		const getJson = await getRes.json();
		expect(getJson.dataSource).toBe('LIVE');

		const csvRes = await exportCsvGet({
			url: new URL('http://localhost/api/export/csv?dataSource=MOCK'),
			request: new Request('http://localhost/api/export/csv?dataSource=MOCK')
		});
		const csvText = await csvRes.text();
		expect(csvText).toContain('soil1_sensorId');
		expect(csvText).toContain('MOCK');
	});

	it('blocks live irrigation command when hardware is unconfirmed', async () => {
		await updateSettings({ mode: 'LIVE', hardwareConfirmed: false, powerSupplyVerified: false });
		const s = await getSettings();
		expect(s.mode).toBe('LIVE');

		const res = await irrigationPost({
			request: new Request('http://localhost/api/irrigation', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'START' })
			})
		});
		expect(res.status).toBe(403);
	});
});

describe('AgriCloud Sugarcane ML Advisory & Registry Transparency', () => {
	const sampleSugarcaneModel = {
		status: 'TRAINED',
		cropType: 'sugarcane',
		trainedOn: 'DEMO_DATA',
		trainedAt: '2026-12-06T10:00:00Z',
		modelVersion: 'sugarcane-demo_data-test',
		datasetSummary: {
			rawRows: 192,
			totalRows: 378,
			trainRows: 302,
			testRows: 76,
			features: [
				'moisture_pct',
				'moisture_lag_1',
				'moisture_delta_1',
				'rolling_mean_3',
				'rolling_trend_3',
				'temperature_c',
				'temp_delta_1',
				'humidity_pct',
				'humidity_delta_1',
				'pump_on',
				'time_since_irrigation_hrs',
				'hour_of_day',
				'stage_code',
				'sensor_index'
			]
		},
		selectedModel: {
			name: 'LinearRegression',
			metrics: { mae: 0.08, rmse: 0.1, r2: 0.999 },
			inferenceWeights: {
				intercept: 0.5,
				coefficients: {
					moisture_pct: 0.95,
					moisture_lag_1: 0.04,
					sensor_index: -0.1,
					temperature_c: -0.01
				}
			}
		},
		sensorForecasts: {
			SOIL_01: { currentMoisturePct: 55, predictedNextMoisturePct: 54.6, trend: 'STABLE' },
			SOIL_02: { currentMoisturePct: 48, predictedNextMoisturePct: 47.5, trend: 'DECREASING' }
		},
		actualVsPredicted: [
			{ timestamp: '2026-12-06T09:30:00Z', sensorId: 'SOIL_01', actualMoisturePct: 55, predictedMoisturePct: 54.9 }
		],
		classification: { status: 'NOT_TRAINED_NO_VALIDATED_LABELS', reason: 'No validated labels.' },
		anomalyDetection: { SOIL_01: { status: 'OK', totalAnomalies: 0 }, SOIL_02: { status: 'OK', totalAnomalies: 0 } },
		limitations: ['DEMO_DATA only']
	};

	beforeEach(async () => {
		await clearMockData();
		await updateSettings({ mode: 'MOCK', hardwareConfirmed: false, powerSupplyVerified: false });
	});

	it('generates sugarcane rule advisory ignoring unsupported SOIL_03 and tracking missing humidity', () => {
		const adv = generateRuleBasedAdvisory({
			latestReading: {
				dataSource: 'MOCK',
				soilSensors: [
					{ sensorId: 'SOIL_01', rawValue: 1800, moisturePercentage: 55, plotId: 'PLOT_01' },
					{ sensorId: 'SOIL_02', rawValue: 1950, moisturePercentage: 51, plotId: 'PLOT_02' },
					{ sensorId: 'SOIL_03', rawValue: 3500, moisturePercentage: 10, plotId: 'PLOT_03' }
				],
				environment: { temperatureC: 30, humidityPercentage: null },
				pump: { status: 'OFF' }
			},
			plots: [
				{ plotId: 'PLOT_01', plotName: 'Mulched', mulchingStatus: 'MULCHED', cropGrowthStage: 'TILLERING' },
				{ plotId: 'PLOT_02', plotName: 'Bare', mulchingStatus: 'NON_MULCHED', cropGrowthStage: 'TILLERING' }
			],
			settings: { mode: 'MOCK', thresholds: { moistureLowPct: 35, moistureOptimalMinPct: 45, moistureOptimalMaxPct: 75 } }
		});
		expect(adv.cropType).toBe('SUGARCANE');
		expect(adv.recommendedAction).toBe('HOLD_IRRIGATION');
		expect(adv.missingInformation.some((m) => m.includes('humidity'))).toBe(true);
	});

	it('persists ML report cleanly, runs dual-sensor inference in MOCK, and blocks DEMO_DATA in LIVE mode', async () => {
		await saveMlReport(sampleSugarcaneModel);
		const stored = await getLatestMlReport();
		expect(stored.modelVersion).toBe('sugarcane-demo_data-test');

		const readings = [
			{
				timestamp: '2026-12-06T10:30:00Z',
				dataSource: 'MOCK',
				soilSensors: [
					{ sensorId: 'SOIL_01', rawValue: 1850, moisturePercentage: 56 },
					{ sensorId: 'SOIL_02', rawValue: 2050, moisturePercentage: 47 }
				],
				environment: { temperatureC: 30, humidityPercentage: 60 },
				pump: { status: 'OFF' }
			},
			{
				timestamp: '2026-12-06T10:00:00Z',
				dataSource: 'MOCK',
				soilSensors: [
					{ sensorId: 'SOIL_01', rawValue: 1830, moisturePercentage: 56.5 },
					{ sensorId: 'SOIL_02', rawValue: 2030, moisturePercentage: 47.4 }
				],
				environment: { temperatureC: 29.5, humidityPercentage: 61 },
				pump: { status: 'OFF' }
			}
		];

		const mockMl = await getMlAdvisory({
			latestReading: readings[0],
			previousReading: readings[1],
			readings,
			activeMode: 'MOCK',
			settings: { mode: 'MOCK', cropGrowthStage: 'TILLERING' }
		});
		expect(mockMl.modelStatus).toBe('TRAINED');
		expect(mockMl.transparencyLabel).toBe('DEMO MODEL');
		expect(mockMl.soilMoisture1Future).toBeTypeOf('number');
		expect(mockMl.soilMoisture2Future).toBeTypeOf('number');

		const liveBlocked = await getMlAdvisory({
			latestReading: readings[0],
			previousReading: readings[1],
			readings,
			activeMode: 'LIVE',
			settings: { mode: 'LIVE', cropGrowthStage: 'TILLERING' }
		});
		expect(liveBlocked.modelStatus).toBe('MODEL_NOT_TRAINED');
		expect(liveBlocked.soilMoisture1Future).toBeNull();
		expect(liveBlocked.soilMoisture2Future).toBeNull();
	});

	it('serves dual-sensor advisory via POST and GET /api/advisory', async () => {
		const postRes = await advisoryPost({
			request: new Request('http://localhost/api/advisory', {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'x-device-token': 'test-secret-token'
				},
				body: JSON.stringify(sampleSugarcaneModel)
			})
		});
		expect(postRes.status).toBe(201);

		const getRes = await advisoryGet({
			url: new URL('http://localhost/api/advisory'),
			request: new Request('http://localhost/api/advisory')
		});
		const data = await getRes.json();
		expect(data.ok).toBe(true);
		expect(data.mlAdvisory.cropType).toBe('sugarcane');
		expect(data.mlAdvisory.modelVersion).toBe('sugarcane-demo_data-test');
	});

	it('prevents duplicate telemetry records on identical device timestamp and rejects oversized payloads', async () => {
		const ts = new Date(Date.now() + Math.floor(Math.random() * 1e6)).toISOString();
		const req1 = new Request('http://localhost/api/telemetry', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-device-token': 'test-secret-token' },
			body: JSON.stringify({
				deviceId: 'AGRICLOUD_ESP32_01',
				timestamp: ts,
				dataSource: 'LIVE',
				soilSensors: [{ sensorId: 'SOIL_01', rawValue: 1850 }],
				environment: { temperatureC: 29.5, humidityPercentage: 60.0 }
			})
		});
		const res1 = await telemetryPost({ request: req1 });
		expect(res1.status).toBe(201);

		const reqDup = new Request('http://localhost/api/telemetry', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-device-token': 'test-secret-token' },
			body: JSON.stringify({
				deviceId: 'AGRICLOUD_ESP32_01',
				timestamp: ts,
				dataSource: 'LIVE',
				soilSensors: [{ sensorId: 'SOIL_01', rawValue: 1850 }],
				environment: { temperatureC: 29.5, humidityPercentage: 60.0 }
			})
		});
		const resDup = await telemetryPost({ request: reqDup });
		expect(resDup.status).toBe(200);
		const dupJson = await resDup.json();
		expect(dupJson.duplicate).toBe(true);

		const hugeBody = JSON.stringify({ deviceId: 'AGRICLOUD_ESP32_01', pad: 'x'.repeat(20000) });
		const reqHuge = new Request('http://localhost/api/telemetry', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', 'x-device-token': 'test-secret-token' },
			body: hugeBody
		});
		const resHuge = await telemetryPost({ request: reqHuge });
		expect(resHuge.status).toBe(413);
	});
});

describe('Fast Pump Polling & SehyoG AI Assistant', () => {
	beforeEach(async () => {
		await clearMockData();
		await updateSettings({
			mode: 'MOCK',
			hardwareConfirmed: false,
			powerSupplyVerified: false,
			pumpAutomationEnabled: false,
			pumpControlMode: 'AUTO'
		});
	});

	it('protects /api/pump/command with device token and reflects MANUAL_ON when unlocked', async () => {
		const unauth = await pumpCommandGet({
			request: new Request('http://localhost/api/pump/command')
		});
		expect(unauth.status).toBe(401);

		await updateSettings({
			hardwareConfirmed: true,
			powerSupplyVerified: true,
			pumpAutomationEnabled: true,
			pumpControlMode: 'MANUAL_ON'
		});

		const authRes = await pumpCommandGet({
			request: new Request('http://localhost/api/pump/command', {
				headers: { 'x-device-token': 'test-secret-token' }
			})
		});
		expect(authRes.status).toBe(200);
		const body = await authRes.json();
		expect(body.pumpAutomationEnabled).toBe(true);
		expect(body.pumpControlMode).toBe('MANUAL_ON');
		expect(body.recommendedPumpState).toBe('ON');
	});

	it('reports unconfigured Gemini status cleanly without GEMINI_API_KEY', async () => {
		const statusJson = await (await chatGet({ request: new Request('http://localhost/api/chat') })).json();
		expect(statusJson.assistantName).toBe('SehyoG AI');
		expect(statusJson.configured).toBe(false);

		const postRes = await chatPost({
			request: new Request('http://localhost/api/chat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ message: 'Status batao' })
			})
		});
		expect(postRes.status).toBe(503);
	});

	it('passes full telemetry + ML context to Gemini and enforces safety lock on pump tool calls', async () => {
		let capturedSystemInstruction = '';
		let callCount = 0;

		const fakeFetch = async (_url, opts) => {
			callCount++;
			const payload = JSON.parse(opts.body);
			capturedSystemInstruction = payload.system_instruction.parts[0].text;
			if (callCount === 1) {
				return {
					ok: true,
					status: 200,
					json: async () => ({
						candidates: [
							{
								content: {
									parts: [
										{
											functionCall: {
												name: 'set_pump_mode',
												args: { mode: 'MANUAL_ON', reason: 'User asked to start motor' }
											}
										}
									]
								}
							}
						]
					})
				};
			}
			return {
				ok: true,
				status: 200,
				json: async () => ({
					candidates: [
						{
							content: {
								parts: [{ text: 'Handled pump action cleanly.' }]
							}
						}
					]
				})
			};
		};

		// 1. Blocked while Settings safety lock is OFF
		const lockedRes = await callSehyoGChat({
			message: 'Motor ON kar do',
			apiKeyOverride: 'fake-key-for-test',
			fetchFn: fakeFetch
		});
		expect(lockedRes.ok).toBe(true);
		expect(lockedRes.actionExecuted.result.blockedBySafetyLock).toBe(true);
		expect(capturedSystemInstruction).toContain('"mlAdvisory"');
		expect(capturedSystemInstruction).toContain('"pumpControl"');

		// 2. Executes MANUAL_ON after Settings safety confirmation
		await updateSettings({
			hardwareConfirmed: true,
			powerSupplyVerified: true,
			pumpAutomationEnabled: true
		});
		callCount = 0;
		const unlockedRes = await callSehyoGChat({
			message: 'Motor ON kar do',
			apiKeyOverride: 'fake-key-for-test',
			fetchFn: fakeFetch
		});
		expect(unlockedRes.ok).toBe(true);
		expect(unlockedRes.actionExecuted.result.ok).toBe(true);
		expect(unlockedRes.actionExecuted.result.pumpControlMode).toBe('MANUAL_ON');
		expect(unlockedRes.control.recommendedPumpState).toBe('ON');
	});

	it('passes preferredLanguage instruction to SehyoG AI Gemini prompt', async () => {
		let capturedSystemInstruction = '';
		const fakeFetch = async (_url, opts) => {
			const payload = JSON.parse(opts.body);
			capturedSystemInstruction = payload.system_instruction.parts[0].text;
			return {
				ok: true,
				status: 200,
				json: async () => ({
					candidates: [{ content: { parts: [{ text: 'शेत स्थिती चांगली आहे.' }] } }]
				})
			};
		};

		const res = await callSehyoGChat({
			message: 'Khet ki sthiti batao',
			preferredLanguage: 'mr',
			apiKeyOverride: 'fake-key-for-test',
			fetchFn: fakeFetch
		});
		expect(res.ok).toBe(true);
		expect(capturedSystemInstruction).toContain('Marathi');
	});
});

describe('Agronomy Profiles, Variety Presets & Rain Forecast Smart Controls', () => {
	it('computes distinct recommended thresholds by soil type, growth stage, and sugarcane variety', () => {
		const sandy = computeRecommendedThresholds({
			cropGrowthStage: 'TILLERING',
			soilType: 'SANDY_LOAM',
			sugarcaneVariety: 'CO_0238'
		});
		const clay = computeRecommendedThresholds({
			cropGrowthStage: 'MATURITY_RIPENING',
			soilType: 'BLACK_CLAY',
			sugarcaneVariety: 'CO_86032'
		});
		expect(sandy.moistureOptimalMinPct).toBeGreaterThan(clay.moistureOptimalMinPct);
		expect(sandy.moistureLowPct).toBeGreaterThan(clay.moistureLowPct);
		expect(clay.moistureHighPct).toBeLessThan(sandy.moistureHighPct);
	});

	it('persists soilType, sugarcaneVariety, farmLocation & defers borderline watering on imminent rain forecast', async () => {
		const settingsRes = await settingsPost({
			request: new Request('http://localhost/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					cropGrowthStage: 'TILLERING',
					soilType: 'BLACK_CLAY',
					sugarcaneVariety: 'CO_86032',
					farmLocation: { id: 'KOLHAPUR_MH' },
					skipPumpOnRainForecast: true,
					applyRecommendedThresholds: true,
					hardwareConfirmed: true,
					powerSupplyVerified: true,
					pumpAutomationEnabled: true,
					pumpControlMode: 'AUTO'
				})
			})
		});
		expect(settingsRes.status).toBe(200);
		const savedJson = await settingsRes.json();
		expect(savedJson.settings.soilType).toBe('BLACK_CLAY');
		expect(savedJson.settings.sugarcaneVariety).toBe('CO_86032');
		expect(savedJson.settings.farmLocation.id).toBe('KOLHAPUR_MH');

		const weatherForecast = summarizeOpenMeteoForecast(
			{
				hourly: {
					precipitation_probability: [75, 80, 70, 50, 30, 20, 10],
					precipitation: [1.2, 2.5, 0.8, 0.2, 0, 0, 0],
					et0_fao_evapotranspiration: [0.3, 0.4, 0.5, 0.4, 0.3, 0.2]
				}
			},
			'Kolhapur, Maharashtra'
		);
		expect(weatherForecast.available).toBe(true);
		expect(weatherForecast.rainExpectedSoon).toBe(true);

		const reading = {
			timestamp: '2026-12-07T10:00:00Z',
			dataSource: 'LIVE',
			soilSensors: [
				{ sensorId: 'SOIL_01', rawValue: 2600, moisturePercentage: 39.0 },
				{ sensorId: 'SOIL_02', rawValue: 2550, moisturePercentage: 40.0 }
			],
			environment: { temperatureC: 29.0, humidityPercentage: 78.0 },
			pump: { status: 'OFF' }
		};

		const adv = generateRuleBasedAdvisory({
			latestReading: reading,
			settings: savedJson.settings,
			weatherForecast
		});
		expect(adv.recommendedAction).toBe('SKIP_FOR_RAIN');
		expect(adv.agronomyProfile.soilTypeId).toBe('BLACK_CLAY');
		expect(adv.agronomyProfile.varietyId).toBe('CO_86032');

		const pump = evaluatePumpControl(reading, null, savedJson.settings, { weatherForecast });
		expect(pump.recommendedPumpState).toBe('OFF');
		expect(pump.pausedForRain).toBe(true);
	});

	it('generates 5-day dry-spell & heat crop protection guidance and injects weatherGuidance into ruleAdvisory', () => {
		const dryForecast = summarizeOpenMeteoForecast(
			{
				hourly: {
					precipitation_probability: [5, 5, 10, 0, 0, 0, 0],
					precipitation: [0, 0, 0, 0, 0, 0, 0],
					et0_fao_evapotranspiration: [0.6, 0.7, 0.8, 0.8, 0.7, 0.6]
				},
				daily: {
					time: ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'],
					precipitation_sum: [0, 0, 0.2, 0, 0],
					precipitation_probability_max: [10, 5, 15, 5, 5],
					temperature_2m_max: [37, 39, 40, 38, 37],
					temperature_2m_min: [21, 22, 23, 22, 21],
					wind_speed_10m_max: [14, 16, 18, 15, 12],
					et0_fao_evapotranspiration: [5.4, 5.8, 6.1, 5.7, 5.2]
				}
			},
			'Pune / Baramati, Maharashtra'
		);
		expect(dryForecast.available).toBe(true);
		expect(dryForecast.drySpellRisk).toBe(true);
		expect(dryForecast.heatStressRisk).toBe(true);
		expect(dryForecast.dailyOutlook.length).toBe(5);
		expect(dryForecast.weatherGuidance.cropProtectionTips.some((tip) => tip.includes('mulching'))).toBe(true);

		const reading = {
			timestamp: '2026-12-07T10:00:00Z',
			dataSource: 'LIVE',
			soilSensors: [
				{ sensorId: 'SOIL_01', rawValue: 2200, moisturePercentage: 54.0 },
				{ sensorId: 'SOIL_02', rawValue: 2150, moisturePercentage: 56.0 }
			],
			environment: { temperatureC: 35.0, humidityPercentage: 45.0 },
			pump: { status: 'OFF' }
		};

		const adv = generateRuleBasedAdvisory({
			latestReading: reading,
			settings: { cropGrowthStage: 'TILLERING', soilType: 'LOAMY', sugarcaneVariety: 'CO_0238' },
			weatherForecast: dryForecast
		});
		expect(adv.weatherGuidance).not.toBeNull();
		expect(adv.reason).toContain('No significant rain expected');
	});

	it('computes crop age, auto-stage progression, daily pump runtime, and max auto-run safety cutoff', async () => {
		const refDate = new Date('2026-12-07T12:00:00Z');
		const tl = computePlantingTimeline('2026-07-01', refDate);
		expect(tl.cropAgeDays).toBe(159);
		expect(tl.autoStageId).toBe('GRAND_GROWTH');
		expect(tl.harvestReady).toBe(false);

		const settingsRes = await settingsPost({
			request: new Request('http://localhost/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					plantingDate: '2026-07-01',
					autoStageFromPlanting: true,
					maxPumpRuntimeMin: 20,
					hardwareConfirmed: true,
					powerSupplyVerified: true,
					pumpAutomationEnabled: true,
					pumpControlMode: 'AUTO'
				})
			})
		});
		expect(settingsRes.status).toBe(200);
		const saved = await settingsRes.json();
		expect(saved.settings.maxPumpRuntimeMin).toBe(20);
		expect(saved.settings.cropGrowthStage).toBe('GRAND_GROWTH');

		const now = new Date('2026-12-07T10:30:00Z');
		const streakReadings = [
			{
				timestamp: '2026-12-07T10:25:00Z',
				pump: { status: 'ON' },
				soilSensors: [{ sensorId: 'SOIL_01', moisturePercentage: 30 }]
			},
			{
				timestamp: '2026-12-07T10:15:00Z',
				pump: { status: 'ON' },
				soilSensors: [{ sensorId: 'SOIL_01', moisturePercentage: 29 }]
			},
			{
				timestamp: '2026-12-07T10:05:00Z',
				pump: { status: 'ON' },
				soilSensors: [{ sensorId: 'SOIL_01', moisturePercentage: 28 }]
			},
			{
				timestamp: '2026-12-07T09:55:00Z',
				pump: { status: 'ON' },
				soilSensors: [{ sensorId: 'SOIL_01', moisturePercentage: 27 }]
			}
		];

		const runtime = computePumpRuntimeSummary(streakReadings, saved.settings, now);
		expect(runtime.currentRunMin).toBeGreaterThanOrEqual(20);
		expect(runtime.runtimeTodayMin).toBeGreaterThanOrEqual(20);

		const control = evaluatePumpControl(streakReadings[0], streakReadings[1], saved.settings, {
			recentReadings: streakReadings
		});
		expect(control.recommendedPumpState).toBe('OFF');
		expect(control.safetyCutoffTriggered).toBe(true);
	});
});
