<script>
	import { Chart, Spinner } from 'flowbite-svelte';
	import { agriStore } from '$lib/stores/agricloud.js';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import {
		formatNum,
		formatTimestamp,
		formatShortTime,
		getActiveSoilConfigs,
		getActiveSoilReadings,
		getChartBaseOptions,
		getUrgencyStyle
	} from '$lib/utils/formatters.js';

	let selectedChartSensor = 'SOIL_01';

	$: state = $agriStore;
	$: ruleAdv = state.ruleAdvisory;
	$: mlAdv = state.mlAdvisory;
	$: latest = state.latestReading;
	$: soilConfigs = getActiveSoilConfigs(state.sensors || []);
	$: activeReadings = getActiveSoilReadings(latest);
	$: s1 = activeReadings.find((s) => s.sensorId === 'SOIL_01') || null;
	$: s2 = activeReadings.find((s) => s.sensorId === 'SOIL_02') || null;
	$: s1Cfg = soilConfigs.find((c) => c.sensorId === 'SOIL_01') || { sensorId: 'SOIL_01', label: 'Soil Moisture Sensor 1' };
	$: s2Cfg = soilConfigs.find((c) => c.sensorId === 'SOIL_02') || { sensorId: 'SOIL_02', label: 'Soil Moisture Sensor 2' };

	$: tempC = latest?.environment?.temperatureC ?? null;
	$: humPct = latest?.environment?.humidityPercentage ?? null;
	$: rawPump = latest?.pump?.status ? String(latest.pump.status).toUpperCase() : 'UNKNOWN';
	$: pumpStatus = rawPump === 'ON' || rawPump === 'OFF' ? rawPump : 'UNKNOWN';

	$: normalizedUrgency =
		ruleAdv?.urgency === 'MODERATE' ? 'MEDIUM' : ruleAdv?.urgency || 'NONE';
	$: urgencyStyle = getUrgencyStyle(normalizedUrgency);

	$: mlStatus = mlAdv?.modelStatus || 'MODEL_NOT_TRAINED';
	$: isTrained = mlStatus === 'TRAINED';
	$: isDemoModel = Boolean(mlAdv?.isDemoModel || mlAdv?.trainedOn === 'DEMO_DATA');
	$: dqWarnings = mlAdv?.dataQualityWarnings || [];
	$: hasDataQualityWarning = dqWarnings.length > 0;

	$: f1 = mlAdv?.sensorForecasts?.SOIL_01 || null;
	$: f2 = mlAdv?.sensorForecasts?.SOIL_02 || null;
	$: anomalyLive1 = mlAdv?.anomalyDetection?.liveChecks?.SOIL_01 || null;
	$: anomalyLive2 = mlAdv?.anomalyDetection?.liveChecks?.SOIL_02 || null;

	$: avpRows = (mlAdv?.actualVsPredicted || []).filter(
		(r) => !selectedChartSensor || r.sensorId === selectedChartSensor
	);

	$: actualVsPredChartOptions = {
		...getChartBaseOptions(),
		chart: { ...getChartBaseOptions().chart, type: 'line', height: 280 },
		xaxis: {
			categories: avpRows.map((r) => formatShortTime(r.timestamp)),
			labels: { style: { colors: '#526058', fontSize: '11px' } }
		},
		yaxis: {
			min: 0,
			max: 100,
			title: {
				text: 'Soil Moisture (%)',
				style: { fontSize: '12px', color: '#526058' }
			}
		},
		colors: ['#1B4332', '#D97706'],
		stroke: { width: [2.5, 2], curve: 'smooth', dashArray: [0, 5] },
		series: [
			{
				name: `${selectedChartSensor} Actual (%)`,
				data: avpRows.map((r) => r.actualMoisturePct)
			},
			{
				name: `${selectedChartSensor} Predicted (%)`,
				data: avpRows.map((r) => r.predictedMoisturePct)
			}
		]
	};

	function formatTransparencyLabel(adv) {
		if (!adv) return 'MODEL NOT TRAINED';
		if (adv.modelStatus === 'TRAINED') {
			if (adv.isDemoModel || adv.trainedOn === 'DEMO_DATA') return 'DEMO MODEL';
			if (adv.trainedOn === 'EXTERNAL_REAL_SUGARCANE') return 'EXTERNAL SUGARCANE MODEL';
			return 'LIVE-DATA MODEL';
		}
		if (adv.modelStatus === 'INSUFFICIENT_DATA') return 'INSUFFICIENT DATA';
		return 'MODEL NOT TRAINED';
	}

	$: transparencyLabel = formatTransparencyLabel(mlAdv);

	function getTrendPillClass(trend) {
		if (trend === 'INCREASING') return 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]';
		if (trend === 'DECREASING') return 'bg-amber-50 text-amber-800 border-amber-200';
		return 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]';
	}

	function getAnomalyBadgeClass(status) {
		if (status === 'OK') return 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]';
		if (status === 'FAULT_SUSPECTED' || status === 'ANOMALY_FLAGGED') {
			return 'bg-red-50 text-red-800 border-red-200';
		}
		return 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]';
	}

	function getTransparencyBadgeClass(status, demo) {
		if (status === 'TRAINED' && !demo) return 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]';
		if (status === 'TRAINED' && demo) return 'bg-amber-50 text-amber-800 border-amber-200';
		if (status === 'INSUFFICIENT_DATA') return 'bg-orange-50 text-orange-800 border-orange-200';
		return 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]';
	}
</script>

<svelte:head>
	<title>Sugarcane AI Advisory — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<!-- Header & Scientific Transparency Banner -->
	<div class="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
		<div>
			<div class="flex flex-wrap items-center gap-2 mb-2">
				<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#1B4332] text-white">
					SUGARCANE ONLY
				</span>
				<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E8F3EC] text-[#1B4332] border border-[#C3DBC9]">
					RULE-BASED ADVISORY
				</span>
				{#if isTrained}
					<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F2F7F4] text-[#1B4332] border border-[#C3DBC9]">
						ML PREDICTION
					</span>
				{/if}
				<span
					class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {getTransparencyBadgeClass(mlStatus, isDemoModel)}"
				>
					{transparencyLabel}
				</span>
				{#if hasDataQualityWarning}
					<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
						DATA QUALITY WARNING
					</span>
				{/if}
			</div>
			<h1 class="text-2xl font-bold text-[#1F2924] tracking-tight">
				Sugarcane AI & Irrigation Advisory
			</h1>
			<p class="text-sm text-[#526058] mt-1">
				Sugarcane-specific irrigation decision support driven by SOIL_01, SOIL_02, and DHT22 telemetry.
			</p>
		</div>

		<button
			type="button"
			on:click={() => agriStore.refresh(60, false)}
			disabled={state.loading || state.refreshing}
			class="self-start inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-[#1B4332] text-white hover:bg-[#2D6A4F] disabled:opacity-60 transition-colors"
		>
			{#if state.loading || state.refreshing}
				<Spinner size="4" color="white" />
				Refreshing...
			{:else}
				Refresh Advisory
			{/if}
		</button>
	</div>

	{#if state.loading}
		<div class="cane-surface rounded-2xl p-12 text-center">
			<Spinner size="8" color="green" class="mx-auto mb-3" />
			<p class="text-sm text-[#526058]">Evaluating sugarcane telemetry and ML artifacts...</p>
		</div>
	{:else}
		<!-- A. CURRENT SUGARCANE CONDITION (SOIL_01, SOIL_02, DHT22 Temp & Humidity, Stage/Relay) -->
		<section aria-label="Current Sugarcane Condition">
			<div class="flex items-center justify-between mb-3">
				<h2 class="text-sm font-bold uppercase tracking-wider text-[#1B4332]">
					A. Current Sugarcane Condition
				</h2>
				<span class="text-xs text-[#526058]">
					Last telemetry: {formatTimestamp(latest?.timestamp)}
					{#if mlAdv?.dataFreshness?.label}
						• <span class="font-semibold">{mlAdv.dataFreshness.label}</span>
					{/if}
				</span>
			</div>

			<div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
				<!-- Soil Moisture 1 -->
				<div class="cane-surface rounded-2xl p-4">
					<div class="flex items-center justify-between gap-2">
						<span class="text-xs font-semibold text-[#526058]">Soil Sensor 1</span>
						<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#E8F3EC] text-[#1B4332] border border-[#C3DBC9]">
							{s1Cfg.sensorId}
						</span>
					</div>
					<p class="text-2xl font-bold text-[#1F2924] mt-2">
						{#if s1?.moisturePercentage !== null && s1?.moisturePercentage !== undefined}
							{formatNum(s1.moisturePercentage, 1, '%')}
						{:else if s1?.rawValue !== null && s1?.rawValue !== undefined}
							{s1.rawValue} ADC
						{:else}
							Unavailable
						{/if}
					</p>
					<p class="text-xs text-[#526058] mt-1">
						Raw ADC: {s1?.rawValue ?? '—'} • {s1?.moisturePercentage !== null && s1?.moisturePercentage !== undefined ? 'Calibrated' : 'Uncalibrated'}
					</p>
				</div>

				<!-- Soil Moisture 2 -->
				<div class="cane-surface rounded-2xl p-4">
					<div class="flex items-center justify-between gap-2">
						<span class="text-xs font-semibold text-[#526058]">Soil Sensor 2</span>
						<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#E8F3EC] text-[#1B4332] border border-[#C3DBC9]">
							{s2Cfg.sensorId}
						</span>
					</div>
					<p class="text-2xl font-bold text-[#1F2924] mt-2">
						{#if s2?.moisturePercentage !== null && s2?.moisturePercentage !== undefined}
							{formatNum(s2.moisturePercentage, 1, '%')}
						{:else if s2?.rawValue !== null && s2?.rawValue !== undefined}
							{s2.rawValue} ADC
						{:else}
							Unavailable
						{/if}
					</p>
					<p class="text-xs text-[#526058] mt-1">
						Raw ADC: {s2?.rawValue ?? '—'} • {s2?.moisturePercentage !== null && s2?.moisturePercentage !== undefined ? 'Calibrated' : 'Uncalibrated'}
					</p>
				</div>

				<!-- DHT22 Air Temperature -->
				<div class="cane-surface rounded-2xl p-4">
					<div class="flex items-center justify-between gap-2">
						<span class="text-xs font-semibold text-[#526058]">Air Temperature</span>
						<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F3EFE6] text-[#526058] border border-[#D8E2DC]">
							DHT22
						</span>
					</div>
					<p class="text-2xl font-bold text-[#1F2924] mt-2">
						{tempC !== null ? formatNum(tempC, 1, ' °C') : 'Unavailable'}
					</p>
					<p class="text-xs text-[#526058] mt-1">Measured ambient crop temperature</p>
				</div>

				<!-- DHT22 Relative Humidity -->
				<div class="cane-surface rounded-2xl p-4">
					<div class="flex items-center justify-between gap-2">
						<span class="text-xs font-semibold text-[#526058]">Relative Humidity</span>
						<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-[#F3EFE6] text-[#526058] border border-[#D8E2DC]">
							DHT22
						</span>
					</div>
					<p class="text-2xl font-bold text-[#1F2924] mt-2">
						{humPct !== null ? formatNum(humPct, 1, '%') : 'Unavailable'}
					</p>
					<p class="text-xs text-[#526058] mt-1">
						{humPct !== null ? 'Supplied by DHT22 sensor' : 'Waiting for DHT22 humidity reading'}
					</p>
				</div>

				<!-- Growth Stage & Relay State -->
				<div class="cane-surface rounded-2xl p-4">
					<div class="flex items-center justify-between gap-2">
						<span class="text-xs font-semibold text-[#526058]">Stage & Relay State</span>
						<span
							class="px-2 py-0.5 rounded-full text-[10px] font-semibold border {pumpStatus === 'ON'
								? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
								: 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'}"
						>
							RELAY {pumpStatus}
						</span>
					</div>
					<p class="text-sm font-bold text-[#1F2924] mt-2 leading-snug">
						{ruleAdv?.stageProfile?.label || 'Stage Not Configured'}
					</p>
					<p class="text-xs text-[#526058] mt-1">
						Mode: <span class="font-semibold">{state.mode}</span> • Decision support only
					</p>
				</div>
			</div>
		</section>

		<!-- B. SOIL MOISTURE FORECAST & MODEL C SENSOR INTEGRITY -->
		<section aria-label="Soil Moisture Forecast" class="grid grid-cols-1 xl:grid-cols-3 gap-6">
			<div class="xl:col-span-2 cane-surface rounded-2xl p-6 space-y-5">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<div>
						<div class="flex flex-wrap items-center gap-2">
							<h2 class="text-lg font-bold text-[#1F2924]">
								B. Next-Step Sugarcane Soil Moisture Forecast
							</h2>
							<span
								class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {getTransparencyBadgeClass(mlStatus, isDemoModel)}"
							>
								{transparencyLabel}
							</span>
						</div>
						<p class="text-xs text-[#526058] mt-1">
							Independent causal short-horizon moisture forecast (+1 sampling step) for SOIL_01 and SOIL_02.
						</p>
					</div>

					{#if mlAdv?.actualVsPredicted?.length > 0}
						<div class="flex items-center gap-1.5 bg-[#F3EFE6] p-1 rounded-xl border border-[#D8E2DC]">
							{#each ['SOIL_01', 'SOIL_02'] as sid}
								<button
									type="button"
									on:click={() => (selectedChartSensor = sid)}
									class="px-3 py-1 rounded-lg text-xs font-semibold transition-colors {selectedChartSensor === sid
										? 'bg-[#1B4332] text-white'
										: 'text-[#526058] hover:text-[#1F2924]'}"
								>
									{sid}
								</button>
							{/each}
						</div>
					{/if}
				</div>

				{#if isTrained}
					<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
						{#each [
							{ id: 'SOIL_01', label: 'Sensor 1 Forecast (SOIL_01)', data: f1 },
							{ id: 'SOIL_02', label: 'Sensor 2 Forecast (SOIL_02)', data: f2 }
						] as card}
							<div class="rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC]">
								<div class="flex items-center justify-between gap-2">
									<span class="text-xs font-bold text-[#1B4332]">{card.label}</span>
									<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold border {getTrendPillClass(card.data?.trend)}">
										{card.data?.trend || 'UNAVAILABLE'}
									</span>
								</div>

								{#if card.data?.predictedNextMoisturePct !== null && card.data?.predictedNextMoisturePct !== undefined}
									<div class="mt-3 flex flex-wrap items-baseline gap-3">
										<span class="text-2xl font-bold text-[#1F2924]">
											{formatNum(card.data.predictedNextMoisturePct, 1, '%')}
										</span>
										<span class="text-xs font-semibold text-[#526058]">
											from {formatNum(card.data.currentMoisturePct, 1, '%')}
											({card.data.expectedChangePct > 0 ? '+' : ''}{formatNum(card.data.expectedChangePct, 2, '%')})
										</span>
									</div>
									{#if card.data.humidityAssumedFallback}
										<p class="text-[11px] text-amber-700 mt-1.5">
											Note: DHT22 humidity unavailable in latest reading; nominal fallback applied.
										</p>
									{/if}
								{:else}
									<p class="text-xs text-[#526058] mt-3">
										Forecast unavailable until {card.id} is calibrated and streaming.
									</p>
								{/if}
							</div>
						{/each}
					</div>

					{#if avpRows.length > 0}
						<div class="pt-2">
							<div class="flex items-center justify-between mb-2">
								<span class="text-xs font-semibold text-[#526058]">
									Held-Out Test Evaluation: Actual vs Predicted ({selectedChartSensor})
								</span>
								<span class="text-[11px] text-[#526058]">
									{isDemoModel
										? 'Synthetic DEMO_DATA validation'
										: mlAdv?.trainedOn === 'EXTERNAL_REAL_SUGARCANE'
											? 'Manzano 2022 sugarcane test split'
											: 'Real telemetry test split'}
								</span>
							</div>
							<Chart options={actualVsPredChartOptions} />
						</div>
					{/if}
				{:else}
					<EmptyState
						title={mlStatus === 'INSUFFICIENT_DATA'
							? 'Insufficient Sugarcane Telemetry for ML Training'
							: 'MODEL NOT TRAINED — Using Rule-Based Sugarcane Advisory'}
						description={mlAdv?.reason ||
							'Train a sugarcane-specific model locally once calibrated ESP32 telemetry is collected.'}
					/>
				{/if}
			</div>

			<!-- Model C: Sensor Integrity -->
			<div class="cane-surface rounded-2xl p-6 space-y-4">
				<div>
					<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#F3EFE6] text-[#526058] border border-[#D8E2DC]">
						SENSOR INTEGRITY CHECK
					</span>
					<h2 class="text-lg font-bold text-[#1F2924] mt-2">
						Fault vs. Crop Water Stress
					</h2>
					<p class="text-xs text-[#526058] mt-1">
						Separates stuck ADC values, non-irrigation spikes, and probe dropouts on SOIL_01 &amp; SOIL_02 from genuine drying.
					</p>
				</div>

				<div class="space-y-3">
					{#each [
						{ id: 'SOIL_01', check: anomalyLive1 },
						{ id: 'SOIL_02', check: anomalyLive2 }
					] as item}
						<div class="rounded-xl p-3.5 bg-[#FAF8F3] border border-[#D8E2DC]">
							<div class="flex items-center justify-between">
								<span class="text-xs font-bold text-[#1F2924]">{item.id}</span>
								<span class="px-2 py-0.5 rounded-full text-[10px] font-semibold border {getAnomalyBadgeClass(item.check?.status)}">
									{item.check?.status || 'UNAVAILABLE'}
								</span>
							</div>
							<p class="text-xs text-[#526058] mt-1.5">
								{item.check?.message || 'Waiting for sequential sensor history.'}
							</p>
						</div>
					{/each}
				</div>

				{#if mlAdv?.anomalyDetection?.trainingSummary}
					<div class="rounded-xl p-3.5 bg-[#F2F7F4] border border-[#C3DBC9] text-xs text-[#1B4332]">
						<p class="font-semibold">Training Series Diagnostics</p>
						<p class="mt-1">
							SOIL_01: {mlAdv.anomalyDetection.trainingSummary.SOIL_01?.totalAnomalies ?? 0} anomalies
							• SOIL_02: {mlAdv.anomalyDetection.trainingSummary.SOIL_02?.totalAnomalies ?? 0} anomalies
						</p>
					</div>
				{/if}
			</div>
		</section>

		<!-- C. IRRIGATION RECOMMENDATION -->
		<section aria-label="Irrigation Recommendation" class="grid grid-cols-1 lg:grid-cols-2 gap-6">
			<!-- Rule-Based Advisory -->
			<div class="cane-surface rounded-2xl p-6 space-y-4">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#E8F3EC] text-[#1B4332] border border-[#C3DBC9]">
						RULE-BASED ADVISORY
					</span>
					{#if ruleAdv}
						<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {urgencyStyle.pillClass}">
							Urgency: {ruleAdv.urgency}
						</span>
					{/if}
				</div>

				{#if ruleAdv}
					<div class="rounded-xl p-4 border {urgencyStyle.box}">
						<p class="text-xs uppercase font-bold tracking-wider opacity-80">
							{ruleAdv.recommendedAction}
						</p>
						<p class="text-base font-bold mt-1">{ruleAdv.decision || ruleAdv.soilCondition}</p>
					</div>

					<p class="text-sm text-[#1F2924] leading-relaxed">{ruleAdv.reason}</p>

					{#if ruleAdv.missingInformation?.length > 0}
						<div class="rounded-xl p-3.5 bg-amber-50/70 border border-amber-200">
							<p class="text-xs font-bold text-amber-900 mb-1">Missing Inputs</p>
							<ul class="list-disc list-inside text-xs text-amber-800 space-y-0.5">
								{#each ruleAdv.missingInformation as info}
									<li>{info}</li>
								{/each}
							</ul>
						</div>
					{/if}

					{#if ruleAdv.limitations?.length > 0}
						<div class="rounded-xl p-3.5 bg-[#FAF8F3] border border-[#D8E2DC]">
							<p class="text-xs font-bold text-[#1F2924] mb-1">Rule Advisory Scope</p>
							<ul class="list-disc list-inside text-xs text-[#526058] space-y-0.5">
								{#each ruleAdv.limitations as lim}
									<li>{lim}</li>
								{/each}
							</ul>
						</div>
					{/if}
				{:else}
					<EmptyState title="No Rule Advisory Available" description="Waiting for telemetry." />
				{/if}
			</div>

			<!-- ML Decision Support -->
			<div class="cane-surface rounded-2xl p-6 space-y-4">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#1B4332] text-white">
						{isTrained ? 'ML PREDICTION' : 'ML STATUS'}
					</span>
					<span class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {getTransparencyBadgeClass(mlStatus, isDemoModel)}">
						{transparencyLabel}
					</span>
				</div>

				<div class="rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC]">
					<p class="text-xs uppercase font-bold tracking-wider text-[#526058]">
						{mlAdv?.recommendedAction || 'USE_RULE_BASED_ADVISORY'}
					</p>
					<p class="text-base font-bold text-[#1F2924] mt-1">
						{mlAdv?.decision || 'Follow Rule-Based Advisory'}
					</p>
				</div>

				<p class="text-sm text-[#1F2924] leading-relaxed">
					{mlAdv?.reason || 'No trained sugarcane ML model active yet.'}
				</p>

				{#if mlAdv?.classification}
					<div class="rounded-xl p-3.5 bg-[#F3EFE6] border border-[#D8E2DC]">
						<p class="text-xs font-bold text-[#1F2924]">
							Classifier Status: {mlAdv.classification.status}
						</p>
						<p class="text-xs text-[#526058] mt-1">
							{mlAdv.classification.reason ||
								'Irrigation classifier requires validated field labels before training.'}
						</p>
					</div>
				{/if}

				{#if mlAdv?.limitations?.length > 0}
					<div class="rounded-xl p-3.5 bg-amber-50/70 border border-amber-200">
						<p class="text-xs font-bold text-amber-900 mb-1">Model Limitations & Scope</p>
						<ul class="list-disc list-inside text-xs text-amber-800 space-y-0.5">
							{#each mlAdv.limitations as lim}
								<li>{lim}</li>
							{/each}
						</ul>
					</div>
				{/if}
			</div>
		</section>

		<!-- D. MODEL INFORMATION & EVALUATION -->
		<section aria-label="Model Information" class="cane-surface rounded-2xl p-6 space-y-6">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 class="text-lg font-bold text-[#1F2924]">
						D. Sugarcane ML Model Metadata & Evaluation
					</h2>
					<p class="text-xs text-[#526058] mt-0.5">
						Active model provenance, version tracking, data quality gates, and held-out benchmark comparison.
					</p>
				</div>
				{#if mlAdv?.modelVersion}
					<span class="px-3 py-1 rounded-xl text-xs font-mono bg-[#F3EFE6] text-[#1F2924] border border-[#D8E2DC]">
						{mlAdv.modelVersion}
					</span>
				{/if}
			</div>

			<div class="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
				<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
					<p class="text-[11px] text-[#526058]">Model Name</p>
					<p class="text-xs font-bold text-[#1F2924] mt-1">{mlAdv?.modelName || 'Not Trained'}</p>
				</div>
				<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
					<p class="text-[11px] text-[#526058]">Status</p>
					<p class="text-xs font-bold text-[#1F2924] mt-1">{mlStatus}</p>
				</div>
				<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
					<p class="text-[11px] text-[#526058]">Source Tier</p>
					<p class="text-xs font-bold text-[#1F2924] mt-1">{mlAdv?.trainedOn || 'None'}</p>
				</div>
				<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
					<p class="text-[11px] text-[#526058]">Dataset Rows</p>
					<p class="text-xs font-bold text-[#1F2924] mt-1">
						{mlAdv?.datasetSummary?.rawRows ?? mlAdv?.datasetSummary?.totalRows ?? '—'} raw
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
				<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
					<p class="text-[11px] text-[#526058]">Trained At</p>
					<p class="text-xs font-bold text-[#1F2924] mt-1">
						{mlAdv?.trainedAt ? formatTimestamp(mlAdv.trainedAt) : '—'}
					</p>
				</div>
			</div>

			{#if hasDataQualityWarning}
				<div class="rounded-xl p-4 bg-amber-50/70 border border-amber-200">
					<p class="text-xs font-bold text-amber-900 mb-1.5">
						Data Quality & Field-Readiness Warnings
					</p>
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
								<th class="py-2.5 pr-4">Model</th>
								<th class="py-2.5 px-4">Test MAE (%)</th>
								<th class="py-2.5 px-4">Test RMSE (%)</th>
								<th class="py-2.5 px-4">Test R²</th>
								<th class="py-2.5 pl-4">Role</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-[#E7ECE8]">
							{#each mlAdv.modelsCompared as m}
								<tr>
									<td class="py-2.5 pr-4 font-semibold text-[#1F2924]">{m.name}</td>
									<td class="py-2.5 px-4">{m.metrics?.mae ?? '—'}</td>
									<td class="py-2.5 px-4">{m.metrics?.rmse ?? '—'}</td>
									<td class="py-2.5 px-4">{m.metrics?.r2 ?? '—'}</td>
									<td class="py-2.5 pl-4">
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
		</section>
	{/if}
</div>
