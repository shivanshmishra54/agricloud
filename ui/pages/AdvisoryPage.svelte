<script>
	import { Chart, Spinner } from 'flowbite-svelte';
	import { agriStore } from '$ui/stores/agricloud.js';
	import { t, theme } from '$ui/stores/preferences.js';
	import EmptyState from '$ui/components/EmptyState.svelte';
	import {
		formatNum,
		formatShortTime,
		getActiveSoilReadings,
		downsampleReadings,
		getChartBaseOptions,
		getUrgencyStyle
	} from '$ui/utils/formatters.js';

	let selectedChartSensor = 'SOIL_01';
	let showTechnicalDetails = false;

	$: state = $agriStore;
	$: ruleAdv = state.ruleAdvisory;
	$: mlAdv = state.mlAdvisory;
	$: latest = state.latestReading;
	$: activeReadings = getActiveSoilReadings(latest);
	$: s1 = activeReadings.find((s) => s.sensorId === 'SOIL_01') || null;
	$: s2 = activeReadings.find((s) => s.sensorId === 'SOIL_02') || null;

	$: s1Pct = s1?.moisturePercentage ?? null;
	$: s2Pct = s2?.moisturePercentage ?? null;
	$: avgMoisturePct =
		s1Pct !== null && s2Pct !== null
			? (s1Pct + s2Pct) / 2
			: s1Pct !== null
				? s1Pct
				: s2Pct;

	$: optimalMinPct = state.settings?.thresholds?.moistureOptimalMinPct ?? 45;
	$: optimalMaxPct = state.settings?.thresholds?.moistureOptimalMaxPct ?? 75;

	$: tempC = latest?.environment?.temperatureC ?? null;
	$: humPct = latest?.environment?.humidityPercentage ?? null;
	$: rawPump = latest?.pump?.status ? String(latest.pump.status).toUpperCase() : 'UNKNOWN';
	$: pumpStatus = rawPump === 'ON' || rawPump === 'OFF' ? rawPump : 'UNKNOWN';

	$: normalizedUrgency =
		ruleAdv?.urgency === 'MODERATE' ? 'MEDIUM' : ruleAdv?.urgency || 'NONE';
	$: urgencyStyle = getUrgencyStyle(normalizedUrgency);

	$: mlStatus = mlAdv?.modelStatus || 'MODEL_NOT_TRAINED';
	$: isTrained = mlStatus === 'TRAINED';
	$: dqWarnings = mlAdv?.dataQualityWarnings || [];
	$: hasDataQualityWarning = dqWarnings.length > 0;

	$: f1 = mlAdv?.sensorForecasts?.SOIL_01 || null;
	$: f2 = mlAdv?.sensorForecasts?.SOIL_02 || null;
	$: anomalyLive1 = mlAdv?.anomalyDetection?.liveChecks?.SOIL_01 || null;
	$: anomalyLive2 = mlAdv?.anomalyDetection?.liveChecks?.SOIL_02 || null;

	$: avpRows = (mlAdv?.actualVsPredicted || []).filter(
		(r) => !selectedChartSensor || r.sensorId === selectedChartSensor
	);
	$: chartAvpRows = downsampleReadings(avpRows, 2, 15);
	$: isDark = $theme === 'dark';
	$: axisColor = isDark ? '#A3B5AB' : '#526058';

	$: selectedZoneLabel = selectedChartSensor === 'SOIL_01' ? `${$t('kpi.soilZone')} 1` : `${$t('kpi.soilZone')} 2`;

	$: actualVsPredChartOptions = {
		...getChartBaseOptions(isDark),
		chart: { ...getChartBaseOptions(isDark).chart, type: 'line', height: 250 },
		xaxis: {
			categories: chartAvpRows.map((r) => formatShortTime(r.timestamp)),
			tickAmount: 6,
			labels: { rotate: 0, hideOverlappingLabels: true, style: { colors: axisColor, fontSize: '11px' } }
		},
		yaxis: {
			min: 0,
			max: 100,
			title: {
				text: '%',
				style: { fontSize: '12px', color: axisColor }
			}
		},
		colors: [isDark ? '#52B788' : '#1B4332', '#D97706'],
		stroke: { width: [2.5, 2], curve: 'smooth', dashArray: [0, 5] },
		series: [
			{
				name: `${selectedZoneLabel} (${$t('adv.now')})`,
				data: chartAvpRows.map((r) => r.actualMoisturePct)
			},
			{
				name: `${selectedZoneLabel} (${$t('adv.next')})`,
				data: chartAvpRows.map((r) => r.predictedMoisturePct)
			}
		]
	};

	function getMoistureBarColor(pct) {
		if (pct === null || pct === undefined) return 'bg-[#9CA3AF]';
		if (pct < optimalMinPct) return 'bg-amber-500';
		if (pct > optimalMaxPct) return 'bg-sky-600';
		return 'bg-[#2D6A4F]';
	}

	function getMoistureStatusKey(pct) {
		if (pct === null || pct === undefined) return 'badge.waiting';
		if (pct < optimalMinPct) return 'badge.dry';
		if (pct > optimalMaxPct) return 'badge.wet';
		return 'badge.optimal';
	}

	function getMoistureBadgeClass(pct) {
		if (pct === null || pct === undefined) return 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]';
		if (pct < optimalMinPct) return 'bg-amber-50 text-amber-800 border-amber-200';
		if (pct > optimalMaxPct) return 'bg-[#EAF3F8] text-[#1D5B79] border-[#C6DFEC]';
		return 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]';
	}

	function getTrendPillClass(trend) {
		if (trend === 'INCREASING') return 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]';
		if (trend === 'DECREASING') return 'bg-amber-50 text-amber-800 border-amber-200';
		return 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]';
	}

	function getTrendLabel(trend) {
		if (trend === 'INCREASING') return $t('adv.trendUp');
		if (trend === 'DECREASING') return $t('adv.trendDown');
		if (trend === 'STABLE') return $t('adv.trendFlat');
		return $t('badge.waiting');
	}

	function isSensorFault(status) {
		return status === 'FAULT_SUSPECTED' || status === 'ANOMALY_FLAGGED';
	}

	function formatTransparencyLabel(adv) {
		if (!adv) return 'MODEL NOT TRAINED';
		if (adv.modelStatus === 'TRAINED') {
			if (adv.isDemoModel || adv.trainedOn === 'DEMO_DATA') return 'DEMO MODEL';
			if (adv.trainedOn === 'EXTERNAL_REAL_SUGARCANE') return 'SUGARCANE ML MODEL';
			return 'LIVE-DATA MODEL';
		}
		if (adv.modelStatus === 'INSUFFICIENT_DATA') return 'INSUFFICIENT DATA';
		return 'MODEL NOT TRAINED';
	}

	$: transparencyLabel = formatTransparencyLabel(mlAdv);
	$: urgencyPillLabel =
		normalizedUrgency === 'HIGH' || normalizedUrgency === 'CRITICAL'
			? $t('adv.urgencyHigh')
			: normalizedUrgency === 'MEDIUM'
				? $t('adv.urgencyMedium')
				: $t('adv.urgencyLow');
</script>

<svelte:head>
	<title>{$t('adv.title')} — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<!-- Clean Farmer-Friendly Page Header -->
	<div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
		<div>
			<h1 class="text-2xl font-bold text-[#1F2924] tracking-tight">
				{$t('adv.title')}
			</h1>
			<p class="text-sm text-[#526058] mt-1">
				{$t('adv.subtitle')}
			</p>
		</div>

		<button
			type="button"
			on:click={() => agriStore.refresh(60, false)}
			disabled={state.loading || state.refreshing}
			class="self-start inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1B4332] text-white hover:bg-[#2D6A4F] disabled:opacity-60 transition-colors shrink-0"
		>
			{#if state.loading || state.refreshing}
				<Spinner size="4" color="white" />
				{$t('common.refreshing')}
			{:else}
				{$t('adv.refresh')}
			{/if}
		</button>
	</div>

	{#if state.loading}
		<div class="cane-surface rounded-2xl p-12 text-center">
			<Spinner size="8" color="green" class="mx-auto mb-3" />
			<p class="text-sm text-[#526058]">{$t('adv.loading')}</p>
		</div>
	{:else}
		<!-- 1. HERO ACTION BANNER: What should the farmer do right now? -->
		<section class="cane-surface rounded-2xl p-5 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
			<div class="lg:col-span-7 space-y-3">
				<div class="flex flex-wrap items-center gap-2">
					<span class="text-xs font-bold uppercase tracking-wider text-[#2D6A4F]">
						{$t('adv.decisionHeading')}
					</span>
					{#if ruleAdv}
						<span class="px-2.5 py-0.5 rounded-full text-[11px] font-bold border {urgencyStyle.pillClass}">
							{urgencyPillLabel}
						</span>
					{/if}
				</div>

				{#if ruleAdv}
					<div class="rounded-xl p-4 border {urgencyStyle.box}">
						<p class="text-lg sm:text-xl font-bold leading-snug">
							{ruleAdv.decision || ruleAdv.soilCondition}
						</p>
						<p class="text-sm mt-1.5 opacity-90 leading-relaxed">
							{ruleAdv.reason}
						</p>
					</div>

					{#if state.weatherForecast?.available && state.weatherForecast?.weatherGuidance}
						{@const wf = state.weatherForecast}
						<div class="rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC] space-y-2">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<span class="text-xs font-bold text-[#1B4332]">{$t('adv.weatherPlan')}</span>
								<span
									class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {wf.heavyRainRisk || wf.heatStressRisk
										? 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300'
										: wf.rainExpectedSoon || wf.drySpellRisk
											? 'bg-amber-50 text-amber-800 border-amber-200'
											: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'}"
								>
									{wf.heavyRainRisk
										? $t('adv.heavyRainBadge')
										: wf.heatStressRisk
											? $t('adv.heatBadge')
											: wf.rainExpectedSoon
												? $t('adv.rainExpected')
												: wf.drySpellRisk
													? $t('adv.drySpellBadge')
													: $t('adv.calmWeatherBadge')}
								</span>
							</div>
							<p class="text-xs text-[#1F2924] font-medium">
								{wf.weatherGuidance.irrigationPlan}
							</p>
							<div class="space-y-1">
								{#each wf.weatherGuidance.cropProtectionTips || [] as tip}
									<p class="text-xs text-[#526058] border-l-2 border-[#2D6A4F] pl-2.5 leading-relaxed">
										{tip}
									</p>
								{/each}
							</div>
						</div>
					{/if}
				{:else}
					<EmptyState title={$t('common.unavailable')} description={$t('kpi.waitingSensor')} />
				{/if}
			</div>

			<!-- Quick Field Condition Snapshot (4 visual tiles) -->
			<div class="lg:col-span-5 grid grid-cols-2 gap-3">
				<div class="rounded-xl p-3.5 bg-[#FAF8F3] border border-[#D8E2DC]">
					<p class="text-[11px] font-semibold text-[#526058]">{$t('adv.avgMoisture')}</p>
					<p class="text-xl font-bold text-[#1F2924] mt-1">
						{avgMoisturePct !== null ? formatNum(avgMoisturePct, 1, '%') : $t('common.unavailable')}
					</p>
					<p class="text-[11px] text-[#526058] mt-0.5">
						{$t('adv.idealRange').replace(/\{min\}/g, String(optimalMinPct)).replace(/\{max\}/g, String(optimalMaxPct))}
					</p>
				</div>

				<div class="rounded-xl p-3.5 bg-[#FAF8F3] border border-[#D8E2DC]">
					<p class="text-[11px] font-semibold text-[#526058]">{$t('adv.weather')}</p>
					<p class="text-xl font-bold text-[#1F2924] mt-1">
						{tempC !== null ? formatNum(tempC, 1, ' °C') : $t('common.unavailable')}
					</p>
					<p class="text-[11px] text-[#526058] mt-0.5">
						{humPct !== null ? `${$t('overview.humidity')}: ${formatNum(humPct, 0, '%')}` : $t('badge.noData')}
					</p>
					{#if state.weatherForecast?.available}
						<p class="text-[11px] font-medium mt-0.5 {state.weatherForecast.rainExpectedSoon ? 'text-amber-700' : 'text-[#2D6A4F]'}">
							{$t('adv.rainChance')}: {state.weatherForecast.next6hRainProbPct}%
						</p>
					{/if}
				</div>

				<div class="rounded-xl p-3.5 bg-[#FAF8F3] border border-[#D8E2DC]">
					<p class="text-[11px] font-semibold text-[#526058]">{$t('adv.cropStage')}</p>
					<p class="text-sm font-bold text-[#1F2924] mt-1 leading-snug">
						{ruleAdv?.stageProfile?.label || $t('common.unavailable')}
					</p>
					{#if state.plantingTimeline}
						<p class="text-[11px] font-semibold text-[#2D6A4F] mt-0.5">
							{$t('reg.cropDay')} {state.plantingTimeline.cropAgeDays} ({state.plantingTimeline.harvestReady
								? $t('reg.harvestReady')
								: $t('reg.harvestIn').replace(/\{days\}/g, String(state.plantingTimeline.daysToHarvest))})
						</p>
					{:else if ruleAdv?.agronomyProfile?.soilTypeLabel}
						<p class="text-[11px] text-[#526058] mt-0.5">
							{ruleAdv.agronomyProfile.soilTypeLabel.split(' (')[0]}
						</p>
					{/if}
				</div>

				<div class="rounded-xl p-3.5 bg-[#FAF8F3] border border-[#D8E2DC]">
					<p class="text-[11px] font-semibold text-[#526058]">{$t('adv.pumpNow')}</p>
					<p class="text-xl font-bold text-[#1F2924] mt-1">
						{pumpStatus === 'ON' ? $t('badge.on') : pumpStatus === 'OFF' ? $t('badge.off') : $t('badge.unknown')}
					</p>
					{#if latest?.timestamp}
						<p class="text-[11px] text-[#526058] mt-0.5">
							{$t('kpi.updated')} {formatShortTime(latest.timestamp)}
						</p>
					{/if}
				</div>
			</div>
		</section>

		<!-- 2. VISUAL MOISTURE GAUGES & FORECAST + HEALTH CHECK -->
		<section class="grid grid-cols-1 xl:grid-cols-3 gap-6">
			<!-- Left 2 cols: Zone 1 & Zone 2 Visual Bars + Forecast -->
			<div class="xl:col-span-2 cane-surface rounded-2xl p-5 sm:p-6 space-y-5">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div>
						<h2 class="text-base sm:text-lg font-bold text-[#1F2924]">
							{$t('adv.secB')}
						</h2>
						<p class="text-xs text-[#526058] mt-0.5">
							{$t('adv.forecastSub')}
						</p>
					</div>

					{#if avpRows.length > 0 || mlAdv?.actualVsPredicted?.length > 0}
						<div class="flex items-center gap-1.5 bg-[#F3EFE6] p-1 rounded-xl border border-[#D8E2DC]">
							{#each [
								{ id: 'SOIL_01', num: 1 },
								{ id: 'SOIL_02', num: 2 }
							] as zone}
								<button
									type="button"
									on:click={() => (selectedChartSensor = zone.id)}
									class="px-3 py-1 rounded-lg text-xs font-semibold transition-colors {selectedChartSensor === zone.id
										? 'bg-[#1B4332] text-white'
										: 'text-[#526058] hover:text-[#1F2924]'}"
								>
									{$t('kpi.soilZone')} {zone.num}
								</button>
							{/each}
						</div>
					{/if}
				</div>

				<!-- Visual Moisture Bars for Zone 1 & Zone 2 -->
				<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
					{#each [
						{ num: 1, reading: s1, pct: s1Pct, forecast: f1 },
						{ num: 2, reading: s2, pct: s2Pct, forecast: f2 }
					] as zone}
						{@const clampedPct = Math.max(0, Math.min(100, zone.pct ?? 0))}
						<div class="rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC] space-y-3">
							<div class="flex items-center justify-between gap-2">
								<span class="text-sm font-bold text-[#1F2924]">
									{$t('kpi.soilZone')} {zone.num}
								</span>
								<div class="flex items-center gap-1.5">
									<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold border {getMoistureBadgeClass(zone.pct)}">
										{$t(getMoistureStatusKey(zone.pct))}
									</span>
									{#if isTrained && zone.forecast?.trend}
										<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold border {getTrendPillClass(zone.forecast.trend)}">
											{getTrendLabel(zone.forecast.trend)}
										</span>
									{/if}
								</div>
							</div>

							<!-- Now vs Next side-by-side numbers -->
							<div class="grid grid-cols-2 gap-2 pt-1">
								<div>
									<p class="text-[11px] text-[#526058]">{$t('adv.now')}</p>
									<p class="text-2xl font-bold text-[#1F2924]">
										{zone.pct !== null ? formatNum(zone.pct, 1, '%') : $t('common.unavailable')}
									</p>
								</div>
								<div>
									<p class="text-[11px] text-[#526058]">{$t('adv.next')}</p>
									<p class="text-2xl font-bold text-[#2D6A4F]">
										{#if isTrained && zone.forecast?.predictedNextMoisturePct !== null && zone.forecast?.predictedNextMoisturePct !== undefined}
											{formatNum(zone.forecast.predictedNextMoisturePct, 1, '%')}
										{:else}
											—
										{/if}
									</p>
								</div>
							</div>

							<!-- Intuitive Moisture Progress Bar with Target Optimal Highlight -->
							<div class="space-y-1">
								<div class="relative h-3 w-full rounded-full bg-[#E4EAE3] dark:bg-[#24342c] overflow-hidden">
									<div
										class="absolute top-0 bottom-0 bg-[#74C69D]/30"
										style="left: {optimalMinPct}%; width: {Math.max(0, optimalMaxPct - optimalMinPct)}%;"
									></div>
									<div
										class="relative h-full rounded-full transition-all duration-500 {getMoistureBarColor(zone.pct)}"
										style="width: {clampedPct}%;"
									></div>
								</div>
								<div class="flex justify-between text-[10px] text-[#526058]">
									<span>0%</span>
									<span>{$t('adv.idealRange').replace(/\{min\}/g, String(optimalMinPct)).replace(/\{max\}/g, String(optimalMaxPct))}</span>
									<span>100%</span>
								</div>
							</div>
						</div>
					{/each}
				</div>

				<!-- Clean Chart: Actual vs Forecast -->
				{#if isTrained && avpRows.length > 0}
					<div class="pt-2">
						<p class="text-xs font-semibold text-[#526058] mb-2">
							{$t('adv.chartTitle')} — {selectedZoneLabel}
						</p>
						<Chart options={actualVsPredChartOptions} />
					</div>
				{:else if !isTrained}
					<EmptyState
						title={mlAdv?.decision || $t('adv.mlTitle')}
						description={mlAdv?.reason || $t('kpi.waitingSensor')}
					/>
				{/if}
			</div>

			<!-- Right col: Sensor Health + AI Model Simple Summary -->
			<div class="space-y-5">
				<!-- Sensor Health Check -->
				<div class="cane-surface rounded-2xl p-5 sm:p-6 space-y-3.5">
					<div>
						<h2 class="text-base font-bold text-[#1F2924]">
							{$t('adv.secC')}
						</h2>
						<p class="text-xs text-[#526058] mt-0.5">
							{$t('adv.healthSub')}
						</p>
					</div>

					<div class="space-y-2.5">
						{#each [
							{ num: 1, check: anomalyLive1 },
							{ num: 2, check: anomalyLive2 }
						] as item}
							{@const faulty = isSensorFault(item.check?.status)}
							<div class="rounded-xl p-3.5 bg-[#FAF8F3] border border-[#D8E2DC]">
								<div class="flex items-center justify-between gap-2">
									<span class="text-xs font-bold text-[#1F2924]">
										{$t('kpi.soilZone')} {item.num}
									</span>
									<span
										class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {faulty
											? 'bg-red-50 text-red-800 border-red-200 dark:bg-red-950/40 dark:text-red-300'
											: item.check?.status === 'OK'
												? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
												: 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'}"
									>
										{faulty ? $t('adv.needsCheck') : item.check?.status === 'OK' ? $t('adv.healthy') : $t('badge.waiting')}
									</span>
								</div>
								{#if item.check?.message}
									<p class="text-xs text-[#526058] mt-1.5 leading-relaxed">
										{item.check.message}
									</p>
								{/if}
							</div>
						{/each}
					</div>
				</div>

				<!-- Plain-Language AI Model Opinion -->
				<div class="cane-surface rounded-2xl p-5 sm:p-6 space-y-3">
					<h2 class="text-base font-bold text-[#1F2924]">
						{$t('adv.mlTitle')}
					</h2>
					<div class="rounded-xl p-3.5 bg-[#FAF8F3] border border-[#D8E2DC]">
						<p class="text-sm font-bold text-[#1F2924]">
							{mlAdv?.decision || $t('adv.ruleTitle')}
						</p>
						<p class="text-xs text-[#526058] mt-1 leading-relaxed">
							{mlAdv?.reason || ''}
						</p>
					</div>
				</div>
			</div>
		</section>

		<!-- 3. OPTIONAL COLLAPSIBLE TECHNICAL DETAILS (Hidden by default so page stays simple!) -->
		<section class="cane-surface rounded-2xl p-4 sm:p-5">
			<div class="flex items-center justify-between gap-3">
				<span class="text-xs font-semibold text-[#526058]">
					{$t('adv.secD')}
				</span>
				<button
					type="button"
					on:click={() => (showTechnicalDetails = !showTechnicalDetails)}
					class="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#D8E2DC] bg-[#FAF8F3] text-[#1F2924] hover:bg-[#F3EFE6] transition-colors"
				>
					{showTechnicalDetails ? $t('adv.hideTech') : $t('adv.showTech')}
				</button>
			</div>

			{#if showTechnicalDetails}
				<div class="mt-5 pt-5 border-t border-[#E4EAE3] space-y-5">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F3EFE6] text-[#1F2924] border border-[#D8E2DC]">
							{transparencyLabel}
						</span>
						{#if mlAdv?.modelVersion}
							<span class="px-3 py-1 rounded-xl text-xs font-mono bg-[#F3EFE6] text-[#1F2924] border border-[#D8E2DC]">
								{mlAdv.modelVersion}
							</span>
						{/if}
					</div>

					<div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
						<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
							<p class="text-[11px] text-[#526058]">Model Name</p>
							<p class="text-xs font-bold text-[#1F2924] mt-1">{mlAdv?.modelName || 'Not Trained'}</p>
						</div>
						<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
							<p class="text-[11px] text-[#526058]">Status</p>
							<p class="text-xs font-bold text-[#1F2924] mt-1">{mlStatus}</p>
						</div>
						<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
							<p class="text-[11px] text-[#526058]">Source</p>
							<p class="text-xs font-bold text-[#1F2924] mt-1">{mlAdv?.trainedOn || 'None'}</p>
						</div>
						<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
							<p class="text-[11px] text-[#526058]">Dataset Rows</p>
							<p class="text-xs font-bold text-[#1F2924] mt-1">
								{mlAdv?.datasetSummary?.rawRows ?? mlAdv?.datasetSummary?.totalRows ?? '—'}
							</p>
						</div>
						<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
							<p class="text-[11px] text-[#526058]">Test MAE</p>
							<p class="text-xs font-bold text-[#1F2924] mt-1">
								{mlAdv?.metrics ? `${mlAdv.metrics.mae}%` : '—'}
							</p>
						</div>
						<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
							<p class="text-[11px] text-[#526058]">Test RMSE</p>
							<p class="text-xs font-bold text-[#1F2924] mt-1">
								{mlAdv?.metrics ? `${mlAdv.metrics.rmse}%` : '—'}
							</p>
						</div>
						<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
							<p class="text-[11px] text-[#526058]">Test R²</p>
							<p class="text-xs font-bold text-[#1F2924] mt-1">
								{mlAdv?.metrics ? mlAdv.metrics.r2 : '—'}
							</p>
						</div>
					</div>

					{#if hasDataQualityWarning}
						<div class="rounded-xl p-4 bg-amber-50/70 border border-amber-200">
							<p class="text-xs font-bold text-amber-900 mb-1.5">Data Quality Notes</p>
							<ul class="list-disc list-inside text-xs text-amber-800 space-y-1">
								{#each dqWarnings as warn}
									<li>{warn}</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if mlAdv?.modelsCompared?.length > 0}
						<div class="overflow-x-auto">
							<table class="w-full text-sm text-left">
								<thead>
									<tr class="text-xs uppercase text-[#526058] border-b border-[#D8E2DC]">
										<th class="py-2 pr-4">Model</th>
										<th class="py-2 px-4">Test MAE (%)</th>
										<th class="py-2 px-4">Test RMSE (%)</th>
										<th class="py-2 px-4">Test R²</th>
										<th class="py-2 pl-4">Role</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-[#E7ECE8]">
									{#each mlAdv.modelsCompared as m}
										<tr>
											<td class="py-2 pr-4 font-semibold text-[#1F2924]">{m.name}</td>
											<td class="py-2 px-4">{m.metrics?.mae ?? '—'}</td>
											<td class="py-2 px-4">{m.metrics?.rmse ?? '—'}</td>
											<td class="py-2 px-4">{m.metrics?.r2 ?? '—'}</td>
											<td class="py-2 pl-4">
												{#if m.name === mlAdv?.modelName}
													<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#E8F3EC] text-[#1B4332] border border-[#C3DBC9]">
														Selected
													</span>
												{:else if m.isBaseline}
													<span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#F3EFE6] text-[#526058] border border-[#D8E2DC]">
														Baseline
													</span>
												{:else}
													<span class="text-xs text-[#526058]">Evaluated</span>
												{/if}
											</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</div>
			{/if}
		</section>
	{/if}
</div>
