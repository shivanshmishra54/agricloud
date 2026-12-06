<script>
	import EmptyState from '$lib/components/EmptyState.svelte';
</script>

<svelte:head>
	<title>Crop Comparison — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-bold text-[#1F2924]">Multi-Plot Comparison Unavailable</h1>
		<p class="text-sm text-[#526058] mt-1">
			Current working hardware uses a single soil moisture sensor (SOIL_01), so multi-plot side-by-side comparison is disabled.
		</p>
	</div>

	<EmptyState
		title="Single-Sensor Hardware Configuration Active"
		description="Return to the Overview Dashboard or Soil Monitoring to view real SOIL_01 and DHT22 measurements."
	>
		<a
			href="/"
			class="inline-flex items-center px-4 py-2 rounded-xl text-xs font-semibold bg-[#1B4332] text-white hover:bg-[#143628] transition-colors"
		>
			Return to Overview
		</a>
	</EmptyState>
</div>
