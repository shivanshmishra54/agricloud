import { json } from '@sveltejs/kit';
import { getCorsHeaders, verifyDeviceToken, logServerEvent } from '$lib/server/config.js';
import { validateTelemetryPayload } from '$lib/server/validation.js';
import { evaluateTelemetryAlerts } from '$lib/server/alerts.js';
import {
	saveTelemetry,
	findDuplicateTelemetry,
	getReadings,
	getSettings,
	addAlerts
} from '$lib/server/store.js';

const MAX_TELEMETRY_BYTES = 16384; // 16 KB abuse protection limit
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;
const rateBuckets = new Map();

function checkRateLimit(request) {
	if (process.env.VITEST) return { limited: false };
	const clientIp =
		request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
		request.headers.get('x-real-ip') ||
		'unknown';
	const now = Date.now();
	const entry = rateBuckets.get(clientIp);
	if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
		rateBuckets.set(clientIp, { windowStart: now, count: 1 });
		if (rateBuckets.size > 500) {
			const firstKey = rateBuckets.keys().next().value;
			rateBuckets.delete(firstKey);
		}
		return { limited: false };
	}
	entry.count += 1;
	if (entry.count > RATE_LIMIT_MAX_REQUESTS) {
		return { limited: true };
	}
	return { limited: false };
}

export const OPTIONS = async ({ request }) => {
	return new Response(null, { status: 204, headers: getCorsHeaders(request) });
};

export const GET = async ({ url, request }) => {
	const headers = getCorsHeaders(request);
	try {
		const settings = await getSettings();
		const requestedSource = url.searchParams.get('dataSource')?.toUpperCase();
		const dataSource =
			requestedSource === 'LIVE' || requestedSource === 'MOCK'
				? requestedSource
				: settings.mode;
		const limit = Math.max(1, Math.min(2000, parseInt(url.searchParams.get('limit') || '100', 10)));
		const startDate = url.searchParams.get('startDate') || null;
		const endDate = url.searchParams.get('endDate') || null;

		const readings = await getReadings({ dataSource, limit, startDate, endDate });
		return json({ ok: true, dataSource, count: readings.length, readings }, { headers });
	} catch (err) {
		logServerEvent('error', 'api/telemetry', 'GET failed', { error: err.message });
		return json({ ok: false, error: 'Failed to retrieve telemetry' }, { status: 500, headers });
	}
};

export const POST = async ({ request }) => {
	const headers = getCorsHeaders(request);

	const auth = verifyDeviceToken(request);
	if (!auth.authorized) {
		if (auth.missingServerKey) {
			logServerEvent('error', 'api/telemetry', 'DEVICE_API_KEY missing in production environment');
			return json(
				{ ok: false, error: 'Server telemetry authentication is not configured' },
				{ status: 503, headers }
			);
		}
		logServerEvent('warn', 'api/telemetry', 'Unauthorized device telemetry attempt');
		return json({ ok: false, error: 'Unauthorized device token' }, { status: 401, headers });
	}

	if (checkRateLimit(request).limited) {
		logServerEvent('warn', 'api/telemetry', 'Telemetry rate limit exceeded');
		return json(
			{ ok: false, error: 'Too many telemetry requests; slow down polling cadence' },
			{ status: 429, headers: { ...headers, 'Retry-After': '60' } }
		);
	}

	const contentLength = Number(request.headers.get('content-length') || 0);
	if (contentLength > MAX_TELEMETRY_BYTES) {
		return json(
			{ ok: false, error: `Payload too large (max ${MAX_TELEMETRY_BYTES} bytes)` },
			{ status: 413, headers }
		);
	}

	let rawText;
	let body;
	try {
		rawText = await request.text();
		if (Buffer.byteLength(rawText, 'utf8') > MAX_TELEMETRY_BYTES) {
			return json(
				{ ok: false, error: `Payload too large (max ${MAX_TELEMETRY_BYTES} bytes)` },
				{ status: 413, headers }
			);
		}
		body = JSON.parse(rawText);
	} catch {
		return json({ ok: false, error: 'Invalid JSON request body' }, { status: 400, headers });
	}

	const validation = validateTelemetryPayload(body, { defaultDataSource: 'LIVE' });
	if (!validation.valid) {
		logServerEvent('warn', 'api/telemetry', 'Payload validation failed', {
			errors: validation.errors
		});
		return json(
			{ ok: false, error: 'Validation failed', details: validation.errors },
			{ status: 400, headers }
		);
	}

	try {
		// Prevent duplicate records on ESP32 network retries using explicit device timestamps
		if (validation.data.timestampSource === 'DEVICE') {
			const existing = await findDuplicateTelemetry({
				deviceId: validation.data.deviceId,
				dataSource: validation.data.dataSource,
				timestamp: validation.data.timestamp
			});
			if (existing) {
				return json(
					{
						ok: true,
						duplicate: true,
						readingId: existing.readingId,
						deviceId: validation.data.deviceId,
						timestamp: existing.timestamp,
						message: 'Duplicate device timestamp ignored'
					},
					{ status: 200, headers }
				);
			}
		}

		const settings = await getSettings();
		const previousList = await getReadings({
			dataSource: validation.data.dataSource,
			limit: 1
		});
		const saved = await saveTelemetry(validation.data);
		const triggeredAlerts = evaluateTelemetryAlerts(saved, previousList[0] || null, settings);
		if (triggeredAlerts.length > 0) {
			await addAlerts(triggeredAlerts);
		}

		const automationAllowed = Boolean(
			settings.pumpAutomationEnabled &&
				settings.hardwareConfirmed &&
				settings.powerSupplyVerified
		);

		let controlMode = ['AUTO', 'MANUAL_ON', 'MANUAL_OFF'].includes(settings.pumpControlMode)
			? settings.pumpControlMode
			: 'AUTO';
		let recommendedPumpState = 'OFF';
		let controlReason = 'Pump automation locked pending hardware safety confirmation.';

		if (!automationAllowed) {
			controlMode = 'AUTO';
		} else if (controlMode === 'MANUAL_ON') {
			recommendedPumpState = 'ON';
			controlReason = 'Manual override active: Pump ON requested from dashboard.';
		} else if (controlMode === 'MANUAL_OFF') {
			recommendedPumpState = 'OFF';
			controlReason = 'Manual override active: Pump OFF requested from dashboard.';
		} else {
			const calibratedMoistures = (saved.soilSensors || [])
				.map((s) => s?.moisturePercentage)
				.filter((v) => v !== null && v !== undefined && Number.isFinite(Number(v)))
				.map(Number);

			if (calibratedMoistures.length === 0) {
				recommendedPumpState = 'OFF';
				controlReason = 'No calibrated soil moisture reading available; pump held OFF for safety.';
			} else {
				const avgMoisture =
					calibratedMoistures.reduce((sum, val) => sum + val, 0) / calibratedMoistures.length;
				const minPct = Number(settings.thresholds?.moistureOptimalMinPct ?? 45);
				const rawMaxPct = Number(settings.thresholds?.moistureOptimalMaxPct ?? 75);
				const maxPct = rawMaxPct > minPct ? rawMaxPct : minPct + 10;
				const prevPumpOn = String(previousList[0]?.pump?.status || '').toUpperCase() === 'ON';

				if (avgMoisture < minPct) {
					recommendedPumpState = 'ON';
					controlReason = `Auto mode: average calibrated moisture (${avgMoisture.toFixed(1)}%) is below target minimum (${minPct}%).`;
				} else if (avgMoisture >= maxPct) {
					recommendedPumpState = 'OFF';
					controlReason = `Auto mode: average calibrated moisture (${avgMoisture.toFixed(1)}%) reached upper target (${maxPct}%).`;
				} else {
					recommendedPumpState = prevPumpOn ? 'ON' : 'OFF';
					controlReason = `Auto mode: moisture (${avgMoisture.toFixed(1)}%) inside ${minPct}%–${maxPct}% hysteresis band; holding ${recommendedPumpState}.`;
				}
			}
		}

		logServerEvent('info', 'api/telemetry', 'Telemetry ingested', {
			deviceId: saved.deviceId,
			readingId: saved.readingId,
			dataSource: saved.dataSource,
			alertsTriggered: triggeredAlerts.length
		});

		return json(
			{
				ok: true,
				readingId: saved.readingId,
				deviceId: saved.deviceId,
				dataSource: saved.dataSource,
				receivedAt: saved.receivedAt,
				alertsTriggered: triggeredAlerts.length,
				control: {
					pumpAutomationEnabled: automationAllowed,
					pumpControlMode: controlMode,
					recommendedPumpState,
					reason: controlReason
				}
			},
			{ status: 201, headers }
		);
	} catch (err) {
		logServerEvent('error', 'api/telemetry', 'Failed to persist telemetry', { error: err.message });
		return json({ ok: false, error: 'Failed to persist telemetry' }, { status: 500, headers });
	}
};
