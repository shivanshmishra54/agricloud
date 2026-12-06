import { json } from '@sveltejs/kit';
import { getCorsHeaders } from '$lib/server/config.js';
import { getReadings, getSettings } from '$lib/server/store.js';

export const GET = async ({ request }) => {
	const headers = getCorsHeaders(request);
	try {
		const settings = await getSettings();
		const latest = await getReadings({ dataSource: settings.mode, limit: 1 });
		return json(latest[0] || null, { headers });
	} catch (err) {
		return json({ ok: false, error: String(err) }, { status: 500, headers });
	}
};
