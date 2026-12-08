import { getCorsHeaders } from '$backend/services/config.js';
import { getReadings, getSettings } from '$backend/services/store.js';

function csvEscape(val) {
	if (val === null || val === undefined) return '';
	const str = String(val);
	if (str.includes(',') || str.includes('"') || str.includes('\n')) {
		return `"${str.replaceAll('"', '""')}"`;
	}
	return str;
}

export const GET = async ({ url, request }) => {
	const settings = await getSettings();
	const requested = url.searchParams.get('dataSource')?.toUpperCase();
	const dataSource = requested === 'LIVE' || requested === 'MOCK' ? requested : settings.mode;
	const limit = Math.max(1, Math.min(2000, parseInt(url.searchParams.get('limit') || '500', 10)));

	const readings = await getReadings({ dataSource, limit });

	const header = [
		'readingId',
		'timestamp',
		'dataSource',
		'deviceId',
		'soil1_sensorId',
		'soil1_raw',
		'soil1_pct',
		'soil1_plotId',
		'soil2_sensorId',
		'soil2_raw',
		'soil2_pct',
		'soil2_plotId',
		'soil3_sensorId',
		'soil3_raw',
		'soil3_pct',
		'soil3_plotId',
		'temperatureC',
		'humidityPercentage',
		'flowPulseCount',
		'flowRateLpm',
		'totalLitres',
		'pumpStatus'
	];

	const lines = [header.join(',')];
	for (const r of readings) {
		const s1 = r.soilSensors?.[0] || {};
		const s2 = r.soilSensors?.[1] || {};
		const s3 = r.soilSensors?.[2] || {};
		const row = [
			r.readingId,
			r.timestamp,
			r.dataSource,
			r.deviceId,
			s1.sensorId ?? '',
			s1.rawValue ?? '',
			s1.moisturePercentage ?? '',
			s1.plotId ?? '',
			s2.sensorId ?? '',
			s2.rawValue ?? '',
			s2.moisturePercentage ?? '',
			s2.plotId ?? '',
			s3.sensorId ?? '',
			s3.rawValue ?? '',
			s3.moisturePercentage ?? '',
			s3.plotId ?? '',
			r.environment?.temperatureC ?? '',
			r.environment?.humidityPercentage ?? '',
			r.waterFlow?.pulseCount ?? '',
			r.waterFlow?.flowRate ?? '',
			r.waterFlow?.totalLitres ?? '',
			r.pump?.status ?? ''
		].map(csvEscape);
		lines.push(row.join(','));
	}

	const filename = `agricloud-telemetry-${dataSource.toLowerCase()}-${new Date().toISOString().slice(0, 10)}.csv`;
	return new Response(lines.join('\n'), {
		status: 200,
		headers: {
			...getCorsHeaders(request),
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${filename}"`
		}
	});
};
