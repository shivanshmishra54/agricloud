import { json } from '@sveltejs/kit';
import { getCorsHeaders } from '$backend/services/config.js';
import { getSettings, getReadings, saveTelemetry, addAlerts, clearMockData } from '$backend/services/store.js';
import { ensureMockDataSeeded, generateNextMockPayload } from '$backend/services/mockData.js';
import { evaluateTelemetryAlerts } from '$backend/services/alerts.js';

export const POST = async ({ request }) => {
	const headers = getCorsHeaders(request);
	const settings = await getSettings();

	let body = {};
	try {
		body = await request.json().catch(() => ({}));
	} catch {
		body = {};
	}

	if (body.action === 'reset') {
		await clearMockData();
		const seeded = await ensureMockDataSeeded();
		return json({ ok: true, action: 'reset', ...seeded }, { headers });
	}

	if (settings.mode !== 'MOCK') {
		return json(
			{
				ok: false,
				error: 'Mock telemetry generation is blocked while operating in LIVE mode.'
			},
			{ status: 409, headers }
		);
	}

	const prevList = await getReadings({ dataSource: 'MOCK', limit: 1 });
	const payload = generateNextMockPayload(prevList[0] || null);
	if (body.pumpStatus === 'ON' || body.pumpStatus === 'OFF') {
		payload.pump.status = body.pumpStatus;
		if (body.pumpStatus === 'ON') {
			payload.waterFlow.flowRate = 2.4;
			payload.waterFlow.pulseCount = 360;
			payload.waterFlow.totalLitres = Math.round(((prevList[0]?.waterFlow?.totalLitres ?? 4.2) + 0.8) * 100) / 100;
		}
	}

	const saved = await saveTelemetry(payload);
	const triggered = evaluateTelemetryAlerts(saved, prevList[0] || null, settings);
	if (triggered.length > 0) await addAlerts(triggered);

	return json({ ok: true, reading: saved, alertsTriggered: triggered.length }, { status: 201, headers });
};
