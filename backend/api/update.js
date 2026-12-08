import { json } from '@sveltejs/kit';
import { getCorsHeaders, verifyDeviceToken, logServerEvent } from '$backend/services/config.js';
import { adaptLegacyUpdatePayload, validateTelemetryPayload } from '$backend/services/validation.js';
import { evaluateTelemetryAlerts } from '$backend/services/alerts.js';
import {
	saveTelemetry,
	getReadings,
	getSettings,
	updateSettings,
	addAlerts
} from '$backend/services/store.js';

export const OPTIONS = async ({ request }) => {
	return new Response(null, { status: 204, headers: getCorsHeaders(request) });
};

export const POST = async ({ request }) => {
	const headers = getCorsHeaders(request);
	const auth = verifyDeviceToken(request);
	if (!auth.authorized) {
		return json({ ok: false, error: 'Unauthorized device token' }, { status: 401, headers });
	}

	let body;
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid JSON request body' }, { status: 400, headers });
	}

	const adapted = adaptLegacyUpdatePayload(body);
	const validation = validateTelemetryPayload(adapted, { defaultDataSource: 'LIVE' });
	if (!validation.valid) {
		return json(
			{ ok: false, error: 'Validation failed', details: validation.errors },
			{ status: 400, headers }
		);
	}

	try {
		const settings = await getSettings();
		const prev = await getReadings({ dataSource: validation.data.dataSource, limit: 1 });
		const saved = await saveTelemetry(validation.data);
		const alerts = evaluateTelemetryAlerts(saved, prev[0] || null, settings);
		if (alerts.length > 0) await addAlerts(alerts);

		// Preserve optional threshold/systemStatus updates from legacy payloads safely
		const settingsPatch = {};
		if (body.threshold !== undefined && Number.isFinite(Number(body.threshold))) {
			settingsPatch.threshold = Number(body.threshold);
		}
		if (body.systemStatus !== undefined && (body.systemStatus === 0 || body.systemStatus === 1)) {
			settingsPatch.systemStatus = body.systemStatus;
		}
		if (Object.keys(settingsPatch).length > 0) {
			await updateSettings(settingsPatch);
		}

		return json({ ok: true, message: 'saved', readingId: saved.readingId }, { headers });
	} catch (err) {
		logServerEvent('error', 'api/update', 'POST failed', { error: err.message });
		return json({ ok: false, error: 'Failed to save legacy telemetry' }, { status: 500, headers });
	}
};
