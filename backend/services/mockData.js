import { getEnvMode, isModeSwitchAllowed } from './config.js';
import { computeCalibratedMoisture } from './validation.js';
import {
	insertBulkReadings,
	addIrrigationEvent,
	addAlerts,
	getReadings,
	getSensors,
	upsertDevice,
	updateSensorConfig
} from './store.js';

/**
 * Generates explicitly tagged DEMO/MOCK readings (48 points over last 24 hours)
 * modeling 3 soil sensors (mulched Plot 1, non-mulched Plot 2, spare Plot 3),
 * DHT22 temp/humidity, YF-S201 water flow, and simulated pump activity.
 */
export function buildMockHistoryReadings(hours = 24, intervalMinutes = 30) {
	const totalPoints = Math.max(12, Math.round((hours * 60) / intervalMinutes));
	const now = Date.now();
	const readings = [];
	const events = [];

	// Demo calibration endpoints for mock sensors (12-bit ESP32 ADC)
	const mockCal = { isCalibrated: true, dryRaw: 3000, wetRaw: 1100 };

	let mulchedPct = 66.0;
	let nonMulchedPct = 62.0;
	let sparePct = 55.0;
	let totalLitres = 0;
	let pumpActive = false;
	let currentEvent = null;

	for (let i = totalPoints - 1; i >= 0; i--) {
		const ts = new Date(now - i * intervalMinutes * 60 * 1000);
		const hour = ts.getHours() + ts.getMinutes() / 60;

		// Diurnal temperature & humidity curve
		const tempC = Math.round((27 + 6 * Math.sin(((hour - 9) / 24) * 2 * Math.PI)) * 10) / 10;
		const humidityPct =
			Math.round((64 - 14 * Math.sin(((hour - 9) / 24) * 2 * Math.PI)) * 10) / 10;

		// Mulched soil loses moisture more slowly than non-mulched soil
		const evapFactor = Math.max(0.2, (tempC - 18) / 22);
		mulchedPct -= 0.45 * evapFactor;
		nonMulchedPct -= 0.95 * evapFactor;
		sparePct -= 0.65 * evapFactor;

		// Trigger simulated irrigation when non-mulched drops below 38%
		let flowRate = 0;
		let pulseCount = 0;
		if (!pumpActive && nonMulchedPct < 38) {
			pumpActive = true;
			currentEvent = {
				eventId: `irr_mock_${ts.getTime()}`,
				pumpStatus: 'ON',
				startTime: ts.toISOString(),
				endTime: null,
				startTotalLitres: totalLitres,
				waterConsumptionLitres: 0,
				irrigationMode: 'MOCK_SIMULATED',
				plotId: 'PLOT_02',
				dataSource: 'MOCK'
			};
		} else if (pumpActive) {
			flowRate = 2.4; // L/min simulated micro submersible pump
			const litresStep = flowRate * (intervalMinutes / 60) * 6; // short ~3-min pulse within 30-min window
			totalLitres = Math.round((totalLitres + litresStep) * 100) / 100;
			pulseCount = Math.round(litresStep * 450);
			mulchedPct = Math.min(76, mulchedPct + 5.5);
			nonMulchedPct = Math.min(72, nonMulchedPct + 11.5);
			sparePct = Math.min(68, sparePct + 7.5);

			if (nonMulchedPct >= 66) {
				pumpActive = false;
				if (currentEvent) {
					currentEvent.pumpStatus = 'OFF';
					currentEvent.endTime = ts.toISOString();
					currentEvent.waterConsumptionLitres =
						Math.round((totalLitres - currentEvent.startTotalLitres) * 100) / 100;
					events.push(currentEvent);
					currentEvent = null;
				}
			}
		}

		mulchedPct = Math.round(Math.max(18, Math.min(85, mulchedPct)) * 10) / 10;
		nonMulchedPct = Math.round(Math.max(15, Math.min(85, nonMulchedPct)) * 10) / 10;
		sparePct = Math.round(Math.max(20, Math.min(85, sparePct)) * 10) / 10;

		const pctToRaw = (pct) => Math.round(mockCal.dryRaw - (pct / 100) * (mockCal.dryRaw - mockCal.wetRaw));

		readings.push({
			readingId: `rdg_mock_${ts.getTime()}_${i}`,
			deviceId: 'AGRICLOUD_ESP32_01',
			firmwareVersion: '1.0.0-mock',
			timestamp: ts.toISOString(),
			receivedAt: ts.toISOString(),
			timestampSource: 'MOCK_GENERATOR',
			dataSource: 'MOCK',
			soilSensors: [
				{
					sensorId: 'SOIL_01',
					rawValue: pctToRaw(mulchedPct),
					moisturePercentage: mulchedPct,
					plotId: 'PLOT_01',
					depthCm: 15,
					calibrated: true
				},
				{
					sensorId: 'SOIL_02',
					rawValue: pctToRaw(nonMulchedPct),
					moisturePercentage: nonMulchedPct,
					plotId: 'PLOT_02',
					depthCm: 15,
					calibrated: true
				},
				{
					sensorId: 'SOIL_03',
					rawValue: pctToRaw(sparePct),
					moisturePercentage: sparePct,
					plotId: null,
					depthCm: null,
					calibrated: true
				}
			],
			environment: {
				temperatureC: tempC,
				humidityPercentage: humidityPct
			},
			waterFlow: {
				pulseCount,
				flowRate: pumpActive ? flowRate : 0,
				totalLitres
			},
			pump: {
				status: pumpActive ? 'ON' : 'OFF'
			}
		});
	}

	if (currentEvent) {
		events.push(currentEvent);
	}

	// Return newest-first
	return {
		readings: readings.reverse(),
		events: events.reverse()
	};
}

export async function ensureMockDataSeeded() {
	if (!isModeSwitchAllowed() && getEnvMode() === 'LIVE') {
		return { seeded: false, skipped: true };
	}
	const existing = await getReadings({ dataSource: 'MOCK', limit: 1 });
	if (existing.length > 0) return { seeded: false, count: existing.length };

	const { readings, events } = buildMockHistoryReadings(24, 30);
	await insertBulkReadings(readings);
	for (const ev of events) {
		await addIrrigationEvent(ev);
	}

	// Mark demo calibration endpoints on sensors only if still uncalibrated when seeding mock
	const sensors = await getSensors();
	for (const s of sensors) {
		if (s.sensorType === 'SOIL_MOISTURE' && !s.calibration?.isCalibrated) {
			await updateSensorConfig({
				sensorId: s.sensorId,
				status: 'MOCK_ACTIVE',
				depthCm: s.sensorId === 'SOIL_03' ? null : 15,
				calibration: {
					...s.calibration,
					dryRaw: 3000,
					wetRaw: 1100,
					isCalibrated: true,
					notes: 'Demo calibration values for MOCK mode testing; replace with real soil calibration.'
				}
			});
		}
	}

	await upsertDevice({
		deviceId: 'AGRICLOUD_ESP32_01',
		deviceName: 'ESP32 NodeMCU CP2102 Field Unit 1',
		status: 'MOCK_SIMULATED',
		lastSeenAt: readings[0]?.timestamp || new Date().toISOString(),
		firmwareVersion: '1.0.0-mock',
		hardwareVerified: false,
		automationAllowed: false
	});

	await addAlerts([
		{
			alertId: `alt_mock_${Date.now()}`,
			type: 'MOCK_MODE_ACTIVE',
			severity: 'INFO',
			message: 'DEMO/MOCK mode active: displaying explicitly tagged synthetic readings for testing.',
			sensorId: null,
			deviceId: 'AGRICLOUD_ESP32_01',
			dataSource: 'MOCK',
			acknowledged: false,
			createdAt: new Date().toISOString()
		}
	]);

	return { seeded: true, count: readings.length };
}

/**
 * Generates one fresh incremental MOCK reading based on the latest MOCK reading.
 */
export function generateNextMockPayload(latestMock) {
	const prevSoil = latestMock?.soilSensors || [];
	const getPrevPct = (id, fallback) => {
		const found = prevSoil.find((s) => s.sensorId === id);
		if (found && typeof found.moisturePercentage === 'number') return found.moisturePercentage;
		if (found && typeof found.rawValue === 'number') {
			return computeCalibratedMoisture(found.rawValue, { isCalibrated: true, dryRaw: 3000, wetRaw: 1100 }) ?? fallback;
		}
		return fallback;
	};

	const p1 = Math.max(20, Math.min(82, Math.round((getPrevPct('SOIL_01', 60) + (Math.random() * 1.4 - 0.9)) * 10) / 10));
	const p2 = Math.max(18, Math.min(82, Math.round((getPrevPct('SOIL_02', 52) + (Math.random() * 1.6 - 1.1)) * 10) / 10));
	const p3 = Math.max(20, Math.min(82, Math.round((getPrevPct('SOIL_03', 50) + (Math.random() * 1.4 - 0.9)) * 10) / 10));

	const pctToRaw = (pct) => Math.round(3000 - (pct / 100) * 1900);
	const prevTemp = latestMock?.environment?.temperatureC ?? 29.2;
	const prevHum = latestMock?.environment?.humidityPercentage ?? 61.5;
	const prevTotalL = latestMock?.waterFlow?.totalLitres ?? 4.2;

	return {
		deviceId: 'AGRICLOUD_ESP32_01',
		firmwareVersion: '1.0.0-mock',
		timestamp: new Date().toISOString(),
		dataSource: 'MOCK',
		soilSensors: [
			{ sensorId: 'SOIL_01', rawValue: pctToRaw(p1), moisturePercentage: p1, plotId: 'PLOT_01', depthCm: 15 },
			{ sensorId: 'SOIL_02', rawValue: pctToRaw(p2), moisturePercentage: p2, plotId: 'PLOT_02', depthCm: 15 },
			{ sensorId: 'SOIL_03', rawValue: pctToRaw(p3), moisturePercentage: p3, plotId: null, depthCm: null }
		],
		environment: {
			temperatureC: Math.round(Math.max(16, Math.min(42, prevTemp + (Math.random() - 0.5) * 0.6)) * 10) / 10,
			humidityPercentage: Math.round(Math.max(28, Math.min(92, prevHum + (Math.random() - 0.5) * 1.2)) * 10) / 10
		},
		waterFlow: {
			pulseCount: 0,
			flowRate: 0,
			totalLitres: prevTotalL
		},
		pump: {
			status: 'OFF'
		}
	};
}
