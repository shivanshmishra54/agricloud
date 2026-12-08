import { json } from '@sveltejs/kit';
import { getCorsHeaders, isModeSwitchAllowed } from '$backend/services/config.js';
import { getSettings, updateSettings, clearMockData } from '$backend/services/store.js';
import { ensureMockDataSeeded } from '$backend/services/mockData.js';

export const GET = async ({ request }) => {
	const settings = await getSettings();
	return json(
		{
			ok: true,
			mode: settings.mode,
			modeSwitchAllowed: isModeSwitchAllowed()
		},
		{ headers: getCorsHeaders(request) }
	);
};

export const POST = async ({ request }) => {
	const headers = getCorsHeaders(request);
	if (!isModeSwitchAllowed()) {
		return json(
			{ ok: false, error: 'Runtime mode switching is disabled by server configuration' },
			{ status: 403, headers }
		);
	}

	let body;
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid JSON payload' }, { status: 400, headers });
	}

	const mode = String(body.mode || '').toUpperCase();
	if (mode !== 'MOCK' && mode !== 'LIVE') {
		return json({ ok: false, error: 'mode must be MOCK or LIVE' }, { status: 400, headers });
	}

	if (body.resetMock === true) {
		await clearMockData();
	}

	const updated = await updateSettings({ mode });
	if (mode === 'MOCK') {
		await ensureMockDataSeeded();
	}

	return json({ ok: true, mode: updated.mode }, { headers });
};
