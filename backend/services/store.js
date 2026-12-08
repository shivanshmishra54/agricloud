import fs from 'node:fs/promises';
import path from 'node:path';
import { getDb, getMongoHealth } from './mongodb.js';
import { getEnvMode, isModeSwitchAllowed, isProductionRuntime, logServerEvent } from './config.js';
import {
	createDefaultDevices,
	createDefaultPlots,
	createDefaultSensors,
	createDefaultSettings
} from './defaults.js';
import { computeCalibratedMoisture } from './validation.js';

const LOCAL_DB_PATH = path.resolve(
	process.env.VITEST ? 'data/agricloud-test-db.json' : 'data/agricloud-local-db.json'
);

let memoryStore = globalThis._agriLocalStore || null;
let mongoSeeded = false;

function createEmptyLocalStore() {
	return {
		devices: createDefaultDevices(),
		plots: createDefaultPlots(),
		sensors: createDefaultSensors(),
		sensor_readings: [],
		irrigation_events: [],
		ai_advisories: [],
		alerts: [],
		ml_models: [],
		settings: createDefaultSettings()
	};
}

async function loadLocalStore() {
	if (memoryStore) return memoryStore;
	try {
		const raw = await fs.readFile(LOCAL_DB_PATH, 'utf-8');
		const parsed = JSON.parse(raw);
		memoryStore = {
			...createEmptyLocalStore(),
			...parsed,
			settings: { ...createDefaultSettings(), ...(parsed.settings || {}) }
		};
	} catch {
		memoryStore = createEmptyLocalStore();
		await saveLocalStore(memoryStore).catch(() => {});
	}
	globalThis._agriLocalStore = memoryStore;
	return memoryStore;
}

async function saveLocalStore(store) {
	memoryStore = store;
	globalThis._agriLocalStore = store;
	try {
		await fs.mkdir(path.dirname(LOCAL_DB_PATH), { recursive: true });
		await fs.writeFile(LOCAL_DB_PATH, JSON.stringify(store, null, 2), 'utf-8');
	} catch (err) {
		logServerEvent('warn', 'localStore', 'Failed to persist local JSON store', {
			error: err.message
		});
	}
}

async function getMongoOrFallback() {
	const strictAtlas =
		isProductionRuntime() || (getEnvMode() === 'LIVE' && !isModeSwitchAllowed());
	try {
		const db = await getDb();
		if (db) {
			if (!mongoSeeded) {
				await seedMongoDefaults(db);
				mongoSeeded = true;
			}
			return { db, backend: 'mongodb' };
		}
		if (strictAtlas) {
			throw new Error('MONGODB_URI is not configured for LIVE production deployment.');
		}
	} catch (err) {
		if (strictAtlas) {
			logServerEvent('error', 'store', 'Production MongoDB Atlas failure (local fallback disabled)', {
				error: err.message
			});
			throw new Error(
				`Production database error: MongoDB Atlas connection failed (${err.message}). Local JSON and MOCK fallbacks are disabled in LIVE production.`
			);
		}
		logServerEvent('warn', 'store', 'Using local fallback store because MongoDB is unavailable', {
			error: err.message
		});
	}
	const local = await loadLocalStore();
	return { db: null, local, backend: 'local' };
}

async function seedMongoDefaults(db) {
	const [devCount, plotCount, sensorCount, settingsDoc] = await Promise.all([
		db.collection('devices').countDocuments(),
		db.collection('plots').countDocuments(),
		db.collection('sensors').countDocuments(),
		db.collection('settings').findOne({ _id: 'singleton' })
	]);

	if (devCount === 0) {
		await db.collection('devices').insertMany(createDefaultDevices());
	}
	if (plotCount === 0) {
		await db.collection('plots').insertMany(createDefaultPlots());
	}
	if (sensorCount === 0) {
		await db.collection('sensors').insertMany(createDefaultSensors());
	}
	if (!settingsDoc) {
		await db.collection('settings').insertOne(createDefaultSettings());
	}
}

export async function getStorageInfo() {
	const mongo = await getMongoHealth();
	return {
		activeBackend: mongo.connected ? 'mongodb' : 'local-json-fallback',
		mongodb: mongo
	};
}

export async function getSettings() {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		const doc = await ctx.db.collection('settings').findOne({ _id: 'singleton' });
		const defaults = createDefaultSettings();
		if (!doc) return defaults;
		return {
			...defaults,
			...doc,
			thresholds: { ...defaults.thresholds, ...(doc.thresholds || {}) },
			mode: !isModeSwitchAllowed() ? getEnvMode() : doc.mode || getEnvMode()
		};
	}
	return {
		...ctx.local.settings,
		mode: !isModeSwitchAllowed() ? getEnvMode() : ctx.local.settings.mode || getEnvMode()
	};
}

export async function updateSettings(partialUpdates) {
	const current = await getSettings();
	const next = {
		...current,
		...partialUpdates,
		thresholds: {
			...(current.thresholds || {}),
			...(partialUpdates.thresholds || {})
		},
		updatedAt: new Date().toISOString()
	};

	// Enforce safety lock: pumpAutomationEnabled and MANUAL_ON cannot be active without hardware confirmation
	if (!next.hardwareConfirmed || !next.powerSupplyVerified) {
		next.pumpAutomationEnabled = false;
		next.pumpControlMode = 'AUTO';
	}
	if (!next.pumpAutomationEnabled && next.pumpControlMode === 'MANUAL_ON') {
		next.pumpControlMode = 'AUTO';
	}
	if (!['AUTO', 'MANUAL_ON', 'MANUAL_OFF'].includes(next.pumpControlMode)) {
		next.pumpControlMode = 'AUTO';
	}

	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db
			.collection('settings')
			.updateOne({ _id: 'singleton' }, { $set: next }, { upsert: true });
		return next;
	}
	ctx.local.settings = next;
	await saveLocalStore(ctx.local);
	return next;
}

export async function getDevices() {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		return ctx.db.collection('devices').find({}, { projection: { _id: 0 } }).toArray();
	}
	return ctx.local.devices;
}

export async function upsertDevice(device) {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db
			.collection('devices')
			.updateOne({ deviceId: device.deviceId }, { $set: device }, { upsert: true });
		return device;
	}
	const idx = ctx.local.devices.findIndex((d) => d.deviceId === device.deviceId);
	if (idx >= 0) ctx.local.devices[idx] = { ...ctx.local.devices[idx], ...device };
	else ctx.local.devices.push(device);
	await saveLocalStore(ctx.local);
	return device;
}

export async function getPlots() {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		return ctx.db.collection('plots').find({}, { projection: { _id: 0 } }).toArray();
	}
	return ctx.local.plots;
}

export async function upsertPlot(plot) {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db
			.collection('plots')
			.updateOne({ plotId: plot.plotId }, { $set: plot }, { upsert: true });
		return plot;
	}
	const idx = ctx.local.plots.findIndex((p) => p.plotId === plot.plotId);
	if (idx >= 0) ctx.local.plots[idx] = { ...ctx.local.plots[idx], ...plot };
	else ctx.local.plots.push(plot);
	await saveLocalStore(ctx.local);
	return plot;
}

export async function getSensors() {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		return ctx.db.collection('sensors').find({}, { projection: { _id: 0 } }).toArray();
	}
	return ctx.local.sensors;
}

export async function updateSensorConfig(patch) {
	const sensors = await getSensors();
	const existing = sensors.find((s) => s.sensorId === patch.sensorId);
	if (!existing) return null;

	const updated = {
		...existing,
		...(patch.label !== undefined ? { label: patch.label } : {}),
		...(patch.plotId !== undefined ? { plotId: patch.plotId } : {}),
		...(patch.depthCm !== undefined ? { depthCm: patch.depthCm } : {}),
		...(patch.status !== undefined ? { status: patch.status } : {}),
		calibration: patch.calibration
			? { ...(existing.calibration || {}), ...patch.calibration }
			: existing.calibration
	};

	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db
			.collection('sensors')
			.updateOne({ sensorId: updated.sensorId }, { $set: updated }, { upsert: true });
		return updated;
	}
	const idx = ctx.local.sensors.findIndex((s) => s.sensorId === updated.sensorId);
	ctx.local.sensors[idx] = updated;
	await saveLocalStore(ctx.local);
	return updated;
}

/**
 * Enriches incoming telemetry with configured sensor mappings & calibration,
 * persists it to sensor_readings (and legacy readings for LIVE), and updates device/sensor/irrigation states.
 */
export async function saveTelemetry(telemetry) {
	const [sensors, devices, existingReadings] = await Promise.all([
		getSensors(),
		getDevices(),
		getReadings({ dataSource: telemetry.dataSource, limit: 1 })
	]);

	const sensorMap = new Map(sensors.map((s) => [s.sensorId, s]));
	const previousReading = existingReadings[0] || null;
	const readingId = `rdg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
	const receivedAt = new Date().toISOString();

	const enrichedSoil = telemetry.soilSensors.map((s) => {
		const cfg = sensorMap.get(s.sensorId);
		const plotId = s.plotId !== null && s.plotId !== undefined ? s.plotId : cfg?.plotId ?? null;
		const depthCm = s.depthCm !== null && s.depthCm !== undefined ? s.depthCm : cfg?.depthCm ?? null;
		let moisturePct = s.moisturePercentage;
		if (moisturePct === null && s.rawValue !== null && cfg?.calibration) {
			moisturePct = computeCalibratedMoisture(s.rawValue, cfg.calibration);
		}
		return {
			sensorId: s.sensorId,
			rawValue: s.rawValue,
			moisturePercentage: moisturePct,
			plotId,
			depthCm,
			calibrated: moisturePct !== null
		};
	});

	const readingDoc = {
		readingId,
		deviceId: telemetry.deviceId,
		firmwareVersion: telemetry.firmwareVersion || null,
		timestamp: telemetry.timestamp || receivedAt,
		receivedAt,
		timestampSource: telemetry.timestampSource || 'SERVER',
		dataSource: telemetry.dataSource,
		soilSensors: enrichedSoil,
		environment: telemetry.environment,
		waterFlow: telemetry.waterFlow,
		pump: telemetry.pump
	};

	const ctx = await getMongoOrFallback();

	// Persist normalized reading
	if (ctx.db) {
		await ctx.db.collection('sensor_readings').insertOne({ ...readingDoc });
		// Also write flat legacy doc for /api/feeds backward compatibility when LIVE
		if (readingDoc.dataSource === 'LIVE') {
			const primary = enrichedSoil[0];
			await ctx.db.collection('readings').insertOne({
				moisture: primary?.rawValue ?? null,
				pumpStatus: readingDoc.pump.status === 'ON' ? 1 : 0,
				systemStatus: 0,
				temperature: readingDoc.environment.temperatureC,
				humidity: readingDoc.environment.humidityPercentage,
				dataSource: 'LIVE',
				timestamp: new Date(readingDoc.timestamp)
			});
		}
	} else {
		ctx.local.sensor_readings.unshift(readingDoc);
		if (ctx.local.sensor_readings.length > 2000) {
			ctx.local.sensor_readings = ctx.local.sensor_readings.slice(0, 2000);
		}
	}

	// Update device lastSeenAt & status
	const existingDev = devices.find((d) => d.deviceId === telemetry.deviceId) || {
		deviceId: telemetry.deviceId,
		deviceName: `ESP32 Unit (${telemetry.deviceId})`,
		hardwareVerified: false,
		automationAllowed: false
	};
	await upsertDevice({
		...existingDev,
		status: 'ONLINE',
		lastSeenAt: readingDoc.timestamp,
		firmwareVersion: telemetry.firmwareVersion || existingDev.firmwareVersion || null
	});

	// Update sensor statuses
	for (const s of enrichedSoil) {
		if (sensorMap.has(s.sensorId)) {
			await updateSensorConfig({
				sensorId: s.sensorId,
				status: s.rawValue !== null || s.moisturePercentage !== null ? 'ONLINE' : 'DISCONNECTED'
			});
		}
	}
	if (sensorMap.has('DHT22_01')) {
		await updateSensorConfig({
			sensorId: 'DHT22_01',
			status:
				telemetry.environment.temperatureC !== null ||
				telemetry.environment.humidityPercentage !== null
					? 'ONLINE'
					: 'DISCONNECTED'
		});
	}
	if (sensorMap.has('FLOW_01')) {
		await updateSensorConfig({
			sensorId: 'FLOW_01',
			status:
				telemetry.waterFlow.pulseCount !== null ||
				telemetry.waterFlow.flowRate !== null ||
				telemetry.waterFlow.totalLitres !== null
					? 'ONLINE'
					: 'IDLE'
		});
	}

	// Track irrigation event transitions (OFF/UNKNOWN -> ON, ON -> OFF)
	await trackIrrigationTransition(readingDoc, previousReading);

	if (!ctx.db) {
		await saveLocalStore(ctx.local);
	}

	return readingDoc;
}

async function trackIrrigationTransition(current, previous) {
	const prevStatus = previous?.pump?.status || 'OFF';
	const currStatus = current.pump?.status || 'OFF';

	if (prevStatus !== 'ON' && currStatus === 'ON') {
		await addIrrigationEvent({
			eventId: `irr_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
			pumpStatus: 'ON',
			startTime: current.timestamp,
			endTime: null,
			startTotalLitres: current.waterFlow?.totalLitres ?? 0,
			waterConsumptionLitres: 0,
			irrigationMode: current.dataSource === 'MOCK' ? 'MOCK_SIMULATED' : 'MONITORED',
			plotId: current.soilSensors?.[0]?.plotId || 'PLOT_01',
			dataSource: current.dataSource
		});
	} else if (prevStatus === 'ON' && currStatus !== 'ON') {
		const events = await getIrrigationEvents({ dataSource: current.dataSource, limit: 1 });
		const openEvent = events.find((e) => e.endTime === null);
		if (openEvent) {
			const endLitres = current.waterFlow?.totalLitres ?? openEvent.startTotalLitres ?? 0;
			const consumed = Math.max(0, Math.round((endLitres - (openEvent.startTotalLitres || 0)) * 100) / 100);
			await closeIrrigationEvent(openEvent.eventId, {
				pumpStatus: currStatus,
				endTime: current.timestamp,
				waterConsumptionLitres: consumed
			});
		}
	}
}

export async function findDuplicateTelemetry({ deviceId, dataSource, timestamp }) {
	if (!deviceId || !timestamp) return null;
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		return ctx.db
			.collection('sensor_readings')
			.findOne({ deviceId, dataSource, timestamp }, { projection: { _id: 0, readingId: 1, timestamp: 1 } });
	}
	return (
		(ctx.local.sensor_readings || []).find(
			(r) => r.deviceId === deviceId && r.dataSource === dataSource && r.timestamp === timestamp
		) || null
	);
}

export async function getReadings({ dataSource, limit = 100, startDate = null, endDate = null } = {}) {
	const safeLimit = Math.max(1, Math.min(2000, Number(limit) || 100));
	const ctx = await getMongoOrFallback();

	if (ctx.db) {
		const query = {};
		if (dataSource) query.dataSource = dataSource;
		if (startDate || endDate) {
			query.timestamp = {};
			if (startDate) query.timestamp.$gte = startDate;
			if (endDate) query.timestamp.$lte = endDate;
		}
		return ctx.db
			.collection('sensor_readings')
			.find(query, { projection: { _id: 0 } })
			.sort({ timestamp: -1 })
			.limit(safeLimit)
			.toArray();
	}

	let rows = ctx.local.sensor_readings;
	if (dataSource) rows = rows.filter((r) => r.dataSource === dataSource);
	if (startDate) rows = rows.filter((r) => r.timestamp >= startDate);
	if (endDate) rows = rows.filter((r) => r.timestamp <= endDate);
	return [...rows]
		.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
		.slice(0, safeLimit);
}

export async function insertBulkReadings(readings) {
	if (!readings || readings.length === 0) return;
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db.collection('sensor_readings').insertMany(readings.map((r) => ({ ...r })));
		return;
	}
	ctx.local.sensor_readings = [...readings, ...ctx.local.sensor_readings].slice(0, 2000);
	await saveLocalStore(ctx.local);
}

export async function clearMockData() {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await Promise.all([
			ctx.db.collection('sensor_readings').deleteMany({ dataSource: 'MOCK' }),
			ctx.db.collection('irrigation_events').deleteMany({ dataSource: 'MOCK' }),
			ctx.db.collection('alerts').deleteMany({ dataSource: 'MOCK' }),
			ctx.db.collection('ai_advisories').deleteMany({ dataSource: 'MOCK' })
		]);
		return;
	}
	ctx.local.sensor_readings = ctx.local.sensor_readings.filter((r) => r.dataSource !== 'MOCK');
	ctx.local.irrigation_events = ctx.local.irrigation_events.filter((e) => e.dataSource !== 'MOCK');
	ctx.local.alerts = ctx.local.alerts.filter((a) => a.dataSource !== 'MOCK');
	ctx.local.ai_advisories = ctx.local.ai_advisories.filter((a) => a.dataSource !== 'MOCK');
	await saveLocalStore(ctx.local);
}

export async function getIrrigationEvents({ dataSource, limit = 50 } = {}) {
	const safeLimit = Math.max(1, Math.min(500, Number(limit) || 50));
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		const query = dataSource ? { dataSource } : {};
		return ctx.db
			.collection('irrigation_events')
			.find(query, { projection: { _id: 0 } })
			.sort({ startTime: -1 })
			.limit(safeLimit)
			.toArray();
	}
	let rows = ctx.local.irrigation_events;
	if (dataSource) rows = rows.filter((e) => e.dataSource === dataSource);
	return [...rows]
		.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime())
		.slice(0, safeLimit);
}

export async function addIrrigationEvent(event) {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db.collection('irrigation_events').insertOne({ ...event });
		return event;
	}
	ctx.local.irrigation_events.unshift(event);
	await saveLocalStore(ctx.local);
	return event;
}

export async function closeIrrigationEvent(eventId, updates) {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db.collection('irrigation_events').updateOne({ eventId }, { $set: updates });
		return;
	}
	const idx = ctx.local.irrigation_events.findIndex((e) => e.eventId === eventId);
	if (idx >= 0) {
		ctx.local.irrigation_events[idx] = { ...ctx.local.irrigation_events[idx], ...updates };
		await saveLocalStore(ctx.local);
	}
}

export async function getAlerts({ dataSource, limit = 100 } = {}) {
	const safeLimit = Math.max(1, Math.min(500, Number(limit) || 100));
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		const query = dataSource ? { dataSource } : {};
		return ctx.db
			.collection('alerts')
			.find(query, { projection: { _id: 0 } })
			.sort({ createdAt: -1 })
			.limit(safeLimit)
			.toArray();
	}
	let rows = ctx.local.alerts;
	if (dataSource) rows = rows.filter((a) => a.dataSource === dataSource);
	return [...rows]
		.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
		.slice(0, safeLimit);
}

export async function addAlerts(alertsList) {
	if (!alertsList || alertsList.length === 0) return;
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db.collection('alerts').insertMany(alertsList.map((a) => ({ ...a })));
		return;
	}
	ctx.local.alerts = [...alertsList, ...ctx.local.alerts].slice(0, 500);
	await saveLocalStore(ctx.local);
}

export async function acknowledgeAlert(alertId) {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db.collection('alerts').updateOne({ alertId }, { $set: { acknowledged: true } });
		return true;
	}
	const item = ctx.local.alerts.find((a) => a.alertId === alertId);
	if (item) {
		item.acknowledged = true;
		await saveLocalStore(ctx.local);
		return true;
	}
	return false;
}

export async function saveAdvisory(advisory) {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db.collection('ai_advisories').insertOne({ ...advisory });
		return advisory;
	}
	ctx.local.ai_advisories.unshift(advisory);
	ctx.local.ai_advisories = ctx.local.ai_advisories.slice(0, 200);
	await saveLocalStore(ctx.local);
	return advisory;
}

export async function getAdvisories({ dataSource, limit = 20 } = {}) {
	const safeLimit = Math.max(1, Math.min(200, Number(limit) || 20));
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		const query = dataSource ? { dataSource } : {};
		return ctx.db
			.collection('ai_advisories')
			.find(query, { projection: { _id: 0 } })
			.sort({ createdAt: -1 })
			.limit(safeLimit)
			.toArray();
	}
	let rows = ctx.local.ai_advisories;
	if (dataSource) rows = rows.filter((a) => a.dataSource === dataSource);
	return rows.slice(0, safeLimit);
}

export async function saveMlReport(report) {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		await ctx.db
			.collection('ml_models')
			.updateOne({ _id: 'latest' }, { $set: { ...report, _id: 'latest' } }, { upsert: true });
		return report;
	}
	ctx.local.ml_models = [report];
	await saveLocalStore(ctx.local);
	return report;
}

export async function getLatestMlReport() {
	const ctx = await getMongoOrFallback();
	if (ctx.db) {
		return ctx.db.collection('ml_models').findOne({ _id: 'latest' }, { projection: { _id: 0 } });
	}
	return (ctx.local.ml_models || [])[0] || null;
}
