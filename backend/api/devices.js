import { json } from '@sveltejs/kit';
import { getCorsHeaders } from '$backend/services/config.js';
import { getDevices, upsertDevice, getSettings } from '$backend/services/store.js';
import { computeDeviceConnectivity } from '$backend/services/alerts.js';

export const GET = async ({ request }) => {
	const [devices, settings] = await Promise.all([getDevices(), getSettings()]);
	const enriched = devices.map((d) => ({
		...d,
		connectivity: computeDeviceConnectivity(d, settings.deviceOfflineTimeoutSec || 120)
	}));
	return json({ ok: true, devices: enriched }, { headers: getCorsHeaders(request) });
};

export const POST = async ({ request }) => {
	const headers = getCorsHeaders(request);
	try {
		const body = await request.json();
		const deviceId = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
		if (!deviceId || !/^[A-Za-z0-9_-]+$/.test(deviceId)) {
			return json({ ok: false, error: 'Invalid deviceId' }, { status: 400, headers });
		}
		const devices = await getDevices();
		const existing = devices.find((d) => d.deviceId === deviceId) || {};
		const saved = await upsertDevice({
			...existing,
			deviceId,
			deviceName: body.deviceName || existing.deviceName || deviceId,
			firmwareVersion: body.firmwareVersion ?? existing.firmwareVersion ?? null,
			hardwareVerified:
				body.hardwareVerified !== undefined
					? Boolean(body.hardwareVerified)
					: Boolean(existing.hardwareVerified),
			automationAllowed: false,
			notes: body.notes ?? existing.notes ?? '',
			status: existing.status || 'OFFLINE',
			lastSeenAt: existing.lastSeenAt || null
		});
		return json({ ok: true, device: saved }, { headers });
	} catch (err) {
		return json({ ok: false, error: err.message }, { status: 500, headers });
	}
};
