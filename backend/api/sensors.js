import { json } from '@sveltejs/kit';
import { getCorsHeaders } from '$backend/services/config.js';
import { getSensors, updateSensorConfig } from '$backend/services/store.js';
import { validateSensorConfigPayload } from '$backend/services/validation.js';

export const GET = async ({ request }) => {
	const sensors = await getSensors();
	return json({ ok: true, sensors }, { headers: getCorsHeaders(request) });
};

export const PATCH = async ({ request }) => {
	const headers = getCorsHeaders(request);
	let body;
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid JSON payload' }, { status: 400, headers });
	}
	const validation = validateSensorConfigPayload(body);
	if (!validation.valid) {
		return json(
			{ ok: false, error: 'Validation failed', details: validation.errors },
			{ status: 400, headers }
		);
	}

	const updated = await updateSensorConfig(validation.data);
	if (!updated) {
		return json({ ok: false, error: 'Sensor not found' }, { status: 404, headers });
	}
	return json({ ok: true, sensor: updated }, { headers });
};
