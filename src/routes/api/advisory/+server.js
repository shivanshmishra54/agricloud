import { json } from '@sveltejs/kit';
import { getCorsHeaders, verifyDeviceToken } from '$lib/server/config.js';
import {
	getSettings,
	getPlots,
	getReadings,
	saveAdvisory,
	getAdvisories,
	saveMlReport
} from '$lib/server/store.js';
import { generateRuleBasedAdvisory, getMlAdvisory } from '$lib/server/advisory.js';

export const GET = async ({ url, request }) => {
	const headers = getCorsHeaders(request);
	try {
		const settings = await getSettings();
		const activeMode = settings.mode === 'MOCK' ? 'MOCK' : 'LIVE';
		const [plots, readings, history] = await Promise.all([
			getPlots(),
			getReadings({ dataSource: activeMode, limit: 12 }),
			getAdvisories({ dataSource: activeMode, limit: 15 })
		]);

		const latestReading = readings[0] || null;
		const previousReading = readings[1] || null;

		const ruleAdvisory = generateRuleBasedAdvisory({
			latestReading,
			plots,
			settings
		});
		const mlAdvisory = await getMlAdvisory({
			latestReading,
			previousReading,
			readings,
			activeMode,
			settings
		});

		if (url.searchParams.get('persist') === 'true' && latestReading) {
			await saveAdvisory({
				...ruleAdvisory,
				predictedMoisturePct: mlAdvisory.predictedNextMoisturePct ?? null,
				soilMoisture1Future: mlAdvisory.soilMoisture1Future ?? null,
				soilMoisture2Future: mlAdvisory.soilMoisture2Future ?? null
			});
		}

		return json(
			{
				ok: true,
				mode: activeMode,
				ruleAdvisory,
				mlAdvisory,
				history
			},
			{ headers }
		);
	} catch (err) {
		return json({ ok: false, error: err.message }, { status: 500, headers });
	}
};

export const POST = async ({ request }) => {
	const headers = getCorsHeaders(request);
	const auth = verifyDeviceToken(request);
	if (!auth.authorized) {
		return json({ ok: false, error: 'Unauthorized' }, { status: 401, headers });
	}

	let body;
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, error: 'Invalid JSON payload' }, { status: 400, headers });
	}

	if (!body || typeof body !== 'object' || !body.status || !body.trainedOn) {
		return json(
			{ ok: false, error: 'ML report must include status and trainedOn' },
			{ status: 400, headers }
		);
	}

	const saved = await saveMlReport(body);
	return json({ ok: true, model: saved.selectedModel?.name || null, status: saved.status }, { status: 201, headers });
};
