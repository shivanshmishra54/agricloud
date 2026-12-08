import { json } from '@sveltejs/kit';
import { getCorsHeaders } from '$backend/services/config.js';
import { getAlerts, acknowledgeAlert, getSettings } from '$backend/services/store.js';

export const GET = async ({ url, request }) => {
	const headers = getCorsHeaders(request);
	const settings = await getSettings();
	const dataSource = url.searchParams.get('dataSource')?.toUpperCase() || settings.mode;
	const alerts = await getAlerts({ dataSource, limit: 100 });
	return json({ ok: true, dataSource, alerts }, { headers });
};

export const PATCH = async ({ request }) => {
	const headers = getCorsHeaders(request);
	try {
		const body = await request.json();
		if (!body.alertId) {
			return json({ ok: false, error: 'alertId is required' }, { status: 400, headers });
		}
		const ok = await acknowledgeAlert(String(body.alertId));
		if (!ok) {
			return json({ ok: false, error: 'Alert not found' }, { status: 404, headers });
		}
		return json({ ok: true }, { headers });
	} catch (err) {
		return json({ ok: false, error: err.message }, { status: 500, headers });
	}
};
