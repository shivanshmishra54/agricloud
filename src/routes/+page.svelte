<script>
	import { Chart, Spinner } from 'flowbite-svelte';
	import { agriStore } from '$lib/stores/agricloud.js';
	import KpiCard from '$lib/components/KpiCard.svelte';
	import AnimatedNumber from '$lib/components/AnimatedNumber.svelte';
	import BotanicalAccent from '$lib/components/BotanicalAccent.svelte';
	import EmptyState from '$lib/components/EmptyState.svelte';
	import {
		formatTimestamp,
		formatShortTime,
		getActiveSoilConfigs,
		getActiveSoilReadings,
		getChartBaseOptions
	} from '$lib/utils/formatters.js';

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

	$: timeLabels = readingsAsc.map((r) => formatShortTime(r.timestamp));

	// 1. Soil Moisture Trends Chart (2 sensors: SOIL_01 & SOIL_02)
	$: hasCalibratedSeries = readingsAsc.some((r) =>
		getActiveSoilReadings(r).some(
			(s) => s.moisturePercentage !== null && s.moisturePercentage !== undefined
		)
	);
	$: soilChartOptions = {
		...getChartBaseOptions(),
		chart: { ...getChartBaseOptions().chart, type: 'line', height: 270 },
		xaxis: {
			categories: timeLabels,
			labels: { style: { colors: '#526058', fontSize: '11px' } }
		},
		yaxis: {
			min: hasCalibratedSeries ? 0 : undefined,
			max: hasCalibratedSeries ? 100 : undefined,
			title: {
				text: hasCalibratedSeries ? 'Calibrated Moisture (%)' : 'Raw ADC (0–4095)',
				style: { fontSize: '12px', color: '#526058' }
			}
		},
		colors: ['#1B4332', '#B07D3C'],
		series: [sensor1Cfg, sensor2Cfg].map((cfg, idx) => ({
			name: `Sensor ${idx + 1} (${cfg.sensorId})`,
			data: readingsAsc.map((r) => {
				const s = getActiveSoilReadings(r).find((item) => item.sensorId === cfg.sensorId);
				return hasCalibratedSeries ? (s?.moisturePercentage ?? null) : (s?.rawValue ?? null);
			})
		}))
	};

	// 2. Temperature Trends Chart
	$: tempChartOptions = {
		...getChartBaseOptions(),
		chart: { ...getChartBaseOptions().chart, type: 'area', height: 270 },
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

	// 3. Relative Humidity Trends Chart
	$: humidityChartOptions = {
		...getChartBaseOptions(),
		chart: { ...getChartBaseOptions().chart, type: 'area', height: 270 },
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
				<div class="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold tracking-wide uppercase text-[#B7E4C7] mb-2.5">
					Sugarcane Field Monitor • {state.settings?.cropGrowthStage || 'TILLERING'}
				</div>
				<h1 class="text-2xl sm:text-3xl font-bold tracking-tight text-white">
					Sugarcane Field Overview
				</h1>
				<p class="text-xs sm:text-sm text-[#D8E2DC] mt-1.5">
					Last telemetry received: <span class="font-semibold text-white">{formatTimestamp(latest?.timestamp)}</span>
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
						Refreshing...
					{:else}
						<svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
							<path stroke-linecap="round" stroke-linejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
						</svg>
						Refresh Data
					{/if}
				</button>
				<a
					href="/advisory"
					class="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#2D6A4F] text-white border border-white/20 hover:bg-[#23533D] transition-colors"
				>
					AI Advisory
				</a>
			</div>
		</div>
	</section>

	{#if state.loading}
		<div class="cane-surface rounded-2xl p-12 text-center">
			<Spinner size="8" color="green" class="mx-auto mb-3" />
			<p class="text-sm font-medium text-[#526058]">Loading sugarcane field telemetry...</p>
		</div>
	{:else}
		<!-- Core Working Hardware Cards: 2 Soil Moisture Sensors, DHT22 Temp & Humidity, ESP32 Connectivity, Relay Status -->
		<section class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
			<!-- 1. Soil Moisture Sensor 1 -->
			<KpiCard
				stagger={0}
				accent="forest"
				label="Soil Moisture Sensor 1"
				subtext={sensor1Reading
					? `Raw ADC: ${sensor1Reading.rawValue ?? 'Unavailable'}`
					: 'Waiting for SOIL_01 reading'}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0l-3-3m3 3l3-3M5 19h14" />
				</svg>
				<span
					slot="badge"
					class="px-2 py-0.5 rounded-full text-[11px] font-semibold border {sensor1Reading?.moisturePercentage !== null && sensor1Reading?.moisturePercentage !== undefined
						? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
						: 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'}"
				>
					{sensor1Reading?.moisturePercentage !== null && sensor1Reading?.moisturePercentage !== undefined
						? 'SOIL_01 • Calibrated'
						: 'SOIL_01 • Raw'}
				</span>
				<div slot="value">
					{#if sensor1Reading?.moisturePercentage !== null && sensor1Reading?.moisturePercentage !== undefined}
						<AnimatedNumber value={sensor1Reading.moisturePercentage} decimals={1} suffix="%" />
					{:else if sensor1Reading?.rawValue !== null && sensor1Reading?.rawValue !== undefined}
						<AnimatedNumber value={sensor1Reading.rawValue} decimals={0} suffix=" ADC" />
					{:else}
						<span class="text-lg text-[#526058]">Unavailable</span>
					{/if}
				</div>
			</KpiCard>

			<!-- 2. Soil Moisture Sensor 2 -->
			<KpiCard
				stagger={1}
				accent="leaf"
				label="Soil Moisture Sensor 2"
				subtext={sensor2Reading
					? `Raw ADC: ${sensor2Reading.rawValue ?? 'Unavailable'}`
					: 'Waiting for SOIL_02 reading'}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 3v12m0 0l-3-3m3 3l3-3M5 19h14" />
				</svg>
				<span
					slot="badge"
					class="px-2 py-0.5 rounded-full text-[11px] font-semibold border {sensor2Reading?.moisturePercentage !== null && sensor2Reading?.moisturePercentage !== undefined
						? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
						: 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'}"
				>
					{sensor2Reading?.moisturePercentage !== null && sensor2Reading?.moisturePercentage !== undefined
						? 'SOIL_02 • Calibrated'
						: 'SOIL_02 • Raw'}
				</span>
				<div slot="value">
					{#if sensor2Reading?.moisturePercentage !== null && sensor2Reading?.moisturePercentage !== undefined}
						<AnimatedNumber value={sensor2Reading.moisturePercentage} decimals={1} suffix="%" />
					{:else if sensor2Reading?.rawValue !== null && sensor2Reading?.rawValue !== undefined}
						<AnimatedNumber value={sensor2Reading.rawValue} decimals={0} suffix=" ADC" />
					{:else}
						<span class="text-lg text-[#526058]">Unavailable</span>
					{/if}
				</div>
			</KpiCard>

			<!-- 3. Air Temperature (DHT22) -->
			<KpiCard
				stagger={2}
				accent="warm"
				label="Air Temperature"
				subtext={latest?.timestamp ? `Updated ${formatShortTime(latest.timestamp)}` : 'Measured by DHT22'}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M14 14.76V5a2 2 0 10-4 0v9.76a4 4 0 104 0z" />
				</svg>
				<span
					slot="badge"
					class="px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]"
				>
					DHT22
				</span>
				<div slot="value">
					{#if tempC !== null && tempC !== undefined}
						<AnimatedNumber value={tempC} decimals={1} suffix=" °C" />
					{:else}
						<span class="text-lg text-[#526058]">Unavailable</span>
					{/if}
				</div>
			</KpiCard>

			<!-- 4. Relative Humidity (DHT22) -->
			<KpiCard
				stagger={3}
				accent="sky"
				label="Relative Humidity"
				subtext={latest?.timestamp ? `Updated ${formatShortTime(latest.timestamp)}` : 'Measured by DHT22'}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M12 4c-3.3 4-5.5 7-5.5 9.8a5.5 5.5 0 1011 0C17.5 11 15.3 8 12 4z" />
				</svg>
				<span
					slot="badge"
					class="px-2 py-0.5 rounded-full text-[11px] font-semibold border bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]"
				>
					DHT22
				</span>
				<div slot="value">
					{#if hasHumidityCurrent}
						<AnimatedNumber value={humidityPct} decimals={1} suffix="%" />
					{:else}
						<span class="text-lg text-[#526058]">Unavailable</span>
					{/if}
				</div>
			</KpiCard>

			<!-- 5. ESP32 Connection Status -->
			<KpiCard
				stagger={4}
				accent="neutral"
				label="ESP32 Status"
				subtext={primaryDevice
					? `${primaryDevice.deviceId} • ${formatTimestamp(primaryDevice.lastSeenAt)}`
					: 'No controller registered'}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M8.111 16.404a5.5 5.5 0 017.778 0M12 20h.01m-7.08-7.071c3.904-3.905 10.236-3.905 14.141 0M1.394 9.393c5.857-5.857 15.355-5.857 21.213 0" />
				</svg>
				<span
					slot="badge"
					class="px-2 py-0.5 rounded-full text-[11px] font-bold border {espStatus === 'ONLINE'
						? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
						: espStatus === 'MOCK_SIMULATED'
							? 'bg-amber-50 text-amber-800 border-amber-200'
							: 'bg-red-50 text-red-800 border-red-200'}"
				>
					{espStatus === 'MOCK_SIMULATED' ? 'SIMULATED' : espStatus}
				</span>
				<div slot="value">
					<span class="text-xl">{espStatus === 'MOCK_SIMULATED' ? 'SIMULATED' : espStatus}</span>
				</div>
			</KpiCard>

			<!-- 6. Relay / Pump Status -->
			<KpiCard
				stagger={5}
				accent="forest"
				label="Relay / Pump"
				subtext={pumpStatus === 'UNKNOWN'
					? 'Telemetry state unavailable'
					: 'Reported state (controls disabled)'}
			>
				<svg slot="icon" class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
					<path stroke-linecap="round" stroke-linejoin="round" d="M5.636 18.364a9 9 0 010-12.728m12.728 0a9 9 0 010 12.728M13 12a1 1 0 11-2 0 1 1 0 012 0z" />
				</svg>
				<span
					slot="badge"
					class="px-2 py-0.5 rounded-full text-[11px] font-bold border {pumpStatus === 'ON'
						? 'bg-[#E8F3EC] text-[#1B4332] border-[#C3DBC9]'
						: pumpStatus === 'OFF'
							? 'bg-[#F3EFE6] text-[#526058] border-[#D8E2DC]'
							: 'bg-amber-50 text-amber-800 border-amber-200'}"
				>
					{pumpStatus}
				</span>
				<div slot="value">
					<span class="text-xl">{pumpStatus}</span>
				</div>
			</KpiCard>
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
							<h2 class="text-base font-bold text-[#1F2924]">Soil Moisture Trends</h2>
							<p class="text-xs text-[#526058]">
								2 soil sensors: SOIL_01 &amp; SOIL_02 ({hasCalibratedSeries ? 'calibrated %' : 'raw ADC'})
							</p>
						</div>
						<a href="/soil" class="text-xs font-semibold text-[#2D6A4F] hover:text-[#1B4332]">
							Soil Details →
						</a>
					</div>
					<Chart options={soilChartOptions} />
				</div>

				<div style="--stagger: 2;" class="cane-surface animate-card-enter rounded-2xl p-5">
					<div class="flex items-center justify-between mb-3">
						<div>
							<h2 class="text-base font-bold text-[#1F2924]">Air Temperature Trend</h2>
							<p class="text-xs text-[#526058]">DHT22 sensor (°C)</p>
						</div>
						<a href="/environment" class="text-xs font-semibold text-[#2D6A4F] hover:text-[#1B4332]">
							Environment →
						</a>
					</div>
					<Chart options={tempChartOptions} />
				</div>

				<div style="--stagger: 3;" class="cane-surface animate-card-enter rounded-2xl p-5">
					<div class="flex items-center justify-between mb-3">
						<div>
							<h2 class="text-base font-bold text-[#1F2924]">Relative Humidity Trend</h2>
							<p class="text-xs text-[#526058]">DHT22 sensor (%)</p>
						</div>
						<a href="/environment" class="text-xs font-semibold text-[#2D6A4F] hover:text-[#1B4332]">
							Environment →
						</a>
					</div>
					{#if hasHumiditySeries}
						<Chart options={humidityChartOptions} />
					{:else}
						<EmptyState
							title="Humidity history unavailable"
							description="Relative humidity will plot here once the DHT22 reports humidity values."
						/>
					{/if}
				</div>
			</section>
		{/if}
	{/if}
</div>
