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
	const soil = (sensors || []).filter((s) => s.sensorType === 'SOIL_MOISTURE');
	const primary = soil.find((s) => s.sensorId === 'SOIL_01');
	if (primary) return [primary];
	return soil.filter((s) => s.sensorId !== 'SOIL_02' && s.sensorId !== 'SOIL_03').slice(0, 1);
}

export function getActiveSoilReadings(reading) {
	const list = reading?.soilSensors || [];
	const primary = list.find((s) => s.sensorId === 'SOIL_01');
	if (primary) return [primary];
	return list.filter((s) => s.sensorId !== 'SOIL_02' && s.sensorId !== 'SOIL_03').slice(0, 1);
}

export function prefersReducedMotion() {
	if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
	return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function getChartBaseOptions() {
	const reduced = prefersReducedMotion();
	return {
		chart: {
			fontFamily: 'Plus Jakarta Sans, Inter, system-ui, sans-serif',
			foreColor: '#526058',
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
			borderColor: '#E4EAE3',
			strokeDashArray: 4,
			padding: { left: 8, right: 8 }
		},
		dataLabels: { enabled: false },
		stroke: { curve: 'smooth', width: 2.5 },
		legend: {
			position: 'top',
			horizontalAlign: 'left',
			fontSize: '12px',
			labels: { colors: '#1F2924' }
		},
		tooltip: {
			theme: 'light'
		}
	};
}
