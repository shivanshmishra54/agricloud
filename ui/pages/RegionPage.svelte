<script>
	import { Select, Label } from 'flowbite-svelte';
	import { agriStore } from '$ui/stores/agricloud.js';
	import { t } from '$ui/stores/preferences.js';
	import {
		SOIL_TYPES,
		SUGARCANE_VARIETIES,
		FARM_LOCATIONS,
		computeRecommendedThresholds,
		computePlantingTimeline
	} from '$backend/services/agronomy.js';

	let saving = false;
	let locating = false;
	let feedback = '';
	let errorMsg = '';

	let initialized = false;
	let selectedStage = 'TILLERING';
	let selectedSoil = 'LOAMY';
	let selectedVariety = 'CO_0238';
	let selectedPlantingDate = '';
	let autoStageFromPlanting = true;
	let selectedLocation = { id: 'NONE', label: '', lat: null, lon: null };
	let skipPumpOnRainForecast = true;

	$: if ($agriStore.settings && !initialized) {
		syncFromStore($agriStore.settings);
	}

	function syncFromStore(s) {
		selectedStage = s.cropGrowthStage || 'TILLERING';
		selectedSoil = s.soilType || 'LOAMY';
		selectedVariety = s.sugarcaneVariety || 'CO_0238';
		selectedPlantingDate = s.plantingDate || '';
		autoStageFromPlanting = s.autoStageFromPlanting !== false;
		selectedLocation = s.farmLocation
			? { ...s.farmLocation }
			: { id: 'NONE', label: '', lat: null, lon: null };
		skipPumpOnRainForecast = s.skipPumpOnRainForecast !== false;
		initialized = true;
	}

	$: soilOptions = $agriStore.agronomyCatalog?.soilTypes || SOIL_TYPES;
	$: varietyOptions = $agriStore.agronomyCatalog?.varieties || SUGARCANE_VARIETIES;
	$: locationOptions = $agriStore.agronomyCatalog?.locations || FARM_LOCATIONS;
	$: plantingTimeline = computePlantingTimeline(selectedPlantingDate);

	function handlePlantingDateChange() {
		const tl = computePlantingTimeline(selectedPlantingDate);
		if (tl && autoStageFromPlanting) {
			selectedStage = tl.autoStageId;
		}
	}

	$: previewThresholds = computeRecommendedThresholds({
		cropGrowthStage: selectedStage,
		soilType: selectedSoil,
		sugarcaneVariety: selectedVariety
	});

	$: weather = $agriStore.weatherForecast;

	function handleLocationChange(e) {
		const id = e.currentTarget.value;
		const found = locationOptions.find((l) => l.id === id);
		if (found) {
			selectedLocation = {
				id: found.id,
				label: found.label,
				lat: found.lat,
				lon: found.lon
			};
		}
	}

	function detectBrowserGps() {
		if (typeof navigator === 'undefined' || !navigator.geolocation) {
			errorMsg = 'GPS location is not supported by your browser.';
			return;
		}
		locating = true;
		errorMsg = '';
		navigator.geolocation.getCurrentPosition(
			(pos) => {
				const lat = Number(pos.coords.latitude.toFixed(4));
				const lon = Number(pos.coords.longitude.toFixed(4));
				selectedLocation = {
					id: 'CUSTOM',
					label: `GPS (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
					lat,
					lon
				};
				locating = false;
			},
			(err) => {
				errorMsg = err?.message || 'Unable to detect your GPS location.';
				locating = false;
			},
			{ timeout: 8000 }
		);
	}

	async function saveRegionProfile() {
		saving = true;
		feedback = '';
		errorMsg = '';
		try {
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					cropGrowthStage: selectedStage,
					plantingDate: selectedPlantingDate || null,
					autoStageFromPlanting: Boolean(autoStageFromPlanting),
					soilType: selectedSoil,
					sugarcaneVariety: selectedVariety,
					farmLocation: selectedLocation,
					skipPumpOnRainForecast: Boolean(skipPumpOnRainForecast),
					applyRecommendedThresholds: true
				})
			});
			const data = await res.json();
			if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to save region profile');
			feedback = $t('reg.savedMsg');
			await agriStore.refresh(60, false);
			initialized = false;
		} catch (err) {
			errorMsg = err.message;
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head>
	<title>{$t('title.region')} — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<!-- Clean Header -->
	<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-[#1F2924]">{$t('reg.title')}</h1>
			<p class="text-sm text-[#526058] mt-1">{$t('reg.subtitle')}</p>
		</div>
		<button
			type="button"
			on:click={saveRegionProfile}
			disabled={saving}
			class="self-start px-4 py-2.5 rounded-xl text-xs font-bold bg-[#1B4332] text-white hover:bg-[#2D6A4F] disabled:opacity-60 transition-colors shrink-0"
		>
			{saving ? $t('set.saving') : $t('reg.saveBtn')}
		</button>
	</div>

	{#if feedback}
		<div class="p-3.5 rounded-xl bg-[#E8F3EC] border border-[#C3DBC9] text-xs font-medium text-[#1B4332]">
			{feedback}
		</div>
	{/if}
	{#if errorMsg}
		<div class="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-900">
			{errorMsg}
		</div>
	{/if}

	<!-- 1. FARM LOCATION & LOCAL RAIN OUTLOOK -->
	<section class="grid grid-cols-1 lg:grid-cols-12 gap-5">
		<!-- Location Picker -->
		<div class="lg:col-span-7 cane-surface rounded-2xl p-5 sm:p-6 space-y-4">
			<div>
				<h2 class="text-lg font-bold text-[#1F2924]">{$t('reg.locCardTitle')}</h2>
				<p class="text-xs text-[#526058] mt-0.5">{$t('reg.locCardDesc')}</p>
			</div>

			<div class="flex flex-col sm:flex-row gap-2.5">
				<div class="flex-1">
					<Label class="text-xs mb-1.5 font-semibold text-[#1F2924]">{$t('set.location')}</Label>
					<Select
						value={selectedLocation?.id || 'NONE'}
						on:change={handleLocationChange}
						size="sm"
					>
						{#each locationOptions as loc}
							<option value={loc.id}>{loc.label}</option>
						{/each}
						{#if selectedLocation?.id === 'CUSTOM'}
							<option value="CUSTOM">{selectedLocation.label}</option>
						{/if}
					</Select>
				</div>
				<div class="flex items-end">
					<button
						type="button"
						on:click={detectBrowserGps}
						disabled={locating}
						class="w-full sm:w-auto px-4 py-2 rounded-xl text-xs font-semibold border border-[#C3DBC9] bg-[#E8F3EC] text-[#1B4332] hover:bg-[#d7ebdf] disabled:opacity-50 transition-colors whitespace-nowrap"
					>
						{locating ? $t('set.locating') : $t('set.useGps')}
					</button>
				</div>
			</div>

			<label class="flex items-start gap-2.5 text-xs text-[#1F2924] cursor-pointer p-3.5 rounded-xl bg-[#FAF8F3] border border-[#D8E2DC]">
				<input
					type="checkbox"
					class="mt-0.5 rounded border-[#C3DBC9] text-[#2D6A4F]"
					bind:checked={skipPumpOnRainForecast}
				/>
				<span>{$t('set.skipRain')}</span>
			</label>
		</div>

		<!-- Local Rain Outlook Card -->
		<div class="lg:col-span-5 cane-surface rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4">
			<div class="flex items-center justify-between gap-2">
				<h2 class="text-lg font-bold text-[#1F2924]">{$t('reg.rainCardTitle')}</h2>
				{#if weather?.available}
					<span
						class="px-2.5 py-0.5 rounded-full text-[11px] font-semibold border {weather.rainExpectedSoon
							? 'bg-amber-50 text-amber-800 border-amber-200'
							: 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'}"
					>
						{weather.rainExpectedSoon ? $t('adv.rainExpected') : $t('reg.clearWeather')}
					</span>
				{/if}
			</div>

			{#if weather?.available}
				<div class="grid grid-cols-3 gap-2.5">
					<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
						<p class="text-[11px] text-[#526058]">{$t('adv.rainChance')}</p>
						<p class="text-xl font-bold text-[#1F2924] mt-1">{weather.next6hRainProbPct}%</p>
						<p class="text-[11px] text-[#526058]">{weather.next6hRainMm} mm</p>
					</div>
					<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
						<p class="text-[11px] text-[#526058]">{$t('reg.rain24h')}</p>
						<p class="text-xl font-bold text-[#1F2924] mt-1">{weather.next24hRainProbPct}%</p>
						<p class="text-[11px] text-[#526058]">{weather.next24hRainMm} mm</p>
					</div>
					<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC]">
						<p class="text-[11px] text-[#526058]">{$t('reg.evap')}</p>
						<p class="text-xl font-bold text-[#1F2924] mt-1">
							{weather.et0TodayMm !== null ? `${weather.et0TodayMm}` : '—'}
						</p>
						<p class="text-[11px] text-[#526058]">mm/day</p>
					</div>
				</div>
				<p class="text-[11px] text-[#526058]">
					{weather.locationLabel || selectedLocation?.label}
				</p>
			{:else}
				<div class="rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC] text-xs text-[#526058] leading-relaxed">
					{$t('reg.noLocHint')}
				</div>
			{/if}
		</div>
	</section>

	{#if weather?.available && weather?.dailyOutlook?.length > 0}
		<section class="cane-surface rounded-2xl p-5 sm:p-6 space-y-4">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 class="text-base sm:text-lg font-bold text-[#1F2924]">{$t('reg.fiveDayTitle')}</h2>
				<span class="text-xs text-[#526058]">{weather.provider}</span>
			</div>

			<div class="grid grid-cols-2 sm:grid-cols-5 gap-3">
				{#each weather.dailyOutlook as day}
					<div class="rounded-xl p-3 bg-[#FAF8F3] border border-[#D8E2DC] space-y-1">
						<p class="text-xs font-bold text-[#1B4332]">{day.date}</p>
						<p class="text-sm font-bold text-[#1F2924]">
							{day.tempMinC !== null ? `${day.tempMinC}°` : '—'} – {day.tempMaxC !== null ? `${day.tempMaxC}°C` : '—'}
						</p>
						<p class="text-xs {day.rainProbPct >= 50 ? 'font-semibold text-amber-700' : 'text-[#526058]'}">
							{$t('adv.rainChance')}: {day.rainProbPct}% ({day.rainMm} mm)
						</p>
					</div>
				{/each}
			</div>

			{#if weather.weatherGuidance}
				<div class="rounded-xl p-3.5 bg-[#FAF8F3] border border-[#D8E2DC] space-y-1.5">
					<p class="text-xs font-semibold text-[#1F2924]">{weather.weatherGuidance.todayPoint}</p>
					{#each weather.weatherGuidance.cropProtectionTips || [] as tip}
						<p class="text-xs text-[#526058] border-l-2 border-[#2D6A4F] pl-2.5 leading-relaxed">{tip}</p>
					{/each}
				</div>
			{/if}
		</section>
	{/if}

	<!-- 2. SOIL TYPE SELECTOR (Clean Visual Cards) -->
	<section class="cane-surface rounded-2xl p-5 sm:p-6 space-y-4">
		<div>
			<h2 class="text-lg font-bold text-[#1F2924]">{$t('set.soilType')}</h2>
			<p class="text-xs text-[#526058] mt-0.5">{$t('reg.soilHint')}</p>
		</div>

		<div class="grid grid-cols-1 md:grid-cols-3 gap-3.5">
			{#each soilOptions as soil}
				{@const active = selectedSoil === soil.id}
				<button
					type="button"
					on:click={() => (selectedSoil = soil.id)}
					class="text-left rounded-xl p-4 border transition-all duration-200 {active
						? 'bg-[#E8F3EC] border-[#2D6A4F] ring-1 ring-[#2D6A4F]'
						: 'bg-[#FAF8F3] border-[#D8E2DC] hover:border-[#2D6A4F]/50'}"
				>
					<div class="flex items-center justify-between gap-2">
						<span class="text-sm font-bold text-[#1F2924]">{soil.label.split(' (')[0]}</span>
						<span
							class="px-2 py-0.5 rounded-full text-[10px] font-semibold border {active
								? 'bg-[#1B4332] text-white border-[#1B4332]'
								: 'bg-white text-[#526058] border-[#D8E2DC]'}"
						>
							{soil.drainage}
						</span>
					</div>
					<p class="text-xs text-[#526058] mt-1.5 leading-relaxed">{soil.notes}</p>
				</button>
			{/each}
		</div>
	</section>

	<!-- 3. SUGARCANE VARIETY, GROWTH STAGE & AUTO MOISTURE PREVIEW -->
	<section class="cane-surface rounded-2xl p-5 sm:p-6 space-y-5">
		<div class="grid grid-cols-1 md:grid-cols-2 gap-4">
			<div>
				<Label class="text-xs mb-1.5 font-semibold text-[#1F2924]">{$t('set.variety')}</Label>
				<Select bind:value={selectedVariety} size="sm">
					{#each varietyOptions as v}
						<option value={v.id}>{v.label}</option>
					{/each}
				</Select>
			</div>

			<div>
				<Label class="text-xs mb-1.5 font-semibold text-[#1F2924]">{$t('set.growthStage')}</Label>
				<Select bind:value={selectedStage} size="sm">
					{#each $agriStore.growthStages || [] as st}
						<option value={st.id}>{st.label}</option>
					{/each}
				</Select>
			</div>
		</div>

		<!-- Planting Date & Automatic Crop Age Timeline -->
		<div class="grid grid-cols-1 md:grid-cols-2 gap-4 items-center rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC]">
			<div class="space-y-2">
				<Label class="text-xs font-semibold text-[#1F2924]">{$t('reg.plantingDate')}</Label>
				<input
					type="date"
					bind:value={selectedPlantingDate}
					on:change={handlePlantingDateChange}
					class="w-full px-3 py-1.5 rounded-lg text-xs border border-[#D8E2DC] bg-white text-[#1F2924] focus:outline-none focus:border-[#2D6A4F]"
				/>
				<label class="flex items-center gap-2 text-xs text-[#526058] cursor-pointer">
					<input
						type="checkbox"
						class="rounded border-[#C3DBC9] text-[#2D6A4F]"
						bind:checked={autoStageFromPlanting}
						on:change={handlePlantingDateChange}
					/>
					<span>{$t('reg.autoStage')}</span>
				</label>
			</div>
			{#if plantingTimeline}
				<div class="rounded-xl p-3 bg-[#E8F3EC] border border-[#C3DBC9] space-y-1">
					<p class="text-sm font-bold text-[#1B4332]">
						{$t('reg.cropDay')} {plantingTimeline.cropAgeDays}
					</p>
					<p class="text-xs text-[#2D6A4F]">
						{plantingTimeline.harvestReady
							? $t('reg.harvestReady')
							: $t('reg.harvestIn').replace(/\{days\}/g, String(plantingTimeline.daysToHarvest))}
					</p>
				</div>
			{/if}
		</div>

		<!-- Visual Target Preview Bar calculated from Location + Soil + Variety + Stage -->
		<div class="rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC] space-y-2.5">
			<div class="flex items-center justify-between text-xs">
				<span class="font-semibold text-[#1F2924]">{$t('reg.autoBand')}</span>
				<span class="font-bold text-[#2D6A4F]">
					{previewThresholds.moistureOptimalMinPct}% – {previewThresholds.moistureOptimalMaxPct}%
				</span>
			</div>
			<div class="relative h-3.5 w-full rounded-full bg-amber-100 dark:bg-[#2a2112] overflow-hidden">
				<div
					class="absolute top-0 bottom-0 bg-[#2D6A4F] rounded-full transition-all duration-300"
					style="left: {previewThresholds.moistureOptimalMinPct}%; width: {Math.max(4, previewThresholds.moistureOptimalMaxPct - previewThresholds.moistureOptimalMinPct)}%;"
				></div>
				<div
					class="absolute top-0 bottom-0 right-0 bg-sky-200/70 dark:bg-sky-900/40"
					style="width: {Math.max(0, 100 - previewThresholds.moistureOptimalMaxPct)}%;"
				></div>
			</div>
			<div class="flex justify-between text-[11px] text-[#526058]">
				<span>{$t('badge.dry')} (&lt;{previewThresholds.moistureLowPct}%)</span>
				<span class="font-semibold text-[#1B4332]">
					{$t('badge.optimal')} ({previewThresholds.moistureOptimalMinPct}–{previewThresholds.moistureOptimalMaxPct}%)
				</span>
				<span>{$t('badge.wet')} (&gt;{previewThresholds.moistureHighPct}%)</span>
			</div>
		</div>

		<div class="flex justify-end">
			<button
				type="button"
				on:click={saveRegionProfile}
				disabled={saving}
				class="px-5 py-2.5 rounded-xl text-xs font-bold bg-[#1B4332] text-white hover:bg-[#2D6A4F] disabled:opacity-60 transition-colors"
			>
				{saving ? $t('set.saving') : $t('reg.saveBtn')}
			</button>
		</div>
	</section>
</div>
