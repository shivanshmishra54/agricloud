import { json } from '@sveltejs/kit';
import { getCorsHeaders } from '$backend/services/config.js';
import {
	getIrrigationEvents,
	addIrrigationEvent,
	getSettings,
	getReadings,
	saveTelemetry
} from '$backend/services/store.js';
import { generateNextMockPayload } from '$backend/services/mockData.js';

export const GET = async ({ url, request }) => {
	const headers = getCorsHeaders(request);
	const settings = await getSettings();
	const dataSource = url.searchParams.get('dataSource')?.toUpperCase() || settings.mode;
	const limit = Math.max(1, Math.min(200, parseInt(url.searchParams.get('limit') || '50', 10)));
	const events = await getIrrigationEvents({ dataSource, limit });
	return json({ ok: true, dataSource, events }, { headers });
};

export const POST = async ({ request }) => {
	const headers = getCorsHeaders(request);
	const settings = await getSettings();

	let body;
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid JSON payload' }, { status: 400, headers });
	}

	// Safety check: real pump activation is blocked unless hardwareConfirmed + powerSupplyVerified + pumpAutomationEnabled
	if (settings.mode === 'LIVE') {
		if (!settings.hardwareConfirmed || !settings.powerSupplyVerified || !settings.pumpAutomationEnabled) {
			return json(
				{
					ok: false,
					error:
						'Pump automation is LOCKED. Hardware engineer must confirm electrical compatibility, relay wiring, and power supply in Settings before live pump commands are permitted.'
				},
				{ status: 403, headers }
			);
		}
		return json(
			{
				ok: false,
				error: 'Live pump control relies on ESP32 polling /api/devices/AGRICLOUD_ESP32_01/config; direct remote relay trigger is not active.'
			},
			{ status: 501, headers }
		);
	}

	// In MOCK mode, allow simulated pump cycle demonstration
	const action = String(body.action || 'SIMULATE_PULSE').toUpperCase();
	const plotId = body.plotId || 'PLOT_02';
	const litres = Math.max(0.1, Math.min(25, Number(body.litres) || 1.2));

	const prevList = await getReadings({ dataSource: 'MOCK', limit: 1 });
	const mockPayload = generateNextMockPayload(prevList[0] || null);
	mockPayload.pump.status = action === 'STOP' ? 'OFF' : 'ON';
	mockPayload.waterFlow.flowRate = action === 'STOP' ? 0 : 2.4;
	mockPayload.waterFlow.totalLitres =
		Math.round(((prevList[0]?.waterFlow?.totalLitres ?? 4.2) + (action === 'STOP' ? 0 : litres)) * 100) /
		100;

	await saveTelemetry(mockPayload);

	const event = {
		eventId: `irr_sim_${Date.now()}`,
		pumpStatus: action === 'STOP' ? 'OFF' : 'ON',
		startTime: new Date().toISOString(),
		endTime: action === 'SIMULATE_PULSE' ? new Date(Date.now() + 30000).toISOString() : null,
		waterConsumptionLitres: action === 'STOP' ? 0 : litres,
		irrigationMode: 'MOCK_SIMULATED',
		plotId,
		dataSource: 'MOCK'
	};
	await addIrrigationEvent(event);

	return json({ ok: true, simulated: true, event }, { status: 201, headers });
};
