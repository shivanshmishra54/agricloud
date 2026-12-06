<script>
	import { Chart, Spinner } from 'flowbite-svelte';
	import { agriStore } from '$lib/stores/agricloud.js';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import AnimatedNumber from '$lib/components/AnimatedNumber.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import {
		formatTimestamp,
		formatShortTime,
		getChartBaseOptions
	} from '$lib/utils/formatters.js';

	$: state = $agriStore;
	$: latest = state.latestReading;
	$: readingsAsc = [...(state.readings || [])].reverse();

	$: tempC = latest?.environment?.temperatureC ?? null;
	$: humidityPct = latest?.environment?.humidityPercentage ?? null;
	$: hasHumidityCurrent = humidityPct !== null && humidityPct !== undefined;
	$: hasHumiditySeries = readingsAsc.some(
		(r) =>
			r.environment?.humidityPercentage !== null &&
			r.environment?.humidityPercentage !== undefined
	);
	$: hasTempSeries = readingsAsc.some(
		(r) => r.environment?.temperatureC !== null && r.environment?.temperatureC !== undefined
	);

	$: dhtConfig = (state.sensors || []).find((s) => s.sensorType === 'DHT22') || {
		sensorId: 'DHT22_01',
		status: 'OFFLINE'
	};

	$: timeLabels = readingsAsc.map((r) => formatShortTime(r.timestamp));

	$: tempChartOptions = {
		...getChartBaseOptions(),
		chart: { ...getChartBaseOptions().chart, type: 'area', height: 280 },
		xaxis: {
			categories: timeLabels,
			labels: { style: { colors: '#526058', fontSize: '11px' } }
		},
		yaxis: { title: { text: 'Air Temperature (°C)', style: { fontSize: '12px', color: '#526058' } } },
		colors: ['#C26D2D'],
		fill: {
			type: 'gradient',
			gradient: { shadeIntensity: 1, opacityFrom: 0.24, opacityTo: 0.03, stops: [0, 95] }
		},
		series: [
			{
				name: 'Temperature (°C)',
				data: readingsAsc.map((r) => r.environment?.temperatureC ?? null)
			}
		]
	};

	$: humidityChartOptions = {
		...getChartBaseOptions(),
		chart: { ...getChartBaseOptions().chart, type: 'area', height: 280 },
		xaxis: {
			categories: timeLabels,
			labels: { style: { colors: '#526058', fontSize: '11px' } }
		},
		yaxis: {
			min: 0,
			max: 100,
			title: { text: 'Relative Humidity (%)', style: { fontSize: '12px', color: '#526058' } }
		},
		colors: ['#2B6CB0'],
		fill: {
			type: 'gradient',
			gradient: { shadeIntensity: 1, opacityFrom: 0.22, opacityTo: 0.03, stops: [0, 95] }
		},
		series: [
			{
				name: 'Relative Humidity (%)',
				data: readingsAsc.map((r) => r.environment?.humidityPercentage ?? null)
			}
		]
	};
</script>

<svelte:head>
	<title>Environmental Monitoring — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-bold text-[#1F2924]">Environmental Monitoring</h1>
		<p class="text-sm text-[#526058] mt-1">
			Ambient air temperature and relative humidity measured by the DHT22 sensor.
		</p>
	</div>

	{#if state.loading}
		<div class="cane-surface rounded-2xl p-12 text-center">
			<Spinner size="8" color="green" class="mx-auto mb-3" />
			<p class="text-sm text-[#526058]">Loading DHT22 telemetry...</p>
		</div>
	{:else}
		<!-- Air Temperature, Relative Humidity, DHT22 Status -->
		<section class="grid grid-cols-1 md:grid-cols-3 gap-4">
			<KpiCard
				stagger={0}
				accent="warm"
				label="Air Temperature"
				subtext="Last updated: {formatTimestamp(latest?.timestamp)}"
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M14 14.76V5a2 2 0 10-4 0v9.76a4 4 0 104 0z" />
				</svg>
				<span
					slot="badge"
					class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {tempC === null
						? 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'
						: tempC > 38
							? 'bg-red-50 text-red-800 border-red-200'
							: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'}"
				>
					{tempC === null ? 'No Data' : tempC > 38 ? 'High Heat' : tempC < 12 ? 'Cool' : 'Normal'}
				</span>
				<div slot="value">
					{#if tempC !== null && tempC !== undefined}
						<AnimatedNumber value={tempC} decimals={1} suffix=" °C" />
					{:else}
						<span class="text-lg text-[#526058]">Unavailable</span>
					{/if}
				</div>
			</KpiCard>

			<KpiCard
				stagger={1}
				accent="sky"
				label="Relative Humidity"
				subtext="Last updated: {formatTimestamp(latest?.timestamp)}"
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 4c-3.3 4-5.5 7-5.5 9.8a5.5 5.5 0 1011 0C17.5 11 15.3 8 12 4z" />
				</svg>
				<span
					slot="badge"
					class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {!hasHumidityCurrent
						? 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'
						: humidityPct < 30
							? 'bg-amber-50 text-amber-800 border-amber-200'
							: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'}"
				>
					{!hasHumidityCurrent ? 'No Data' : humidityPct < 30 ? 'Dry Air' : humidityPct > 90 ? 'Very Humid' : 'Normal'}
				</span>
				<div slot="value">
					{#if hasHumidityCurrent}
						<AnimatedNumber value={humidityPct} decimals={1} suffix="%" />
					{:else}
						<span class="text-lg text-[#526058]">Unavailable</span>
					{/if}
				</div>
			</KpiCard>

			<KpiCard
				stagger={2}
				accent="forest"
				label="DHT22 Sensor Status"
				subtext="{dhtConfig.sensorId} • {state.mode} mode"
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
				</svg>
				<span
					slot="badge"
					class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border {dhtConfig.status === 'ONLINE' || dhtConfig.status === 'MOCK_ACTIVE'
						? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
						: 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'}"
				>
					{dhtConfig.status === 'MOCK_ACTIVE' ? 'SIMULATED' : dhtConfig.status}
				</span>
				<div slot="value">
					<span class="text-xl">{dhtConfig.status === 'MOCK_ACTIVE' ? 'SIMULATED' : dhtConfig.status}</span>
				</div>
			</KpiCard>
		</section>

		<!-- Historical Temperature & Humidity Charts (Separate Dedicated Charts) -->
		<section class="grid grid-cols-1 lg:grid-cols-2 gap-5">
			<div style="--stagger: 1;" class="cane-surface animate-card-enter rounded-2xl p-5 sm:p-6">
				<div class="mb-3">
					<h2 class="text-base font-bold text-[#1F2924]">Historical Temperature Chart</h2>
					<p class="text-xs text-[#526058]">DHT22 ambient air temperature (°C)</p>
				</div>
				{#if !hasTempSeries}
					<EmptyState
						title="No historical temperature readings"
						description="Temperature readings will plot here once DHT22 telemetry is received."
					/>
				{:else}
					<Chart options={tempChartOptions} />
				{/if}
			</div>

			<div style="--stagger: 2;" class="cane-surface animate-card-enter rounded-2xl p-5 sm:p-6">
				<div class="mb-3">
					<h2 class="text-base font-bold text-[#1F2924]">Historical Humidity Chart</h2>
					<p class="text-xs text-[#526058]">DHT22 relative humidity (%)</p>
				</div>
				{#if !hasHumiditySeries}
					<EmptyState
						title="No historical humidity readings"
						description="Relative humidity readings will plot here once DHT22 telemetry is received."
					/>
				{:else}
					<Chart options={humidityChartOptions} />
				{/if}
			</div>
		</section>
	{/if}
</div>
