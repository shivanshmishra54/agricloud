import { writable } from 'svelte/store';

function createAgriCloudStore() {
	const { subscribe, update, set } = writable({
		loading: true,
		refreshing: false,
		error: '',
		mode: 'MOCK',
		modeSwitchAllowed: true,
		storage: null,
		settings: null,
		growthStages: [],
		agronomyCatalog: null,
		recommendedThresholds: null,
		plantingTimeline: null,
		pumpRuntime: null,
		weatherForecast: null,
		devices: [],
		plots: [],
		sensors: [],
		latestReading: null,
		readings: [],
		irrigationEvents: [],
		alerts: [],
		ruleAdvisory: null,
		mlAdvisory: null,
		lastFetchedAt: null
	});

	let inflight = false;

	async function refresh(limit = 60, silent = false) {
		if (inflight) return;
		inflight = true;
		update((s) => ({
			...s,
			loading: !s.lastFetchedAt && !silent,
			refreshing: silent
		}));
		try {
			const res = await fetch(`/api/dashboard?limit=${limit}`, { cache: 'no-store' });
			if (!res.ok) throw new Error(`Server returned HTTP ${res.status}`);
			const data = await res.json();
			if (!data.ok) throw new Error(data.error || 'Failed to load AgriCloud data');

			set({
				loading: false,
				refreshing: false,
				error: '',
				mode: data.mode,
				modeSwitchAllowed: data.modeSwitchAllowed,
				storage: data.storage,
				settings: data.settings,
				growthStages: data.growthStages || [],
				agronomyCatalog: data.agronomyCatalog || null,
				recommendedThresholds: data.recommendedThresholds || null,
				plantingTimeline: data.plantingTimeline || null,
				pumpRuntime: data.pumpRuntime || null,
				weatherForecast: data.weatherForecast || null,
				devices: data.devices || [],
				plots: data.plots || [],
				sensors: data.sensors || [],
				latestReading: data.latestReading || null,
				readings: data.readings || [],
				irrigationEvents: data.irrigationEvents || [],
				alerts: data.alerts || [],
				ruleAdvisory: data.ruleAdvisory || null,
				mlAdvisory: data.mlAdvisory || null,
				lastFetchedAt: new Date().toISOString()
			});
		} catch (err) {
			update((s) => ({
				...s,
				loading: false,
				refreshing: false,
				error: err.message || 'Network error'
			}));
		} finally {
			inflight = false;
		}
	}

	async function switchMode(targetMode) {
		const res = await fetch('/api/mode', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ mode: targetMode })
		});
		const data = await res.json();
		if (!res.ok || !data.ok) {
			throw new Error(data.error || 'Failed to switch mode');
		}
		await refresh(60, false);
	}

	async function sendMockTick(pumpStatus = null) {
		const res = await fetch('/api/telemetry/mock', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(pumpStatus ? { pumpStatus } : {})
		});
		const data = await res.json();
		if (!res.ok || !data.ok) {
			throw new Error(data.error || 'Failed to generate mock reading');
		}
		await refresh(60, true);
	}

	return {
		subscribe,
		refresh,
		switchMode,
		sendMockTick
	};
}

export const agriStore = createAgriCloudStore();
