import { getGeminiApiKey, getGeminiModel, logServerEvent } from '$backend/services/config.js';
import {
	getSettings,
	updateSettings,
	getStorageInfo,
	getDevices,
	getSensors,
	getReadings,
	getAlerts
} from '$backend/services/store.js';
import { computeDeviceConnectivity } from '$backend/services/alerts.js';
import { generateRuleBasedAdvisory, getMlAdvisory } from '$backend/services/advisory.js';
import {
	evaluatePumpControl,
	computePumpRuntimeSummary,
	VALID_PUMP_CONTROL_MODES
} from '$backend/services/pumpControl.js';
import {
	getSoilTypeProfile,
	getSugarcaneVarietyProfile,
	resolveFarmLocation,
	computePlantingTimeline
} from '$backend/services/agronomy.js';
import { getWeatherForecastForSettings } from '$backend/services/weather.js';

function summarizeSensorSeries(readings) {
	if (!readings.length) return { count: 0 };
	const s1 = [];
	const s2 = [];
	const temps = [];
	const hums = [];
	for (const r of readings) {
		const soil1 = (r.soilSensors || []).find((s) => s.sensorId === 'SOIL_01');
		const soil2 = (r.soilSensors || []).find((s) => s.sensorId === 'SOIL_02');
		if (soil1?.moisturePercentage !== null && soil1?.moisturePercentage !== undefined) {
			s1.push(Number(soil1.moisturePercentage));
		}
		if (soil2?.moisturePercentage !== null && soil2?.moisturePercentage !== undefined) {
			s2.push(Number(soil2.moisturePercentage));
		}
		if (r.environment?.temperatureC !== null && r.environment?.temperatureC !== undefined) {
			temps.push(Number(r.environment.temperatureC));
		}
		if (r.environment?.humidityPercentage !== null && r.environment?.humidityPercentage !== undefined) {
			hums.push(Number(r.environment.humidityPercentage));
		}
	}
	const stats = (arr) =>
		arr.length
			? {
					min: Number(Math.min(...arr).toFixed(2)),
					max: Number(Math.max(...arr).toFixed(2)),
					avg: Number((arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(2))
				}
			: null;
	return {
		count: readings.length,
		SOIL_01_pct: stats(s1),
		SOIL_02_pct: stats(s2),
		temperatureC: stats(temps),
		humidityPct: stats(hums)
	};
}

/**
 * Gather live AgriCloud hardware, telemetry, rule advisory, and ML model context
 * so SehyoG AI answers strictly from observed system state.
 */
export async function buildAgriCloudContext() {
	const settings = await getSettings();
	const activeMode = settings.mode === 'MOCK' ? 'MOCK' : 'LIVE';
	const [storage, devicesRaw, sensors, readings, alerts, weatherForecast] = await Promise.all([
		getStorageInfo(),
		getDevices(),
		getSensors(),
		getReadings({ dataSource: activeMode, limit: 20 }),
		getAlerts({ dataSource: activeMode, limit: 8 }),
		getWeatherForecastForSettings(settings)
	]);

	const latestReading = readings[0] || null;
	const previousReading = readings[1] || null;

	const devices = devicesRaw.map((d) => ({
		deviceId: d.deviceId,
		name: d.name,
		connectivity:
			activeMode === 'MOCK'
				? { status: 'MOCK_SIMULATED', ageSec: 0 }
				: computeDeviceConnectivity(d, settings.deviceOfflineTimeoutSec || 120)
	}));

	const ruleAdvisory = generateRuleBasedAdvisory({
		latestReading,
		plots: [],
		settings,
		weatherForecast
	});
	const mlAdvisory = await getMlAdvisory({
		latestReading,
		readings: readings.slice(0, 12),
		activeMode,
		settings,
		weatherForecast
	});
	const pumpControl = evaluatePumpControl(latestReading, previousReading, settings, {
		weatherForecast,
		recentReadings: readings
	});
	const pumpRuntime = computePumpRuntimeSummary(readings, settings);
	const plantingTimeline = computePlantingTimeline(settings.plantingDate);

	return {
		generatedAt: new Date().toISOString(),
		mode: activeMode,
		storage: {
			activeBackend: storage.activeBackend,
			mongodbConnected: storage.mongodb?.connected || false
		},
		devices,
		sensors: sensors.map((s) => ({
			sensorId: s.sensorId,
			label: s.label,
			plotId: s.plotId,
			dryRaw: s.dryRaw,
			wetRaw: s.wetRaw,
			calibrated: s.calibrated
		})),
		settings: {
			cropType: settings.cropType,
			cropGrowthStage: settings.cropGrowthStage,
			plantingDate: settings.plantingDate || null,
			autoStageFromPlanting: settings.autoStageFromPlanting !== false,
			maxPumpRuntimeMin: Number(settings.maxPumpRuntimeMin ?? 30),
			soilType: getSoilTypeProfile(settings.soilType).label,
			sugarcaneVariety: getSugarcaneVarietyProfile(settings.sugarcaneVariety).label,
			farmLocation: resolveFarmLocation(settings.farmLocation),
			skipPumpOnRainForecast: settings.skipPumpOnRainForecast !== false,
			hardwareConfirmed: Boolean(settings.hardwareConfirmed),
			powerSupplyVerified: Boolean(settings.powerSupplyVerified),
			pumpAutomationEnabled: Boolean(settings.pumpAutomationEnabled),
			pumpControlMode: settings.pumpControlMode || 'AUTO',
			thresholds: settings.thresholds
		},
		plantingTimeline,
		pumpRuntime,
		weatherForecast,
		pumpControl,
		latestReading,
		recent20Summary: summarizeSensorSeries(readings),
		recentAlerts: alerts.map((a) => ({
			type: a.type,
			severity: a.severity,
			message: a.message,
			timestamp: a.timestamp,
			acknowledged: a.acknowledged
		})),
		ruleAdvisory,
		mlAdvisory: {
			modelStatus: mlAdvisory.modelStatus,
			transparencyLabel: mlAdvisory.transparencyLabel,
			trainedOn: mlAdvisory.trainedOn,
			modelName: mlAdvisory.modelName,
			modelVersion: mlAdvisory.modelVersion,
			trainedAt: mlAdvisory.trainedAt,
			soilMoisture1Future: mlAdvisory.soilMoisture1Future,
			soilMoisture2Future: mlAdvisory.soilMoisture2Future,
			sensorForecasts: mlAdvisory.sensorForecasts,
			recommendedAction: mlAdvisory.recommendedAction,
			decision: mlAdvisory.decision,
			reason: mlAdvisory.reason,
			note: mlAdvisory.note,
			modelsCompared: mlAdvisory.modelsCompared,
			datasetSummary: mlAdvisory.datasetSummary,
			dataQuality: mlAdvisory.dataQuality,
			classification: mlAdvisory.classification,
			limitations: mlAdvisory.limitations,
			dataFreshness: mlAdvisory.dataFreshness
		}
	};
}

/**
 * Execute safety-checked server actions requested by Gemini tool calls.
 */
export async function executeSehyoGTool(toolName, args = {}) {
	if (toolName !== 'set_pump_mode') {
		return { ok: false, error: `Unknown tool: ${toolName}` };
	}

	const requestedMode = String(args?.mode || '').trim().toUpperCase();
	if (!VALID_PUMP_CONTROL_MODES.includes(requestedMode)) {
		return {
			ok: false,
			error: `Invalid mode '${requestedMode}'. Allowed values: AUTO, MANUAL_ON, MANUAL_OFF.`
		};
	}

	const settings = await getSettings();
	const safetyUnlocked = Boolean(
		settings.hardwareConfirmed && settings.powerSupplyVerified && settings.pumpAutomationEnabled
	);

	if (!safetyUnlocked) {
		return {
			ok: false,
			blockedBySafetyLock: true,
			pumpControlMode: settings.pumpControlMode || 'AUTO',
			recommendedPumpState: 'OFF',
			message:
				'Pump control is safety-locked in Settings. Ask the user to enable hardwareConfirmed, powerSupplyVerified, and pumpAutomationEnabled in /settings first.'
		};
	}

	const updated = await updateSettings({ pumpControlMode: requestedMode });
	const activeMode = updated.mode === 'MOCK' ? 'MOCK' : 'LIVE';
	const recent = await getReadings({ dataSource: activeMode, limit: 2 });
	const control = evaluatePumpControl(recent[0] || null, recent[1] || null, updated);

	logServerEvent('info', 'api/chat', 'SehyoG AI updated pump control mode', {
		requestedMode,
		recommendedPumpState: control.recommendedPumpState,
		reason: args?.reason || ''
	});

	return {
		ok: true,
		blockedBySafetyLock: false,
		pumpControlMode: control.pumpControlMode,
		recommendedPumpState: control.recommendedPumpState,
		reason: control.reason,
		message: `Pump mode set to ${control.pumpControlMode}; ESP32 command is ${control.recommendedPumpState} (applied on next ~2s poll).`
	};
}

const SEHYOG_TOOLS = [
	{
		functionDeclarations: [
			{
				name: 'set_pump_mode',
				description:
					'Control the AgriCloud ESP32 water pump/relay mode. Use MANUAL_ON to turn the motor ON, MANUAL_OFF to turn the motor OFF, or AUTO for soil-moisture threshold automation (45%-75%). Enforces Settings hardware safety lock.',
				parameters: {
					type: 'OBJECT',
					properties: {
						mode: {
							type: 'STRING',
							enum: ['AUTO', 'MANUAL_ON', 'MANUAL_OFF'],
							description: 'Target pump control mode.'
						},
						reason: {
							type: 'STRING',
							description: 'Short explanation of why the user requested this mode.'
						}
					},
					required: ['mode']
				}
			}
		]
	}
];

function extractGeminiTextAndCalls(data) {
	const parts = data?.candidates?.[0]?.content?.parts || [];
	const texts = [];
	const calls = [];
	for (const p of parts) {
		if (p?.text) texts.push(p.text);
		if (p?.functionCall) calls.push(p.functionCall);
	}
	return { text: texts.join('\n').trim(), calls, parts };
}

/**
 * Send a chat turn to Gemini with live AgriCloud + ML context and motor-control tool calling.
 */
export async function callSehyoGChat({
	message,
	history = [],
	preferredLanguage = 'en',
	apiKeyOverride = null,
	modelOverride = null,
	fetchFn = fetch
}) {
	const apiKey = (apiKeyOverride ?? getGeminiApiKey()).trim();
	const model = (modelOverride ?? getGeminiModel()).trim();
	const langNames = {
		en: 'English',
		hi: 'Hindi (हिन्दी)',
		mr: 'Marathi (मराठी)',
		pa: 'Punjabi (ਪੰਜਾਬੀ)',
		gu: 'Gujarati (ગુજરાતી)'
	};
	const targetLang = langNames[preferredLanguage] || 'English';

	if (!apiKey) {
		return {
			ok: false,
			configured: false,
			assistantName: 'SehyoG AI',
			model,
			error: 'GEMINI_API_KEY is not configured on the server yet.'
		};
	}

	const contextSnapshot = await buildAgriCloudContext();
	const systemText = [
		'You are SehyoG AI, the built-in smart sugarcane irrigation & hardware assistant for AgriCloud.',
		'You have complete live access to the AgriCloud telemetry, hardware status, farm region/soil/variety profile, multi-day Open-Meteo weather & rain forecast, Rule-Based Sugarcane Advisory, and the trained Sugarcane AI/ML Model.',
		'Strict rules:',
		`1. User UI preferred language is ${targetLang}. Reply concisely and clearly in ${targetLang} unless the user explicitly writes in another language (Hindi/Marathi/Punjabi/Gujarati/Hinglish/English).`,
		'2. Cite ONLY exact numbers, timestamps, forecasts, statuses, and model metrics from the JSON context below. Never invent readings or metrics.',
		'3. Whenever summarizing today status, irrigation planning, weather, or crop care, explicitly include the weatherForecast outlook (next 6h/5-day rain or dry spell risk), irrigation decision, and practical sugarcane crop protection tips (from weatherForecast.weatherGuidance.cropProtectionTips & soil/variety profile).',
		'4. When asked to turn the motor/pump ON, OFF, or switch to AUTO mode, ALWAYS call the set_pump_mode tool — never claim you changed the motor state without invoking set_pump_mode and inspecting its tool output.',
		'5. If set_pump_mode returns blockedBySafetyLock=true, explain clearly that Settings safety confirmation (hardwareConfirmed, powerSupplyVerified, pumpAutomationEnabled) must be enabled on /settings first.',
		'',
		'LIVE AGRICLOUD & AI MODEL CONTEXT JSON:',
		JSON.stringify(contextSnapshot)
	].join('\n');

	const contents = [];
	for (const turn of (history || []).slice(-10)) {
		if (!turn?.text) continue;
		contents.push({
			role: turn.role === 'model' ? 'model' : 'user',
			parts: [{ text: String(turn.text).slice(0, 1500) }]
		});
	}
	contents.push({ role: 'user', parts: [{ text: String(message) }] });

	const modelCandidates = Array.from(
		new Set([model, 'gemini-3.5-flash-lite', 'gemini-3.5-flash'].filter(Boolean))
	);

	let activeModel = model;
	let actionExecuted = null;
	let latestControl = contextSnapshot.pumpControl;

	for (let round = 0; round < 3; round++) {
		let res = null;
		let data = {};
		const bodyJson = JSON.stringify({
			system_instruction: { parts: [{ text: systemText }] },
			contents,
			tools: SEHYOG_TOOLS,
			generationConfig: {
				temperature: 0.2,
				maxOutputTokens: 700
			}
		});

		for (let idx = 0; idx < modelCandidates.length; idx++) {
			activeModel = modelCandidates[idx];
			const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(activeModel)}:generateContent`;
			res = await fetchFn(endpoint, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'x-goog-api-key': apiKey
				},
				body: bodyJson
			});
			data = await res.json().catch(() => ({}));
			if (res.ok || ![404, 429, 503].includes(res.status)) break;
		}

		if (!res || !res.ok) {
			const msg = data?.error?.message || `Gemini API returned HTTP ${res?.status || 502}`;
			logServerEvent('error', 'api/chat', 'Gemini request failed', {
				status: res?.status || 502,
				model: activeModel,
				msg
			});
			return {
				ok: false,
				configured: true,
				assistantName: 'SehyoG AI',
				model: activeModel,
				error: msg
			};
		}

		const { text, calls, parts } = extractGeminiTextAndCalls(data);
		if (!calls.length) {
			return {
				ok: true,
				configured: true,
				assistantName: 'SehyoG AI',
				model: activeModel,
				reply: text || 'No response returned by Gemini.',
				actionExecuted,
				control: latestControl
			};
		}

		contents.push({ role: 'model', parts });
		const fnResponses = [];
		for (const fc of calls) {
			const result = await executeSehyoGTool(fc.name, fc.args || {});
			actionExecuted = { tool: fc.name, args: fc.args || {}, result };
			if (result.ok) {
				latestControl = {
					pumpAutomationEnabled: true,
					pumpControlMode: result.pumpControlMode,
					recommendedPumpState: result.recommendedPumpState,
					reason: result.reason
				};
			}
			fnResponses.push({
				functionResponse: {
					name: fc.name,
					response: result
				}
			});
		}
		contents.push({ role: 'user', parts: fnResponses });
	}

	return {
		ok: true,
		configured: true,
		assistantName: 'SehyoG AI',
		model,
		reply: actionExecuted?.result?.message || 'Action processed.',
		actionExecuted,
		control: latestControl
	};
}
