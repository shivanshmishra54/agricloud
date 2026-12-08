import { json } from '@sveltejs/kit';
import { getCorsHeaders } from '$backend/services/config.js';
import { getPlots, upsertPlot } from '$backend/services/store.js';
import { validatePlotPayload } from '$backend/services/validation.js';

export const GET = async ({ request }) => {
	const plots = await getPlots();
	return json({ ok: true, plots }, { headers: getCorsHeaders(request) });
};

export const POST = async ({ request }) => {
	const headers = getCorsHeaders(request);
	let body;
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid JSON payload' }, { status: 400, headers });
	}
	const validation = validatePlotPayload(body);
	if (!validation.valid) {
		return json(
			{ ok: false, error: 'Validation failed', details: validation.errors },
			{ status: 400, headers }
		);
	}
	const saved = await upsertPlot(validation.data);
	return json({ ok: true, plot: saved }, { headers });
};
