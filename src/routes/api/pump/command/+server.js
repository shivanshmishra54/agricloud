import { json } from '@sveltejs/kit';
import { getCorsHeaders, verifyDeviceToken } from '$lib/server/config.js';
import { evaluatePumpControl } from '$lib/server/pumpControl.js';
import { getReadings, getSettings } from '$lib/server/store.js';

export const OPTIONS = async ({ request }) => {
	return new Response(null, { status: 204, headers: getCorsHeaders(request) });
};

/**
 * Lightweight read-only pump command endpoint for low-latency ESP32 polling (1.5-2s)
 * without flooding telemetry storage.
 */
export const GET = async ({ request }) => {
	const headers = {
		...getCorsHeaders(request),
		'Cache-Control': 'no-store'
	};

	const auth = verifyDeviceToken(request);
	if (!auth.authorized) {
		const status = auth.missingServerKey ? 503 : 401;
		return json(
			{
				ok: false,
				error: auth.missingServerKey
					? 'Server device authentication not configured'
					: 'Unauthorized device token'
			},
			{ status, headers }
		);
	}

	try {
		const settings = await getSettings();
		const activeMode = settings.mode === 'MOCK' ? 'MOCK' : 'LIVE';
		const recent = await getReadings({ dataSource: activeMode, limit: 2 });
		const control = evaluatePumpControl(recent[0] || null, recent[1] || null, settings);

		return json(
			{
				ok: true,
				pumpAutomationEnabled: control.pumpAutomationEnabled,
				pumpControlMode: control.pumpControlMode,
				recommendedPumpState: control.recommendedPumpState,
				reason: control.reason,
				updatedAt: settings.updatedAt || null
			},
			{ headers }
		);
	} catch {
		return json({ ok: false, error: 'Failed to read pump command' }, { status: 500, headers });
	}
};
