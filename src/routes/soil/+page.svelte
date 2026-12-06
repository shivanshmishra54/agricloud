<script>
	import { Chart, Spinner } from 'flowbite-svelte';
	import { agriStore } from '$lib/stores/agricloud.js';
	import AnimatedNumber from '$lib/components/AnimatedNumber.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import {
		formatTimestamp,
		formatShortTime,
		formatNum,
		getActiveSoilConfigs,
		getActiveSoilReadings,
		getChartBaseOptions
	} from '$lib/utils/formatters.js';

	let chartMode = 'auto'; // 'auto' | 'raw'

	$: state = $agriStore;
	$: soilConfigs = getActiveSoilConfigs(state.sensors || []);
	$: cfg = soilConfigs[0] || { sensorId: 'SOIL_01', label: 'Soil Moisture Sensor 1', status: 'OFFLINE' };
	$: latest = state.latestReading;
	$: readingsDesc = state.readings || [];
	$: readingsAsc = [...readingsDesc].reverse();

	$: latestSensor = getActiveSoilReadings(latest)[0] || null;
	$: isDisconnected =
		!latestSensor ||
		(latestSensor.rawValue === null && latestSensor.moisturePercentage === null);

	$: anyCalibrated = readingsAsc.some((r) => {
		const s = getActiveSoilReadings(r)[0];
		return s?.moisturePercentage !== null && s?.moisturePercentage !== undefined;
	});
	$: showCalibrated = chartMode === 'auto' && anyCalibrated;

	$: moistureChartOptions = {
		...getChartBaseOptions(),
		chart: { ...getChartBaseOptions().chart, type: 'area', height: 320 },
		xaxis: {
			categories: readingsAsc.map((r) => formatShortTime(r.timestamp)),
			labels: { style: { colors: '#526058', fontSize: '11px' } }
		},
		yaxis: {
			min: showCalibrated ? 0 : undefined,
			max: showCalibrated ? 100 : undefined,
			title: {
				text: showCalibrated ? 'Calibrated Moisture (%)' : 'Raw ADC (0–4095)',
				style: { fontSize: '12px', color: '#526058' }
			}
		},
		colors: ['#1B4332'],
		fill: {
			type: 'gradient',
			gradient: { shadeIntensity: 1, opacityFrom: 0.22, opacityTo: 0.03, stops: [0, 95] }
		},
		series: [
			{
				name: `${cfg.sensorId} (${showCalibrated ? '%' : 'Raw ADC'})`,
				data: readingsAsc.map((r) => {
					const found = getActiveSoilReadings(r)[0];
					return showCalibrated ? (found?.moisturePercentage ?? null) : (found?.rawValue ?? null);
				})
			}
		]
	};
</script>

<svelte:head>
	<title>Soil Monitoring — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-[#1F2924]">Soil Moisture Monitoring</h1>
			<p class="text-sm text-[#526058] mt-1">
				Live and historical soil moisture readings from the active sugarcane root-zone probe ({cfg.sensorId}).
			</p>
		</div>
		<a
			href="/settings"
			class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-[#D8E2DC] text-[#1B4332] hover:bg-[#F3EFE6] transition-colors self-start sm:self-auto"
		>
			Sensor Calibration →
		</a>
	</div>

	{#if state.loading}
		<div class="cane-surface rounded-2xl p-12 text-center">
			<Spinner size="8" color="green" class="mx-auto mb-3" />
			<p class="text-sm text-[#526058]">Loading soil moisture telemetry...</p>
		</div>
	{:else}
		<!-- Single Soil Moisture Sensor Card -->
		<section
			style="--stagger: 0;"
			class="cane-surface animate-card-enter rounded-2xl p-5 sm:p-6 space-y-5"
		>
			<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#E4EAE3]">
				<div>
					<p class="text-[11px] font-bold uppercase tracking-wider text-[#2D6A4F]">
						{cfg.sensorId}
					</p>
					<h2 class="text-lg font-bold text-[#1F2924] mt-0.5">
						{cfg.label || 'Soil Moisture Sensor 1'}
					</h2>
				</div>
				<div class="flex items-center gap-2.5">
					<span class="text-xs text-[#526058]">
						Last updated: <span class="font-semibold text-[#1F2924]">{formatTimestamp(latest?.timestamp)}</span>
					</span>
					<span
						class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border {cfg.status === 'ONLINE' || cfg.status === 'MOCK_ACTIVE'
							? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
							: cfg.status === 'DISCONNECTED'
								? 'bg-red-50 text-red-800 border-red-200'
								: 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'}"
					>
						{cfg.status === 'MOCK_ACTIVE' ? 'SIMULATED' : cfg.status}
					</span>
				</div>
			</div>

			{#if isDisconnected}
				<div class="rounded-xl bg-[#F3EFE6]/70 border border-dashed border-[#B7C9BF] p-6 text-center">
					<p class="text-sm font-semibold text-[#1F2924]">No soil reading available</p>
					<p class="text-xs text-[#526058] mt-1">
						{state.mode === 'LIVE'
							? 'Sensor is offline or waiting for ESP32 POST /api/telemetry data.'
							: 'Generate a mock reading in the header to inspect sample telemetry.'}
					</p>
				</div>
			{:else}
				<div class="grid grid-cols-1 sm:grid-cols-3 gap-4">
					<div class="rounded-xl bg-[#FAF8F3] border border-[#D8E2DC] p-4">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-[#526058]">Raw ADC Value</p>
						<p class="text-2xl font-bold font-mono text-[#1F2924] mt-1.5">
							{#if latestSensor.rawValue !== null && latestSensor.rawValue !== undefined}
								<AnimatedNumber value={latestSensor.rawValue} decimals={0} />
							{:else}
								Unavailable
							{/if}
						</p>
						<p class="text-[11px] text-[#526058] mt-1">12-bit ESP32 ADC range (0–4095)</p>
					</div>

					<div class="rounded-xl bg-[#F2F7F4] border border-[#C3DBC9] p-4">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-[#2D6A4F]">
							Calibrated Moisture
						</p>
						<p class="text-2xl font-bold text-[#1B4332] mt-1.5">
							{#if latestSensor.moisturePercentage !== null && latestSensor.moisturePercentage !== undefined}
								<AnimatedNumber value={latestSensor.moisturePercentage} decimals={1} suffix="%" />
							{:else}
								<span class="text-sm font-semibold text-[#526058]">Pending Calibration</span>
							{/if}
						</p>
						<p class="text-[11px] text-[#526058] mt-1">
							{latestSensor.moisturePercentage !== null && latestSensor.moisturePercentage !== undefined
								? 'Computed from verified dry/wet endpoints'
								: 'Configure dry & wet ADC points in Settings'}
						</p>
					</div>

					<div class="rounded-xl bg-[#FAF8F3] border border-[#D8E2DC] p-4">
						<p class="text-[11px] font-semibold uppercase tracking-wide text-[#526058]">Calibration Status</p>
						<p class="text-lg font-bold text-[#1F2924] mt-1.5">
							{cfg.calibration?.isCalibrated ? 'Verified' : 'Uncalibrated'}
						</p>
						<p class="text-[11px] text-[#526058] mt-1">
							{cfg.calibration?.isCalibrated
								? `Dry ${cfg.calibration.dryRaw} • Wet ${cfg.calibration.wetRaw}`
								: 'Using raw ADC only until calibrated'}
						</p>
					</div>
				</div>
			{/if}
		</section>

		<!-- Historical Soil Moisture Trend Chart -->
		<section class="cane-surface rounded-2xl p-5 sm:p-6">
			<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
				<div>
					<h2 class="text-base font-bold text-[#1F2924]">Moisture Trend Chart</h2>
					<p class="text-xs text-[#526058]">
						{showCalibrated
							? `Calibrated moisture percentage over time (${cfg.sensorId}).`
							: `Raw 12-bit ADC readings over time (${cfg.sensorId}).`}
					</p>
				</div>

				{#if anyCalibrated}
					<div class="inline-flex rounded-xl bg-[#F3EFE6] p-1 border border-[#D8E2DC] self-start sm:self-auto">
						<button
							type="button"
							on:click={() => (chartMode = 'auto')}
							class="px-3 py-1 rounded-lg text-xs font-semibold transition-colors {chartMode === 'auto'
								? 'bg-[#1B4332] text-white'
								: 'text-[#526058] hover:text-[#1F2924]'}"
						>
							Calibrated (%)
						</button>
						<button
							type="button"
							on:click={() => (chartMode = 'raw')}
							class="px-3 py-1 rounded-lg text-xs font-semibold transition-colors {chartMode === 'raw'
								? 'bg-[#1B4332] text-white'
								: 'text-[#526058] hover:text-[#1F2924]'}"
						>
							Raw ADC
						</button>
					</div>
				{/if}
			</div>

			{#if readingsAsc.length === 0}
				<EmptyState
					title="No historical soil telemetry yet"
					description="Soil moisture curves will appear once readings arrive in the active operating mode."
				/>
			{:else}
				<Chart options={moistureChartOptions} />
			{/if}
		</section>

		<!-- Historical Readings Table -->
		<section class="cane-surface rounded-2xl p-5 sm:p-6">
			<div class="flex items-center justify-between mb-4">
				<div>
					<h2 class="text-base font-bold text-[#1F2924]">Historical Soil Readings</h2>
					<p class="text-xs text-[#526058]">Latest {Math.min(25, readingsDesc.length)} recorded observations ({state.mode})</p>
				</div>
				<a
					href="/api/export/csv?dataSource={state.mode}&limit=1000"
					download
					class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D8E2DC] bg-[#FAF8F3] text-[#1B4332] hover:bg-[#F3EFE6] transition-colors"
				>
					Export CSV
				</a>
			</div>

			{#if readingsDesc.length === 0}
				<p class="text-xs text-[#526058] py-6 text-center">No readings logged yet.</p>
			{:else}
				<div class="overflow-x-auto">
					<table class="w-full text-xs text-left">
						<thead class="text-[#526058] uppercase border-b border-[#D8E2DC]">
							<tr>
								<th class="py-2.5 pr-4">Timestamp</th>
								<th class="py-2.5 px-3">Sensor ID</th>
								<th class="py-2.5 px-3">Raw ADC</th>
								<th class="py-2.5 px-3">Calibrated %</th>
								<th class="py-2.5 pl-3">Data Source</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-[#E4EAE3]">
							{#each readingsDesc.slice(0, 25) as row}
								{@const s = getActiveSoilReadings(row)[0]}
								<tr class="hover:bg-[#FAF8F3]">
									<td class="py-2.5 pr-4 font-medium text-[#1F2924]">{formatTimestamp(row.timestamp)}</td>
									<td class="py-2.5 px-3 font-mono text-[#2D6A4F]">{s?.sensorId || cfg.sensorId}</td>
									<td class="py-2.5 px-3 font-mono">{s?.rawValue ?? '—'}</td>
									<td class="py-2.5 px-3 font-semibold text-[#1B4332]">
										{s?.moisturePercentage !== null && s?.moisturePercentage !== undefined
											? formatNum(s.moisturePercentage, 1, '%')
											: 'Uncalibrated'}
									</td>
									<td class="py-2.5 pl-3">
										<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold border {row.dataSource === 'LIVE'
											? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
											: 'bg-amber-50 text-amber-800 border-amber-200'}">
											{row.dataSource}
										</span>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		</section>
	{/if}
</div>
