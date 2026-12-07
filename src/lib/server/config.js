import { env } from '$env/dynamic/private';

/**
 * Returns the configured initial operating mode ('MOCK' or 'LIVE').
 * Defaults to 'MOCK' when AGRICLOUD_MODE is not explicitly set to 'LIVE'.
 */
export function isProductionRuntime() {
	if (process.env.VITEST) return false;
	return process.env.VERCEL === '1' || process.env.NODE_ENV === 'production';
}

export function getEnvMode() {
	const raw = (env.AGRICLOUD_MODE || '').trim().toUpperCase();
	if (raw === 'LIVE') return 'LIVE';
	if (raw === 'MOCK') return 'MOCK';
	return env.MONGODB_URI || isProductionRuntime() ? 'LIVE' : 'MOCK';
}

export function isModeSwitchAllowed() {
	return (env.ALLOW_MODE_SWITCH || 'true').trim().toLowerCase() !== 'false';
}

export function getDeviceApiKey() {
	return (env.DEVICE_API_KEY || '').trim();
}

export function getMongoUri() {
	return (env.MONGODB_URI || '').trim();
}

export function getMongoDbName() {
	return (env.MONGODB_DB_NAME || 'agricloud').trim();
}

export function getGeminiApiKey() {
	return (env.GEMINI_API_KEY || process.env.GEMINI_API_KEY || '').trim();
}

export function getGeminiModel() {
	return (env.GEMINI_MODEL || process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite').trim();
}

export function getCorsHeaders(request) {
	const allowedRaw = (env.ALLOWED_ORIGINS || '*').trim();
	const origin = request?.headers?.get('origin') || '';

	let allowOrigin = '*';
	if (allowedRaw !== '*') {
		const allowedList = allowedRaw
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean);
		if (origin && allowedList.includes(origin)) {
			allowOrigin = origin;
		} else if (allowedList.length > 0) {
			allowOrigin = allowedList[0];
		}
	}

	return {
		'Access-Control-Allow-Origin': allowOrigin,
		'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
		'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-device-token'
	};
}

/**
 * Verifies ESP32 device token if DEVICE_API_KEY is configured in environment.
 * Rejects unconfigured keys automatically in production runtimes.
 */
export function verifyDeviceToken(request) {
	const expected = getDeviceApiKey();
	if (!expected) {
		if (isProductionRuntime()) {
			return { authorized: false, authConfigured: false, missingServerKey: true };
		}
		return { authorized: true, authConfigured: false, missingServerKey: false };
	}

	const headerToken = request.headers.get('x-device-token')?.trim() || '';
	const authHeader = request.headers.get('authorization')?.trim() || '';
	const bearerToken = authHeader.toLowerCase().startsWith('bearer ')
		? authHeader.slice(7).trim()
		: '';

	const provided = headerToken || bearerToken;
	if (!provided || provided !== expected) {
		return { authorized: false, authConfigured: true, missingServerKey: false };
	}

	return { authorized: true, authConfigured: true, missingServerKey: false };
}

export function logServerEvent(level, scope, message, meta = {}) {
	const entry = {
		ts: new Date().toISOString(),
		level,
		scope,
		message,
		...meta
	};
	if (level === 'error') {
		console.error(JSON.stringify(entry));
	} else if (level === 'warn') {
		console.warn(JSON.stringify(entry));
	} else {
		console.info(JSON.stringify(entry));
	}
}
