<script>
	import { Chart, Spinner } from 'flowbite-svelte';
	import { agriStore } from '$ui/stores/agricloud.js';
	import { t, theme } from '$ui/stores/preferences.js';
	import KpiCard from '$ui/components/KpiCard.svelte';
	import AnimatedNumber from '$ui/components/AnimatedNumber.svelte';
	import BotanicalAccent from '$ui/components/BotanicalAccent.svelte';
	import EmptyState from '$ui/components/EmptyState.svelte';
	import {
		formatTimestamp,
		formatShortTime,
		getActiveSoilConfigs,
		getActiveSoilReadings,
		downsampleReadings,
		getChartBaseOptions
	} from '$ui/utils/formatters.js';

	$: state = $agriStore;
	$: latest = state.latestReading;
	$: devices = state.devices || [];
	$: readingsAsc = [...(state.readings || [])].reverse();

	$: primaryDevice = devices[0] || null;
	$: espStatus = primaryDevice?.connectivity?.status || 'OFFLINE';

	// Working hardware scope: 2 soil moisture sensors (SOIL_01, SOIL_02), 1 DHT22, optional relay status
	$: soilConfigs = getActiveSoilConfigs(state.sensors || []);
	$: activeSoilReadings = getActiveSoilReadings(latest);
	$: sensor1Cfg = soilConfigs[0] || { sensorId: 'SOIL_01', label: 'Soil Moisture Sensor 1', status: 'OFFLINE' };
	$: sensor2Cfg = soilConfigs[1] || { sensorId: 'SOIL_02', label: 'Soil Moisture Sensor 2', status: 'OFFLINE' };
	$: sensor1Reading = activeSoilReadings.find((s) => s.sensorId === sensor1Cfg.sensorId) || null;
	$: sensor2Reading = activeSoilReadings.find((s) => s.sensorId === sensor2Cfg.sensorId) || null;

	// DHT22 temperature + relative humidity
	$: tempC = latest?.environment?.temperatureC ?? null;
	$: humidityPct = latest?.environment?.humidityPercentage ?? null;
	$: hasHumidityCurrent = humidityPct !== null && humidityPct !== undefined;
	$: hasHumiditySeries = readingsAsc.some(
		(r) =>
			r.environment?.humidityPercentage !== null &&
			r.environment?.humidityPercentage !== undefined
	);

	// Relay / pump status: never assume state; show UNKNOWN when unavailable
	$: rawPump = latest?.pump?.status ? String(latest.pump.status).toUpperCase() : 'UNKNOWN';
	$: pumpStatus = rawPump === 'ON' || rawPump === 'OFF' ? rawPump : 'UNKNOWN';
	$: pumpAutomationUnlocked = Boolean(
		state.settings?.pumpAutomationEnabled &&
			state.settings?.hardwareConfirmed &&
			state.settings?.powerSupplyVerified
	);
	$: pumpControlMode = state.settings?.pumpControlMode || 'AUTO';
	$: optimalMinPct = state.settings?.thresholds?.moistureOptimalMinPct ?? 45;
	$: optimalMaxPct = state.settings?.thresholds?.moistureOptimalMaxPct ?? 75;

	function getSoilBadge(reading) {
		if (!reading) return { key: 'badge.waiting', cls: 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]' };
		const pct = reading.moisturePercentage;
		if (pct === null || pct === undefined) {
			return reading.rawValue !== null && reading.rawValue !== undefined
				? { key: 'badge.live', cls: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]' }
				: { key: 'badge.waiting', cls: 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]' };
		}
		if (pct < optimalMinPct) return { key: 'badge.dry', cls: 'bg-amber-50 text-amber-800 border-amber-200' };
		if (pct > optimalMaxPct) return { key: 'badge.wet', cls: 'bg-[#EAF3F8] text-[#1D5B79] border-[#C6DFEC]' };
		return { key: 'badge.optimal', cls: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]' };
	}

	$: soil1Badge = getSoilBadge(sensor1Reading);
	$: soil2Badge = getSoilBadge(sensor2Reading);
	let pumpSaving = false;
	let pumpControlError = '';
	let pumpControlFeedback = '';

	async function setPumpControlMode(nextMode) {
		pumpSaving = true;
		pumpControlError = '';
		pumpControlFeedback = '';
		try {
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ pumpControlMode: nextMode })
			});
			const data = await res.json();
			if (!res.ok || !data.ok) {
				throw new Error(data.error || 'Failed to update pump mode');
			}
			pumpControlFeedback =
				nextMode === 'MANUAL_ON'
					? $t('overview.feedbackOn')
					: nextMode === 'MANUAL_OFF'
						? $t('overview.feedbackOff')
						: $t('overview.feedbackAuto');
			await agriStore.refresh(60, false);
		} catch (err) {
			pumpControlError = err.message;
		} finally {
			pumpSaving = false;
		}
	}

	$: chartReadings = downsampleReadings(readingsAsc, 2, 15);
	$: timeLabels = chartReadings.map((r) => formatShortTime(r.timestamp));

	// 1. Soil Moisture Trends Chart (2 sensors: SOIL_01 & SOIL_02)
	$: hasCalibratedSeries = readingsAsc.some((r) =>
		getActiveSoilReadings(r).some(
			(s) => s.moisturePercentage !== null && s.moisturePercentage !== undefined
		)
	);
	$: isDark = $theme === 'dark';
	$: axisColor = isDark ? '#A3B5AB' : '#526058';
	$: soilChartOptions = {
		...getChartBaseOptions(isDark),
		chart: { ...getChartBaseOptions(isDark).chart, type: 'line', height: 270 },
		xaxis: {
			categories: timeLabels,
			tickAmount: 6,
			labels: { rotate: 0, hideOverlappingLabels: true, style: { colors: axisColor, fontSize: '11px' } }
		},
		yaxis: {
			min: hasCalibratedSeries ? 0 : undefined,
			max: hasCalibratedSeries ? 100 : undefined,
			title: {
				text: hasCalibratedSeries ? 'Calibrated Moisture (%)' : 'Raw ADC (0–4095)',
				style: { fontSize: '12px', color: axisColor }
			}
		},
		colors: [isDark ? '#52B788' : '#1B4332', '#D99B52'],
		series: [sensor1Cfg, sensor2Cfg].map((cfg, idx) => ({
			name: `${$t('kpi.soilZone')} ${idx + 1}`,
			data: chartReadings.map((r) => {
				const s = getActiveSoilReadings(r).find((item) => item.sensorId === cfg.sensorId);
				return hasCalibratedSeries ? (s?.moisturePercentage ?? null) : (s?.rawValue ?? null);
			})
		}))
	};

	// 2. Temperature Trends Chart
	$: tempChartOptions = {
		...getChartBaseOptions(isDark),
		chart: { ...getChartBaseOptions(isDark).chart, type: 'area', height: 270 },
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

	// 3. Relative Humidity Trends Chart
	$: humidityChartOptions = {
		...getChartBaseOptions(isDark),
		chart: { ...getChartBaseOptions(isDark).chart, type: 'area', height: 270 },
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
	<title>Overview — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<!-- Sugarcane Field Overview Banner -->
	<section class="relative overflow-hidden rounded-2xl bg-[#1B4332] text-[#FAF8F3] p-6 sm:p-7 border border-[#143628]">
		<BotanicalAccent
			variant="stalks"
			className="absolute -bottom-3 right-2 w-52 h-44 text-white opacity-[0.12]"
		/>
		<BotanicalAccent
			variant="contours"
			className="absolute bottom-0 left-0 w-full h-24 text-[#74C69D] opacity-15"
		/>

		<div class="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
			<div>
				<div class="flex flex-wrap items-center gap-2 mb-2.5">
					<div class="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold tracking-wide uppercase text-[#B7E4C7]">
						{$t('overview.monitor')} | {state.settings?.cropGrowthStage || 'TILLERING'}{#if state.plantingTimeline} | {$t('reg.cropDay')} {state.plantingTimeline.cropAgeDays}{/if}
					</div>
					{#if state.weatherForecast?.available}
						<div class="inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border {state.weatherForecast.rainExpectedSoon ? 'bg-amber-400/20 border-amber-300/40 text-amber-100' : 'bg-white/10 border-white/15 text-[#D8E2DC]'}">
							{$t('adv.rainChance')}: {state.weatherForecast.next6hRainProbPct}%
						</div>
					{/if}
				</div>
				<h1 class="text-2xl sm:text-3xl font-bold tracking-tight text-white">
					{$t('overview.title')}
				</h1>
				<p class="text-xs sm:text-sm text-[#D8E2DC] mt-1.5">
					{$t('overview.lastTelemetry')} <span class="font-semibold text-white">{formatTimestamp(latest?.timestamp)}</span>
				</p>
			</div>

			<div class="flex items-center gap-2.5 shrink-0">
				<button
					type="button"
					on:click={() => agriStore.refresh(60, false)}
					disabled={state.loading || state.refreshing}
					class="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-white text-[#1B4332] hover:bg-[#F3EFE6] disabled:opacity-60 transition-all duration-200 active:scale-[0.98]"
				>
					{#if state.loading || state.refreshing}
						<Spinner size="4" color="green" />
						{$t('common.refreshing')}
					{:else}
						<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
						</svg>
						{$t('common.refreshData')}
					{/if}
				</button>
				<a
					href="/advisory"
					class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#2D6A4F] text-white border border-white/20 hover:bg-[#23533D] transition-colors"
				>
					{$t('nav.advisory')}
				</a>
			</div>
		</div>
	</section>

	{#if state.loading}
		<div class="cane-surface rounded-2xl p-12 text-center">
			<Spinner size="8" color="green" class="mx-auto mb-3" />
			<p class="text-sm font-medium text-[#526058]">{$t('overview.loading')}</p>
		</div>
	{:else}
		<!-- Core Working Hardware Cards: 2 Soil Moisture Sensors, DHT22 Temp & Humidity, ESP32 Connectivity, Relay Status -->
		<section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
			<!-- 1. Soil Moisture 1 -->
			<KpiCard
				stagger={0}
				accent="forest"
				label={$t('overview.soil1')}
				subtext={sensor1Reading
					? `${$t('kpi.updated')} ${formatShortTime(latest?.timestamp)}`
					: $t('kpi.waitingSensor')}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0l-3-3m3 3l3-3M5 19h14" />
				</svg>
				<span
					slot="badge"
					class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap {soil1Badge.cls}"
				>
					{$t(soil1Badge.key)}
				</span>
				<div slot="value">
					{#if sensor1Reading?.moisturePercentage !== null && sensor1Reading?.moisturePercentage !== undefined}
						<AnimatedNumber value={sensor1Reading.moisturePercentage} decimals={1} suffix="%" />
					{:else if sensor1Reading?.rawValue !== null && sensor1Reading?.rawValue !== undefined}
						<AnimatedNumber value={sensor1Reading.rawValue} decimals={0} suffix=" ADC" />
					{:else}
						<span class="text-lg text-[#526058]">{$t('common.unavailable')}</span>
					{/if}
				</div>
			</KpiCard>

			<!-- 2. Soil Moisture 2 -->
			<KpiCard
				stagger={1}
				accent="leaf"
				label={$t('overview.soil2')}
				subtext={sensor2Reading
					? `${$t('kpi.updated')} ${formatShortTime(latest?.timestamp)}`
					: $t('kpi.waitingSensor')}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0l-3-3m3 3l3-3M5 19h14" />
				</svg>
				<span
					slot="badge"
					class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap {soil2Badge.cls}"
				>
					{$t(soil2Badge.key)}
				</span>
				<div slot="value">
					{#if sensor2Reading?.moisturePercentage !== null && sensor2Reading?.moisturePercentage !== undefined}
						<AnimatedNumber value={sensor2Reading.moisturePercentage} decimals={1} suffix="%" />
					{:else if sensor2Reading?.rawValue !== null && sensor2Reading?.rawValue !== undefined}
						<AnimatedNumber value={sensor2Reading.rawValue} decimals={0} suffix=" ADC" />
					{:else}
						<span class="text-lg text-[#526058]">{$t('common.unavailable')}</span>
					{/if}
				</div>
			</KpiCard>

			<!-- 3. Air Temperature -->
			<KpiCard
				stagger={2}
				accent="warm"
				label={$t('overview.temp')}
				subtext={latest?.timestamp ? `${$t('kpi.updated')} ${formatShortTime(latest.timestamp)}` : $t('kpi.waitingSensor')}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M14 14.76V5a2 2 0 10-4 0v9.76a4 4 0 104 0z" />
				</svg>
				<span
					slot="badge"
					class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap {tempC === null || tempC === undefined
						? 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'
						: tempC > 38
							? 'bg-red-50 text-red-800 border-red-200'
							: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'}"
				>
					{tempC === null || tempC === undefined ? $t('badge.noData') : tempC > 38 ? $t('badge.highHeat') : tempC < 12 ? $t('badge.cool') : $t('badge.normal')}
				</span>
				<div slot="value">
					{#if tempC !== null && tempC !== undefined}
						<AnimatedNumber value={tempC} decimals={1} suffix=" °C" />
					{:else}
						<span class="text-lg text-[#526058]">{$t('common.unavailable')}</span>
					{/if}
				</div>
			</KpiCard>

			<!-- 4. Relative Humidity -->
			<KpiCard
				stagger={3}
				accent="sky"
				label={$t('overview.humidity')}
				subtext={latest?.timestamp ? `${$t('kpi.updated')} ${formatShortTime(latest.timestamp)}` : $t('kpi.waitingSensor')}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 4c-3.3 4-5.5 7-5.5 9.8a5.5 5.5 0 1011 0C17.5 11 15.3 8 12 4z" />
				</svg>
				<span
					slot="badge"
					class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap {!hasHumidityCurrent
						? 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'
						: humidityPct < 30
							? 'bg-amber-50 text-amber-800 border-amber-200'
							: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'}"
				>
					{!hasHumidityCurrent ? $t('badge.noData') : humidityPct < 30 ? $t('badge.dryAir') : humidityPct > 90 ? $t('badge.humid') : $t('badge.normal')}
				</span>
				<div slot="value">
					{#if hasHumidityCurrent}
						<AnimatedNumber value={humidityPct} decimals={1} suffix="%" />
					{:else}
						<span class="text-lg text-[#526058]">{$t('common.unavailable')}</span>
					{/if}
				</div>
			</KpiCard>

			<!-- 5. Field Station Status -->
			<KpiCard
				stagger={4}
				accent="neutral"
				label={$t('overview.espStatus')}
				subtext={primaryDevice
					? `${$t('kpi.lastSeen')} ${formatTimestamp(primaryDevice.lastSeenAt)}`
					: $t('kpi.noDevice')}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.141 0M1.394 9.393c5.857-5.857 15.355-5.857 21.213 0" />
				</svg>
				<span
					slot="badge"
					class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap {espStatus === 'ONLINE'
						? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
						: espStatus === 'MOCK_SIMULATED'
							? 'bg-amber-50 text-amber-800 border-amber-200'
							: 'bg-red-50 text-red-800 border-red-200'}"
				>
					{espStatus === 'ONLINE' ? $t('badge.online') : espStatus === 'MOCK_SIMULATED' ? $t('badge.demo') : $t('badge.offline')}
				</span>
				<div slot="value">
					<span class="text-xl">{espStatus === 'ONLINE' ? $t('badge.online') : espStatus === 'MOCK_SIMULATED' ? $t('badge.demo') : $t('badge.offline')}</span>
				</div>
			</KpiCard>

			<!-- 6. Water Pump Status -->
			<KpiCard
				stagger={5}
				accent="forest"
				label={$t('overview.pumpTitle')}
				subtext={pumpAutomationUnlocked
					? (pumpControlMode === 'MANUAL_ON'
						? $t('kpi.pumpManualOn')
						: pumpControlMode === 'MANUAL_OFF'
							? $t('kpi.pumpManualOff')
							: $t('kpi.pumpAuto'))
					: pumpStatus === 'UNKNOWN'
						? $t('kpi.noPumpData')
						: $t('kpi.pumpLocked')}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 3v6m4.24-2.24a7 7 0 11-8.48 0" />
				</svg>
				<span
					slot="badge"
					class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border whitespace-nowrap {pumpStatus === 'ON'
						? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
						: pumpStatus === 'OFF'
							? 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'
							: 'bg-amber-50 text-amber-800 border-amber-200'}"
				>
					{pumpStatus === 'ON' ? $t('badge.on') : pumpStatus === 'OFF' ? $t('badge.off') : $t('badge.unknown')}
				</span>
				<div slot="value">
					<span class="text-xl">{pumpStatus === 'ON' ? $t('badge.on') : pumpStatus === 'OFF' ? $t('badge.off') : $t('badge.unknown')}</span>
				</div>
			</KpiCard>
		</section>

		<!-- Safety-Gated Water Pump Control Bar -->
		<section class="cane-surface rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
			<div class="space-y-1">
				<div class="flex flex-wrap items-center gap-2">
					<h2 class="text-sm font-bold text-[#1F2924]">{$t('overview.pumpControl')}</h2>
					<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border whitespace-nowrap {pumpAutomationUnlocked
						? (pumpControlMode === 'MANUAL_OFF'
							? 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900/60'
							: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]')
						: 'bg-amber-50 text-amber-800 border-amber-200'}">
						{pumpAutomationUnlocked
							? (pumpControlMode === 'MANUAL_ON'
								? $t('kpi.pumpManualOn')
								: pumpControlMode === 'MANUAL_OFF'
									? $t('kpi.pumpManualOff')
									: $t('kpi.pumpAuto'))
							: $t('overview.lockedSettings')}
					</span>
				</div>
				{#if !pumpAutomationUnlocked}
					<p class="text-xs text-[#526058]">
						{$t('overview.lockNotice')}
						<a href="/settings" class="font-semibold text-[#1B4332] underline ml-1">{$t('nav.settings')}</a>
					</p>
				{/if}
				{#if state.pumpRuntime}
					<p class="text-xs text-[#526058]">
						{$t('set.pumpToday')}: <strong class="text-[#1F2924]">{state.pumpRuntime.runtimeTodayMin} {$t('set.minUnit')}</strong> | {$t('set.autoLimit')}: {state.pumpRuntime.maxAutoRuntimeMin} {$t('set.minUnit')}
					</p>
				{/if}
				{#if state.pumpRuntime?.safetyCutoffTriggered}
					<p class="text-xs text-red-700 dark:text-red-300 font-medium">
						{$t('set.cutoffWarn')}
					</p>
				{/if}
				{#if pumpAutomationUnlocked && pumpControlMode === 'AUTO' && state.weatherForecast?.rainExpectedSoon && state.settings?.skipPumpOnRainForecast !== false}
					<p class="text-xs text-amber-700 dark:text-amber-300 font-medium">
						{$t('adv.rainExpected')} ({state.weatherForecast.next6hRainProbPct}%) — {$t('overview.autoMode')}
					</p>
				{/if}
				{#if pumpControlFeedback}
					<p class="text-xs text-[#2D6A4F] font-medium">{pumpControlFeedback}</p>
				{/if}
				{#if pumpControlError}
					<p class="text-xs text-red-700 font-medium">{pumpControlError}</p>
				{/if}
			</div>

			<div class="flex flex-wrap items-center gap-2 shrink-0">
				<button
					type="button"
					disabled={!pumpAutomationUnlocked || pumpSaving}
					on:click={() => setPumpControlMode('AUTO')}
					class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all disabled:opacity-45 {pumpControlMode === 'AUTO' && pumpAutomationUnlocked
						? 'bg-[#1B4332] text-white border-[#1B4332]'
						: 'bg-white text-[#1F2924] border-[#D8E2DC] hover:bg-[#F3EFE6] dark:hover:bg-[#1d2d25]'}"
				>
					{$t('overview.autoMode')}
				</button>
				<button
					type="button"
					disabled={!pumpAutomationUnlocked || pumpSaving}
					on:click={() => setPumpControlMode('MANUAL_ON')}
					class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all disabled:opacity-45 {pumpControlMode === 'MANUAL_ON' && pumpAutomationUnlocked
						? 'bg-[#2D6A4F] text-white border-[#2D6A4F]'
						: 'bg-white text-[#1B4332] border-[#C3DBC9] hover:bg-[#E8F3EC] dark:hover:bg-[#182e23]'}"
				>
					{$t('overview.motorOn')}
				</button>
				<button
					type="button"
					disabled={!pumpAutomationUnlocked || pumpSaving}
					on:click={() => setPumpControlMode('MANUAL_OFF')}
					class="px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all disabled:opacity-45 {pumpControlMode === 'MANUAL_OFF' && pumpAutomationUnlocked
						? 'bg-red-700 text-white border-red-700'
						: 'bg-white text-red-800 border-red-200 hover:bg-red-50 dark:text-red-300 dark:border-red-900/60 dark:hover:bg-red-950/40'}"
				>
					{$t('overview.motorOff')}
				</button>
			</div>
		</section>

		<!-- Trend Charts: Dual Soil Sensors + DHT22 Temperature + DHT22 Humidity -->
		{#if readingsAsc.length === 0}
			<EmptyState
				title="No telemetry readings recorded in {state.mode} mode"
				description={state.mode === 'LIVE'
					? 'Configure your ESP32 controller to send readings to POST /api/telemetry with x-device-token.'
					: 'Click "+ Mock Reading" in the top bar to generate synthetic sugarcane demo readings.'}
			/>
		{:else}
			<section class="grid grid-cols-1 lg:grid-cols-2 gap-5">
				<div style="--stagger: 1;" class="cane-surface animate-card-enter rounded-2xl p-5 lg:col-span-2">
					<div class="flex items-center justify-between mb-3">
						<div>
							<h2 class="text-base font-bold text-[#1F2924]">{$t('overview.soilTrends')}</h2>
							<p class="text-xs text-[#526058]">
								{$t('kpi.soilSeriesLabel')}
							</p>
						</div>
						<a href="/soil" class="text-xs font-semibold text-[#2D6A4F] hover:text-[#1B4332]">
							{$t('overview.soilDetails')} →
						</a>
					</div>
					<Chart options={soilChartOptions} />
				</div>

				<div style="--stagger: 2;" class="cane-surface animate-card-enter rounded-2xl p-5">
					<div class="flex items-center justify-between mb-3">
						<div>
							<h2 class="text-base font-bold text-[#1F2924]">{$t('overview.tempTrend')}</h2>
							<p class="text-xs text-[#526058]">{$t('kpi.tempSeriesLabel')}</p>
						</div>
						<a href="/environment" class="text-xs font-semibold text-[#2D6A4F] hover:text-[#1B4332]">
							{$t('overview.envLink')} →
						</a>
					</div>
					<Chart options={tempChartOptions} />
				</div>

				<div style="--stagger: 3;" class="cane-surface animate-card-enter rounded-2xl p-5">
					<div class="flex items-center justify-between mb-3">
						<div>
							<h2 class="text-base font-bold text-[#1F2924]">{$t('overview.humTrend')}</h2>
							<p class="text-xs text-[#526058]">{$t('kpi.humSeriesLabel')}</p>
						</div>
						<a href="/environment" class="text-xs font-semibold text-[#2D6A4F] hover:text-[#1B4332]">
							{$t('overview.envLink')} →
						</a>
					</div>
					{#if hasHumiditySeries}
						<Chart options={humidityChartOptions} />
					{:else}
						<EmptyState
							title="Humidity history unavailable"
							description="Relative humidity will plot here once weather telemetry reports humidity values."
						/>
					{/if}
				</div>
			</section>
		{/if}
	{/if}
</div>
