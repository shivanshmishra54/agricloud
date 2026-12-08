import { json } from '@sveltejs/kit';
import { getCorsHeaders, getGeminiApiKey, getGeminiModel } from '$backend/services/config.js';
import { callSehyoGChat } from '$backend/services/sehyog.js';

export const OPTIONS = async ({ request }) => {
	return new Response(null, { status: 204, headers: getCorsHeaders(request) });
};

export const GET = async ({ request }) => {
	const headers = getCorsHeaders(request);
	return json(
		{
			ok: true,
			assistantName: 'SehyoG AI',
			configured: Boolean(getGeminiApiKey()),
			model: getGeminiModel()
		},
		{ headers }
	);
};

export const POST = async ({ request }) => {
	const headers = getCorsHeaders(request);
	try {
		const body = await request.json();
		const message = typeof body?.message === 'string' ? body.message.trim() : '';
		if (!message) {
			return json({ ok: false, error: 'Message is required.' }, { status: 400, headers });
		}
		if (message.length > 2000) {
			return json({ ok: false, error: 'Message exceeds 2000 character limit.' }, { status: 400, headers });
		}

		const history = Array.isArray(body?.history) ? body.history.slice(-10) : [];
		const preferredLanguage = typeof body?.preferredLanguage === 'string' ? body.preferredLanguage.trim() : 'en';
		const result = await callSehyoGChat({ message, history, preferredLanguage });
		const status = result.ok ? 200 : result.configured === false ? 503 : 502;
		return json(result, { status, headers });
	} catch {
		return json({ ok: false, error: 'Invalid JSON request body.' }, { status: 400, headers });
	}
};
