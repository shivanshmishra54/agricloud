<script>
	import { agriStore } from '$lib/stores/agricloud.js';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import { formatTimestamp } from '$lib/utils/formatters.js';

	$: latest = $agriStore.latestReading;
	$: rawPump = latest?.pump?.status ? String(latest.pump.status).toUpperCase() : 'UNKNOWN';
	$: pumpStatus = rawPump === 'ON' || rawPump === 'OFF' ? rawPump : 'UNKNOWN';
</script>

<svelte:head>
	<title>Relay Status — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-bold text-[#1F2924]">Relay Status Summary</h1>
		<p class="text-sm text-[#526058] mt-1">
			Water flow consumption charts and remote pump controls are hidden until hardware actuation and flow metering are confirmed integrated.
		</p>
	</div>

	<EmptyState
		title="Reported Relay State: {pumpStatus}"
		description={latest?.timestamp
			? `Last telemetry check: ${formatTimestamp(latest.timestamp)}. Remote actuation controls remain disabled.`
			: 'No relay state reported yet; state shows UNKNOWN until confirmed by ESP32 telemetry.'}
	>
		<a
			href="/"
			class="inline-flex items-center px-4 py-2 rounded-xl text-xs font-semibold bg-[#1B4332] text-white hover:bg-[#143628] transition-colors"
		>
			Return to Overview
		</a>
	</EmptyState>
</div>
