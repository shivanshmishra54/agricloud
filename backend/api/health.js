import { json } from '@sveltejs/kit';
import {
	getCorsHeaders,
	getDeviceApiKey,
	isModeSwitchAllowed,
	isProductionRuntime
} from '$backend/services/config.js';
import { getSettings, getStorageInfo } from '$backend/services/store.js';

export const GET = async ({ request }) => {
	const headers = getCorsHeaders(request);
	const isProd = isProductionRuntime();
	try {
		const [storage, settings] = await Promise.all([getStorageInfo(), getSettings()]);
		const mongoOk = Boolean(storage.mongodb?.connected);
		const healthy = isProd ? mongoOk : true;
		return json(
			{
				ok: healthy,
				service: 'AgriCloud API',
				time: new Date().toISOString(),
				mode: settings.mode,
				modeSwitchAllowed: isModeSwitchAllowed(),
				storage: storage.activeBackend,
				mongodbConnected: mongoOk,
				deviceAuthConfigured: Boolean(getDeviceApiKey()),
				pumpAutomationEnabled: settings.pumpAutomationEnabled
			},
			{ status: healthy ? 200 : 503, headers }
		);
	} catch (err) {
		return json(
			{
				ok: false,
				service: 'AgriCloud API',
				time: new Date().toISOString(),
				error: isProd ? 'Production database connectivity error' : err.message
			},
			{ status: 503, headers }
		);
	}
};

export const OPTIONS = async ({ request }) => {
	return new Response(null, { status: 204, headers: getCorsHeaders(request) });
};
