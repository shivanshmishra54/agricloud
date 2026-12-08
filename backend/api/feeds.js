import { json } from '@sveltejs/kit';
import { getCorsHeaders } from '$backend/services/config.js';
import { getReadings, getSettings } from '$backend/services/store.js';

export const GET = async ({ url, request }) => {
	const headers = getCorsHeaders(request);
	try {
		const limit = Math.max(1, Math.min(500, parseInt(url.searchParams.get('limit') || '20', 10)));
		const settings = await getSettings();
		const docs = await getReadings({ dataSource: settings.mode, limit });

		// Legacy ThingSpeak-compatible mapping preserved for backward compatibility
		const feeds = docs.map((doc) => {
			const primary = doc.soilSensors?.[0];
			return {
				field1:
					primary?.rawValue !== null && primary?.rawValue !== undefined
						? String(primary.rawValue)
						: null,
				field2: doc.pump?.status === 'ON' ? '1' : '0',
				field3: String(settings.systemStatus ?? 0),
				field4: String(settings.threshold ?? 2600),
				field5:
					doc.environment?.temperatureC !== null && doc.environment?.temperatureC !== undefined
						? String(doc.environment.temperatureC)
						: null,
				field6:
					doc.environment?.humidityPercentage !== null &&
					doc.environment?.humidityPercentage !== undefined
						? String(doc.environment.humidityPercentage)
						: null,
				created_at: new Date(doc.timestamp).toISOString(),
				dataSource: doc.dataSource
			};
		});

		return json({ channel: { id: 'agricloud', mode: settings.mode }, feeds }, { headers });
	} catch (err) {
		console.error('GET /api/feeds error', err);
		return json({ error: 'Server error' }, { status: 500, headers });
	}
};
