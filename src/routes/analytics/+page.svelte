<script>
	import { Card, Button, Chart, Badge } from 'flowbite-svelte';
	import { agriStore } from '$lib/stores/agricloud.js';
	import {
		formatShortTime,
		formatNum,
		avgNumbers,
		minNumber,
		maxNumber,
		getActiveSoilConfigs,
		getActiveSoilReadings,
		getChartBaseOptions
	} from '$lib/utils/formatters.js';

	$: state = $agriStore;
	$: readingsAsc = [...(state.readings || [])].reverse();
	$: plots = state.plots || [];
	$: soilConfigs = getActiveSoilConfigs(state.sensors || []);

	$: temps = readingsAsc.map((r) => r.environment?.temperatureC).filter((v) => v !== null && v !== undefined);
	$: hums = readingsAsc.map((r) => r.environment?.humidityPercentage).filter((v) => v !== null && v !== undefined);
	$: hasHumiditySeries = hums.length > 0;
	$: allRaw = readingsAsc.flatMap((r) => getActiveSoilReadings(r).map((s) => s.rawValue)).filter((v) => v !== null && v !== undefined);
	$: allPct = readingsAsc.flatMap((r) => getActiveSoilReadings(r).map((s) => s.moisturePercentage)).filter((v) => v !== null && v !== undefined);
	$: hasCalibrated = allPct.length > 0;

	$: moistureHistoryOptions = {
		...getChartBaseOptions(),
		chart: { ...getChartBaseOptions().chart, type: 'line', height: 280 },
		xaxis: { categories: readingsAsc.map((r) => formatShortTime(r.timestamp)) },
		yaxis: {
			min: hasCalibrated ? 0 : undefined,
			max: hasCalibrated ? 100 : undefined,
			title: { text: hasCalibrated ? 'Moisture (%)' : 'Raw ADC' }
		},
		colors: ['#1B4332', '#B07D3C'],
		series: soilConfigs.map((cfg) => ({
			name: cfg.sensorId,
			data: readingsAsc.map((r) => {
				const found = getActiveSoilReadings(r).find((s) => s.sensorId === cfg.sensorId);
				return hasCalibrated ? (found?.moisturePercentage ?? null) : (found?.rawValue ?? null);
			})
		}))
	};

	$: climateHistoryOptions = {
		...getChartBaseOptions(),
		chart: { ...getChartBaseOptions().chart, type: 'line', height: 280 },
		xaxis: { categories: readingsAsc.map((r) => formatShortTime(r.timestamp)) },
		yaxis: hasHumiditySeries
			? [{ title: { text: 'Temp (°C)' } }, { opposite: true, min: 0, max: 100, title: { text: 'Humidity (%)' } }]
			: { title: { text: 'Temp (°C)' } },
		colors: hasHumiditySeries ? ['#C26D2D', '#2B6CB0'] : ['#C26D2D'],
		series: hasHumiditySeries
			? [
					{ name: 'Temperature (°C)', data: readingsAsc.map((r) => r.environment?.temperatureC ?? null) },
					{ name: 'Humidity (%)', data: readingsAsc.map((r) => r.environment?.humidityPercentage ?? null) }
				]
			: [{ name: 'Temperature (°C)', data: readingsAsc.map((r) => r.environment?.temperatureC ?? null) }]
	};

	function plotStats(plot) {
		const mappedSensorIds = new Set(soilConfigs.filter((s) => s.plotId === plot.plotId).map((s) => s.sensorId));
		const valsPct = readingsAsc
			.flatMap((r) => getActiveSoilReadings(r).filter((s) => mappedSensorIds.has(s.sensorId)))
			.map((s) => s.moisturePercentage)
			.filter((v) => typeof v === 'number');
		const valsRaw = readingsAsc
			.flatMap((r) => getActiveSoilReadings(r).filter((s) => mappedSensorIds.has(s.sensorId)))
			.map((s) => s.rawValue)
			.filter((v) => typeof v === 'number');
		return {
			avgPct: avgNumbers(valsPct),
			minPct: minNumber(valsPct),
			maxPct: maxNumber(valsPct),
			avgRaw: avgNumbers(valsRaw),
			count: valsRaw.length
		};
	}
</script>

<svelte:head>
	<title>Historical Analytics — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-[#1F2924]">Historical Analytics & Export</h1>
			<p class="text-sm text-[#526058] mt-0.5">
				Analyzing {readingsAsc.length} historical readings ({state.mode} data source).
			</p>
		</div>
		<div class="flex items-center gap-2">
			<Button size="sm" color="green" href="/api/export/csv?dataSource={state.mode}&limit=1000" download>
				Export CSV ({state.mode})
			</Button>
			<Button size="sm" color="light" on:click={() => agriStore.refresh(200, false)}>Load More (200)</Button>
		</div>
	</div>

	<div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
		<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white">
			<p class="text-xs text-[#526058]">Readings</p>
			<p class="text-xl font-bold text-[#1F2924] mt-1">{readingsAsc.length}</p>
		</Card>
		<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white">
			<p class="text-xs text-[#526058]">Avg Moisture (2 Sensors)</p>
			<p class="text-xl font-bold text-[#1B4332] mt-1">
				{allPct.length > 0 ? formatNum(avgNumbers(allPct), 1, '%') : `${Math.round(avgNumbers(allRaw) || 0)} ADC`}
			</p>
		</Card>
		<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white">
			<p class="text-xs text-[#526058]">Temp Range</p>
			<p class="text-xl font-bold text-[#1F2924] mt-1">
				{temps.length > 0 ? `${minNumber(temps)}–${maxNumber(temps)}°C` : '—'}
			</p>
		</Card>
		{#if hasHumiditySeries}
			<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white">
				<p class="text-xs text-[#526058]">Humidity Range</p>
				<p class="text-xl font-bold text-[#1F2924] mt-1">
					{`${minNumber(hums)}–${maxNumber(hums)}%`}
				</p>
			</Card>
		{/if}
	</div>

	{#if readingsAsc.length === 0}
		<Card class="min-w-full border border-[#D8E2DC] bg-white">
			<p class="text-sm text-[#526058] py-10 text-center">No historical telemetry available in {state.mode} mode.</p>
		</Card>
	{:else}
		<div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
			<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white">
				<h2 class="text-base font-bold text-[#1F2924] mb-2">Soil Moisture Trends (2 Sensors)</h2>
				<Chart options={moistureHistoryOptions} />
			</Card>
			<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white">
				<h2 class="text-base font-bold text-[#1F2924] mb-2">
					{hasHumiditySeries ? 'Temperature & Humidity Trends' : 'Temperature Trend'}
				</h2>
				<Chart options={climateHistoryOptions} />
			</Card>
		</div>
	{/if}

	<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white">
		<h2 class="text-base font-bold text-[#1F2924] mb-3">Configured Plot Summary</h2>
		<div class="overflow-x-auto">
			<table class="w-full text-xs text-left">
				<thead class="text-[#526058] uppercase border-b border-[#D8E2DC]">
					<tr>
						<th class="py-2 pr-3">Plot</th>
						<th class="py-2 pr-3">Mulching</th>
						<th class="py-2 pr-3">Stage</th>
						<th class="py-2 pr-3">Samples</th>
						<th class="py-2 pr-3">Avg Moisture</th>
						<th class="py-2">Min–Max (%)</th>
					</tr>
				</thead>
				<tbody class="divide-y divide-[#E4EAE3]">
					{#each plots.filter((p) => soilConfigs.some((s) => s.plotId === p.plotId)) as plot}
						{@const stats = plotStats(plot)}
						<tr>
							<td class="py-2.5 pr-3 font-semibold text-[#1F2924]">{plot.plotName}</td>
							<td class="py-2.5 pr-3">
								<Badge color={plot.mulchingStatus === 'MULCHED' ? 'green' : plot.mulchingStatus === 'NON_MULCHED' ? 'yellow' : 'dark'}>
									{plot.mulchingStatus}
								</Badge>
							</td>
							<td class="py-2.5 pr-3">{plot.cropGrowthStage}</td>
							<td class="py-2.5 pr-3">{stats.count}</td>
							<td class="py-2.5 pr-3 font-semibold">
								{stats.avgPct !== null ? `${stats.avgPct.toFixed(1)}%` : stats.avgRaw !== null ? `${Math.round(stats.avgRaw)} ADC` : '—'}
							</td>
							<td class="py-2.5">
								{stats.minPct !== null && stats.maxPct !== null ? `${stats.minPct}% – ${stats.maxPct}%` : '—'}
							</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</Card>
</div>
