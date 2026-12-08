<script>
	import { Chart, Spinner } from 'flowbite-svelte';
	import { agriStore } from '$ui/stores/agricloud.js';
	import { t, theme } from '$ui/stores/preferences.js';
	import KpiCard from '$ui/components/KpiCard.svelte';
	import AnimatedNumber from '$ui/components/AnimatedNumber.svelte';
	import EmptyState from '$ui/components/EmptyState.svelte';
	import {
		formatTimestamp,
		formatShortTime,
		downsampleReadings,
		getChartBaseOptions
	} from '$ui/utils/formatters.js';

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

	$: chartReadings = downsampleReadings(readingsAsc, 2, 15);
	$: timeLabels = chartReadings.map((r) => formatShortTime(r.timestamp));
	$: isDark = $theme === 'dark';
	$: axisColor = isDark ? '#A3B5AB' : '#526058';

	$: tempChartOptions = {
		...getChartBaseOptions(isDark),
		chart: { ...getChartBaseOptions(isDark).chart, type: 'area', height: 280 },
		xaxis: {
			categories: timeLabels,
			tickAmount: 6,
			labels: { rotate: 0, hideOverlappingLabels: true, style: { colors: axisColor, fontSize: '11px' } }
		},
		yaxis: { title: { text: 'Air Temperature (°C)', style: { fontSize: '12px', color: axisColor } } },
		colors: ['#C26D2D'],
		fill: {
			type: 'gradient',
			gradient: { shadeIntensity: 1, opacityFrom: 0.24, opacityTo: 0.03, stops: [0, 95] }
		},
		series: [
			{
				name: 'Temperature (°C)',
				data: chartReadings.map((r) => r.environment?.temperatureC ?? null)
			}
		]
	};

	$: humidityChartOptions = {
		...getChartBaseOptions(isDark),
		chart: { ...getChartBaseOptions(isDark).chart, type: 'area', height: 280 },
		xaxis: {
			categories: timeLabels,
			tickAmount: 6,
			labels: { rotate: 0, hideOverlappingLabels: true, style: { colors: axisColor, fontSize: '11px' } }
		},
		yaxis: {
			min: 0,
			max: 100,
			title: { text: 'Relative Humidity (%)', style: { fontSize: '12px', color: axisColor } }
		},
		colors: ['#3B82F6'],
		fill: {
			type: 'gradient',
			gradient: { shadeIntensity: 1, opacityFrom: 0.22, opacityTo: 0.03, stops: [0, 95] }
		},
		series: [
			{
				name: 'Relative Humidity (%)',
				data: chartReadings.map((r) => r.environment?.humidityPercentage ?? null)
			}
		]
	};
</script>

<svelte:head>
	<title>Environmental Monitoring — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-2xl font-bold text-[#1F2924]">{$t('env.title')}</h1>
		<p class="text-sm text-[#526058] mt-1">
			{$t('env.subtitle')}
		</p>
	</div>

	{#if state.loading}
		<div class="cane-surface rounded-2xl p-12 text-center">
			<Spinner size="8" color="green" class="mx-auto mb-3" />
			<p class="text-sm text-[#526058]">Loading field weather telemetry...</p>
		</div>
	{:else}
		<!-- Air Temperature, Relative Humidity, DHT22 Status -->
		<section class="grid grid-cols-1 md:grid-cols-3 gap-4">
			<KpiCard
				stagger={0}
				accent="warm"
				label={$t('overview.temp')}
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
				label={$t('overview.humidity')}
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
				label={$t('env.dhtStatus')}
				subtext="{state.mode} mode"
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
					<h2 class="text-base font-bold text-[#1F2924]">{$t('env.tempChart')}</h2>
					<p class="text-xs text-[#526058]">Ambient field air temperature (°C)</p>
				</div>
				{#if !hasTempSeries}
					<EmptyState
						title="No historical temperature readings"
						description="Temperature readings will plot here once field telemetry is received."
					/>
				{:else}
					<Chart options={tempChartOptions} />
				{/if}
			</div>

			<div style="--stagger: 2;" class="cane-surface animate-card-enter rounded-2xl p-5 sm:p-6">
				<div class="mb-3">
					<h2 class="text-base font-bold text-[#1F2924]">{$t('env.humChart')}</h2>
					<p class="text-xs text-[#526058]">Ambient field humidity (%)</p>
				</div>
				{#if !hasHumiditySeries}
					<EmptyState
						title="No historical humidity readings"
						description="Relative humidity readings will plot here once field telemetry is received."
					/>
				{:else}
					<Chart options={humidityChartOptions} />
				{/if}
			</div>
		</section>

		{#if state.weatherForecast?.available && state.weatherForecast?.dailyOutlook?.length > 0}
			{@const wf = state.weatherForecast}
			<section class="cane-surface rounded-2xl p-5 sm:p-6 space-y-4">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div>
						<h2 class="text-base font-bold text-[#1F2924]">{$t('reg.fiveDayTitle')}</h2>
						<p class="text-xs text-[#526058] mt-0.5">{wf.locationLabel} — {wf.provider}</p>
					</div>
					<a href="/region" class="text-xs font-semibold text-[#2D6A4F] hover:text-[#1B4332]">
						{$t('nav.region')} →
					</a>
				</div>

				<div class="grid grid-cols-2 sm:grid-cols-5 gap-3">
					{#each wf.dailyOutlook as day}
						<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC] space-y-1">
							<p class="text-xs font-bold text-[#1B4332]">{day.date}</p>
							<p class="text-sm font-bold text-[#1F2924]">
								{day.tempMinC !== null ? `${day.tempMinC}°` : '—'} – {day.tempMaxC !== null ? `${day.tempMaxC}°C` : '—'}
							</p>
							<p class="text-xs {day.rainProbPct >= 50 ? 'font-semibold text-amber-700' : 'text-[#526058]'}">
								{day.rainProbPct}% ({day.rainMm} mm)
							</p>
						</div>
					{/each}
				</div>

				{#if wf.weatherGuidance}
					<div class="space-y-1.5 pt-1">
						<p class="text-xs font-semibold text-[#1F2924]">{wf.weatherGuidance.todayPoint}</p>
						{#each wf.weatherGuidance.cropProtectionTips || [] as tip}
							<p class="text-xs text-[#526058] border-l-2 border-[#2D6A4F] pl-2.5 leading-relaxed">{tip}</p>
						{/each}
					</div>
				{/if}
			</section>
		{/if}
	{/if}
</div>
