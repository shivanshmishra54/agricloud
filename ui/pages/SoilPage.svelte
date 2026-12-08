<script>
	import { Chart, Spinner } from 'flowbite-svelte';
	import { agriStore } from '$ui/stores/agricloud.js';
	import { t, theme } from '$ui/stores/preferences.js';
	import AnimatedNumber from '$ui/components/AnimatedNumber.svelte';
	import EmptyState from '$ui/components/EmptyState.svelte';
	import {
		formatTimestamp,
		formatShortTime,
		formatNum,
		getActiveSoilConfigs,
		getActiveSoilReadings,
		downsampleReadings,
		getChartBaseOptions
	} from '$ui/utils/formatters.js';

	let chartMode = 'auto'; // 'auto' | 'raw'

	$: state = $agriStore;
	$: soilConfigs = getActiveSoilConfigs(state.sensors || []);
	$: latest = state.latestReading;
	$: readingsDesc = state.readings || [];
	$: readingsAsc = [...readingsDesc].reverse();

	function getSensorLatest(sensorId) {
		return getActiveSoilReadings(latest).find((s) => s.sensorId === sensorId) || null;
	}

	$: anyCalibrated = readingsAsc.some((r) =>
		getActiveSoilReadings(r).some(
			(s) => s.moisturePercentage !== null && s.moisturePercentage !== undefined
		)
	);
	$: showCalibrated = chartMode === 'auto' && anyCalibrated;
	$: chartReadings = downsampleReadings(readingsAsc, 2, 15);
	$: isDark = $theme === 'dark';
	$: axisColor = isDark ? '#A3B5AB' : '#526058';

	$: moistureChartOptions = {
		...getChartBaseOptions(isDark),
		chart: { ...getChartBaseOptions(isDark).chart, type: 'line', height: 320 },
		xaxis: {
			categories: chartReadings.map((r) => formatShortTime(r.timestamp)),
			tickAmount: 6,
			labels: { rotate: 0, hideOverlappingLabels: true, style: { colors: axisColor, fontSize: '11px' } }
		},
		yaxis: {
			min: showCalibrated ? 0 : undefined,
			max: showCalibrated ? 100 : undefined,
			title: {
				text: showCalibrated ? 'Calibrated Moisture (%)' : 'Raw ADC (0–4095)',
				style: { fontSize: '12px', color: axisColor }
			}
		},
		colors: [isDark ? '#52B788' : '#1B4332', '#D99B52'],
		series: soilConfigs.map((cfg, idx) => ({
			name: `Sensor ${idx + 1} (${cfg.sensorId})`,
			data: chartReadings.map((r) => {
				const found = getActiveSoilReadings(r).find((s) => s.sensorId === cfg.sensorId);
				return showCalibrated ? (found?.moisturePercentage ?? null) : (found?.rawValue ?? null);
			})
		}))
	};
</script>

<svelte:head>
	<title>Soil Monitoring — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-[#1F2924]">{$t('soil.title')}</h1>
			<p class="text-sm text-[#526058] mt-1">
				{$t('soil.subtitle')}
			</p>
		</div>
		<a
			href="/settings"
			class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white border border-[#D8E2DC] text-[#1B4332] hover:bg-[#F3EFE6] transition-colors self-start sm:self-auto"
		>
			{$t('soil.calibrationBtn')} →
		</a>
	</div>

	{#if state.loading}
		<div class="cane-surface rounded-2xl p-12 text-center">
			<Spinner size="8" color="green" class="mx-auto mb-3" />
			<p class="text-sm text-[#526058]">Loading soil moisture telemetry...</p>
		</div>
	{:else}
		<!-- 2 Soil Moisture Sensor Cards -->
		<section class="grid grid-cols-1 md:grid-cols-2 gap-5">
			{#each soilConfigs as cfg, index}
				{@const r = getSensorLatest(cfg.sensorId)}
				{@const isDisconnected = !r || (r.rawValue === null && r.moisturePercentage === null)}

				<div
					style="--stagger: {index};"
					class="cane-surface cane-card-hover animate-card-enter rounded-2xl p-5 flex flex-col justify-between gap-4"
				>
					<div class="flex items-start justify-between gap-2 pb-3 border-b border-[#E4EAE3]">
						<div>
							<p class="text-[11px] font-bold uppercase tracking-wider text-[#2D6A4F]">
								{cfg.sensorId}
							</p>
							<h2 class="text-base font-bold text-[#1F2924] mt-0.5">
								{$t('soil.sensorLabel')} {index + 1}
							</h2>
						</div>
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

					{#if isDisconnected}
						<div class="rounded-xl bg-[#F3EFE6]/70 border border-dashed border-[#B7C9BF] p-5 text-center">
							<p class="text-xs font-semibold text-[#1F2924]">No reading available for {cfg.sensorId}</p>
							<p class="text-[11px] text-[#526058] mt-1">
								{state.mode === 'LIVE' ? 'Waiting for ESP32 sensor payload.' : 'Generate a mock reading to inspect telemetry.'}
							</p>
						</div>
					{:else}
						<div class="grid grid-cols-2 gap-3">
							<div class="rounded-xl bg-[#FAF8F3] border border-[#D8E2DC] p-3.5">
								<p class="text-[11px] font-semibold uppercase tracking-wide text-[#526058]">{$t('soil.rawAdc')}</p>
								<p class="text-xl font-bold font-mono text-[#1F2924] mt-1">
									<AnimatedNumber value={r.rawValue} decimals={0} />
								</p>
							</div>
							<div class="rounded-xl bg-[#F2F7F4] border border-[#C3DBC9] p-3.5">
								<p class="text-[11px] font-semibold uppercase tracking-wide text-[#2D6A4F]">{$t('soil.calibrated')}</p>
								<p class="text-xl font-bold text-[#1B4332] mt-1">
									{#if r.moisturePercentage !== null && r.moisturePercentage !== undefined}
										<AnimatedNumber value={r.moisturePercentage} decimals={1} suffix="%" />
									{:else}
										<span class="text-xs font-semibold text-[#526058]">{$t('common.notCalibrated')}</span>
									{/if}
								</p>
							</div>
						</div>
					{/if}

					<dl class="space-y-1.5 text-xs pt-2 border-t border-[#E4EAE3]">
						<div class="flex justify-between gap-2">
							<dt class="text-[#526058]">{$t('soil.endpoints')}</dt>
							<dd class="font-semibold text-[#1F2924]">
								{cfg.calibration?.isCalibrated
									? `Dry ${cfg.calibration.dryRaw} | Wet ${cfg.calibration.wetRaw}`
									: $t('soil.pendingSettings')}
							</dd>
						</div>
						<div class="flex justify-between gap-2">
							<dt class="text-[#526058]">{$t('soil.lastUpdated')}</dt>
							<dd class="text-[#526058]">{formatTimestamp(latest?.timestamp)}</dd>
						</div>
					</dl>
				</div>
			{/each}
		</section>

		<!-- Historical Soil Moisture Chart (2 sensors) -->
		<section class="cane-surface rounded-2xl p-5 sm:p-6">
			<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
				<div>
					<h2 class="text-base font-bold text-[#1F2924]">{$t('soil.chartTitle')}</h2>
					<p class="text-xs text-[#526058]">
						{showCalibrated
							? 'Calibrated soil moisture percentage for Sensor 1 (SOIL_01) and Sensor 2 (SOIL_02).'
							: 'Raw 12-bit ADC readings for Sensor 1 (SOIL_01) and Sensor 2 (SOIL_02).'}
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
							{$t('soil.btnCalibrated')}
						</button>
						<button
							type="button"
							on:click={() => (chartMode = 'raw')}
							class="px-3 py-1 rounded-lg text-xs font-semibold transition-colors {chartMode === 'raw'
								? 'bg-[#1B4332] text-white'
								: 'text-[#526058] hover:text-[#1F2924]'}"
						>
							{$t('soil.btnRaw')}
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

		<!-- Historical Readings Table (Both Sensors) -->
		<section class="cane-surface rounded-2xl p-5 sm:p-6">
			<div class="flex items-center justify-between mb-4">
				<div>
					<h2 class="text-base font-bold text-[#1F2924]">{$t('soil.tableTitle')}</h2>
					<p class="text-xs text-[#526058]">Latest {Math.min(25, readingsDesc.length)} recorded observations ({state.mode})</p>
				</div>
				<a
					href="/api/export/csv?dataSource={state.mode}&limit=1000"
					download
					class="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#D8E2DC] bg-[#FAF8F3] text-[#1B4332] hover:bg-[#F3EFE6] transition-colors"
				>
					{$t('common.exportCsv')}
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
								<th class="py-2.5 px-3">SOIL_01 Raw</th>
								<th class="py-2.5 px-3">SOIL_01 %</th>
								<th class="py-2.5 px-3">SOIL_02 Raw</th>
								<th class="py-2.5 px-3">SOIL_02 %</th>
								<th class="py-2.5 pl-3">Source</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-[#E4EAE3]">
							{#each readingsDesc.slice(0, 25) as row}
								{@const list = getActiveSoilReadings(row)}
								{@const s1 = list.find((item) => item.sensorId === 'SOIL_01')}
								{@const s2 = list.find((item) => item.sensorId === 'SOIL_02')}
								<tr class="hover:bg-[#FAF8F3]">
									<td class="py-2.5 pr-4 font-medium text-[#1F2924]">{formatTimestamp(row.timestamp)}</td>
									<td class="py-2.5 px-3 font-mono">{s1?.rawValue ?? '—'}</td>
									<td class="py-2.5 px-3 font-semibold text-[#1B4332]">
										{s1?.moisturePercentage !== null && s1?.moisturePercentage !== undefined
											? formatNum(s1.moisturePercentage, 1, '%')
											: '—'}
									</td>
									<td class="py-2.5 px-3 font-mono">{s2?.rawValue ?? '—'}</td>
									<td class="py-2.5 px-3 font-semibold text-[#1B4332]">
										{s2?.moisturePercentage !== null && s2?.moisturePercentage !== undefined
											? formatNum(s2.moisturePercentage, 1, '%')
											: '—'}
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
