<script>
	import { Card, Badge, Button } from 'flowbite-svelte';
	import { agriStore } from '$lib/stores/agricloud.js';
	import { formatTimestamp, getSeverityBadgeClass } from '$lib/utils/formatters.js';

	let filterSeverity = 'ALL';
	let ackingId = '';

	$: state = $agriStore;
	$: alerts = state.alerts || [];
	$: filtered = filterSeverity === 'ALL' ? alerts : alerts.filter((a) => a.severity === filterSeverity);
	$: thresholds = state.settings?.thresholds || {};

	async function acknowledge(alertId) {
		ackingId = alertId;
		try {
			const res = await fetch('/api/alerts', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ alertId })
			});
			if (res.ok) {
				await agriStore.refresh(60, true);
			}
		} finally {
			ackingId = '';
		}
	}
</script>

<svelte:head>
	<title>Alerts & Notifications — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-[#1F2924]">Alerts & Notifications</h1>
			<p class="text-sm text-[#526058] mt-0.5">
				Monitoring low/excessive soil moisture, sensor/ESP32 disconnections, and relay pump changes.
			</p>
		</div>
		<div class="flex gap-1.5 flex-wrap">
			{#each ['ALL', 'CRITICAL', 'WARNING', 'INFO'] as sev}
				<Button
					size="xs"
					color={filterSeverity === sev ? 'green' : 'light'}
					on:click={() => (filterSeverity = sev)}
				>
					{sev}
				</Button>
			{/each}
		</div>
	</div>

	<!-- Active Threshold Rules Summary -->
	<Card class="min-w-full border border-slate-200 shadow-sm bg-white">
		<div class="flex items-center justify-between mb-2">
			<h2 class="text-sm font-bold text-slate-900">Configured Alert Thresholds</h2>
			<a href="/settings" class="text-xs font-semibold text-emerald-800 hover:underline">Edit Thresholds →</a>
		</div>
		<div class="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
			<div class="p-2.5 rounded bg-slate-50 border border-slate-200">
				<span class="text-slate-500 block">Low / High Moisture</span>
				<span class="font-bold text-slate-900">{thresholds.moistureLowPct ?? 35}% / {thresholds.moistureHighPct ?? 85}%</span>
			</div>
			<div class="p-2.5 rounded bg-slate-50 border border-slate-200">
				<span class="text-slate-500 block">Uncalibrated Raw Dry / Wet</span>
				<span class="font-bold text-slate-900">{thresholds.rawDryThreshold ?? 2600} / {thresholds.rawWetThreshold ?? 1200}</span>
			</div>
			<div class="p-2.5 rounded bg-slate-50 border border-slate-200">
				<span class="text-slate-500 block">ESP32 Offline Timeout</span>
				<span class="font-bold text-slate-900">{state.settings?.deviceOfflineTimeoutSec ?? 120} sec</span>
			</div>
		</div>
	</Card>

	<!-- Alerts List -->
	<Card class="min-w-full border border-slate-200 shadow-sm bg-white">
		{#if filtered.length === 0}
			<p class="text-sm text-slate-500 py-8 text-center">No alerts matching filter in {state.mode} mode.</p>
		{:else}
			<div class="space-y-2.5">
				{#each filtered as alert}
					<div class="p-3.5 rounded-lg border {alert.acknowledged ? 'border-slate-200 bg-slate-50 opacity-75' : 'border-slate-300 bg-white'} flex flex-col sm:flex-row sm:items-center justify-between gap-3">
						<div class="space-y-1">
							<div class="flex items-center gap-2 flex-wrap">
								<span class="px-2 py-0.5 rounded text-[11px] font-bold {getSeverityBadgeClass(alert.severity)}">
									{alert.severity}
								</span>
								<span class="text-xs font-bold text-slate-800">{alert.type}</span>
								<Badge color="dark">{alert.dataSource}</Badge>
								{#if alert.sensorId}
									<span class="text-xs font-mono text-slate-500">{alert.sensorId}</span>
								{/if}
							</div>
							<p class="text-sm text-slate-800">{alert.message}</p>
							<p class="text-[11px] text-slate-500">{formatTimestamp(alert.createdAt)}</p>
						</div>

						<div>
							{#if alert.acknowledged}
								<Badge color="green">Acknowledged</Badge>
							{:else}
								<Button
									size="xs"
									color="light"
									on:click={() => acknowledge(alert.alertId)}
									disabled={ackingId === alert.alertId}
								>
									{ackingId === alert.alertId ? 'Saving...' : 'Acknowledge'}
								</Button>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</Card>
</div>
