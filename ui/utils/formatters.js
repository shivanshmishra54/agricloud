/**
 * Shared formatting, status styling, and ApexCharts helpers for AgriCloud.
 * Uses explicit static Tailwind classes so production builds never purge styles.
 */

export function formatTimestamp(ts) {
	if (!ts) return 'No readings yet';
	const d = new Date(ts);
	if (Number.isNaN(d.getTime())) return 'Invalid time';
	return d.toLocaleString('en-IN', {
		month: 'short',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		second: '2-digit'
	});
}

export function formatShortTime(ts) {
	if (!ts) return '';
	const d = new Date(ts);
	if (Number.isNaN(d.getTime())) return '';
	return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}

export function formatNum(val, digits = 1, suffix = '') {
	if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
	return `${Number(val).toFixed(digits)}${suffix}`;
}

export function avgNumbers(arr) {
	const valid = arr.filter((v) => typeof v === 'number' && Number.isFinite(v));
	if (valid.length === 0) return null;
	return valid.reduce((a, b) => a + b, 0) / valid.length;
}

export function minNumber(arr) {
	const valid = arr.filter((v) => typeof v === 'number' && Number.isFinite(v));
	return valid.length > 0 ? Math.min(...valid) : null;
}

export function maxNumber(arr) {
	const valid = arr.filter((v) => typeof v === 'number' && Number.isFinite(v));
	return valid.length > 0 ? Math.max(...valid) : null;
}

export function getSeverityBadgeClass(severity) {
	switch (severity) {
		case 'CRITICAL':
			return 'bg-red-50 text-red-800 border border-red-200';
		case 'WARNING':
			return 'bg-amber-50 text-amber-800 border border-amber-200';
		default:
			return 'bg-[#E8F3EC] text-[#1B4332] border border-[#C3DBC9]';
	}
}

export function getUrgencyStyle(urgency) {
	switch (urgency) {
		case 'HIGH':
			return {
				badge: 'red',
				pillClass: 'bg-red-50 text-red-800 border-red-200',
				box: 'border-red-200 bg-red-50/70 text-red-900'
			};
		case 'MEDIUM':
			return {
				badge: 'yellow',
				pillClass: 'bg-amber-50 text-amber-800 border-amber-200',
				box: 'border-amber-200 bg-amber-50/70 text-amber-900'
			};
		case 'LOW':
			return {
				badge: 'green',
				pillClass: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]',
				box: 'border-[#C3DBC9] bg-[#F2F7F4] text-[#1B4332]'
			};
		default:
			return {
				badge: 'dark',
				pillClass: 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]',
				box: 'border-[#D8E2DC] bg-[#F3EFE6] text-[#1F2924]'
			};
	}
}

export function getActiveSoilConfigs(sensors = []) {
	return (sensors || [])
		.filter((s) => s.sensorType === 'SOIL_MOISTURE' && s.sensorId !== 'SOIL_03')
		.slice(0, 2);
}

export function getActiveSoilReadings(reading) {
	return (reading?.soilSensors || []).filter((s) => s.sensorId !== 'SOIL_03').slice(0, 2);
}

/**
 * Downsample telemetry arrays for clean chart plotting (e.g. 10 readings -> 5 points; 60 -> 15 points).
 * Always terminates on the newest reading.
 */
export function downsampleReadings(items = [], minStep = 2, maxPoints = 15) {
	if (!Array.isArray(items) || items.length === 0) return [];
	if (items.length <= 4) return items;

	const step = Math.max(minStep, Math.ceil(items.length / maxPoints));
	const startIdx = (items.length - 1) % step;
	const sampled = [];
	for (let i = startIdx; i < items.length; i += step) {
		sampled.push(items[i]);
	}
	return sampled;
}

export function prefersReducedMotion() {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function getChartBaseOptions(isDark = false) {
	const reduced = prefersReducedMotion();
	return {
		chart: {
			fontFamily: 'Plus Jakarta Sans, Inter, system-ui, sans-serif',
			foreColor: isDark ? '#A3B5AB' : '#526058',
			toolbar: {
				show: true,
				tools: { download: true, selection: false, zoom: true, pan: false, reset: true }
			},
			animations: {
				enabled: !reduced,
				easing: 'easeinout',
				speed: 450
			}
		},
		grid: {
			borderColor: isDark ? '#2A3C32' : '#E4EAE3',
			strokeDashArray: 4,
			padding: { left: 8, right: 8 }
		},
		dataLabels: { enabled: false },
		markers: {
			size: 3,
			strokeWidth: 0,
			hover: { size: 5 }
		},
		stroke: { curve: 'smooth', width: 2.5 },
		legend: {
			position: 'top',
			horizontalAlign: 'left',
			fontSize: '12px',
			labels: { colors: isDark ? '#EEF3EF' : '#1F2924' }
		},
		tooltip: {
			theme: isDark ? 'dark' : 'light'
		}
	};
}
