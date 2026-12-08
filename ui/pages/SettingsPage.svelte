<script>
	import { Badge, Input, Select, Label } from 'flowbite-svelte';
	import { agriStore } from '$ui/stores/agricloud.js';
	import { t } from '$ui/stores/preferences.js';
	import { formatTimestamp, getActiveSoilConfigs } from '$ui/utils/formatters.js';

	let saving = false;
	let feedback = '';
	let errorMsg = '';
	let showAdvanced = false;

	let initialized = false;
	let localSettings = null;
	let localSensors = [];

	$: if ($agriStore.settings && !initialized) {
		syncFromStore($agriStore);
	}

	function syncFromStore(s) {
		localSettings = JSON.parse(JSON.stringify(s.settings));
		if (!localSettings.maxPumpRuntimeMin) localSettings.maxPumpRuntimeMin = 30;
		localSensors = JSON.parse(JSON.stringify(s.sensors || []));
		initialized = true;
	}

	$: activeSoils = getActiveSoilConfigs(localSensors);
	$: dhtSensor = localSensors.find((s) => s.sensorType === 'DHT22') || null;
	$: primaryDevice = ($agriStore.devices || [])[0] || null;
	$: espStatus = primaryDevice?.connectivity?.status || 'OFFLINE';

	$: optMinClamped = Math.max(0, Math.min(100, Number(localSettings?.thresholds?.moistureOptimalMinPct ?? 45)));
	$: optMaxClamped = Math.max(optMinClamped, Math.min(100, Number(localSettings?.thresholds?.moistureOptimalMaxPct ?? 75)));

	async function saveSystemSettings() {
		saving = true;
		feedback = '';
		errorMsg = '';
		try {
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					cropGrowthStage: localSettings.cropGrowthStage,
					maxPumpRuntimeMin: Number(localSettings.maxPumpRuntimeMin || 30),
					deviceOfflineTimeoutSec: Number(localSettings.deviceOfflineTimeoutSec),
					thresholds: localSettings.thresholds,
					hardwareConfirmed: Boolean(localSettings.hardwareConfirmed),
					powerSupplyVerified: Boolean(localSettings.powerSupplyVerified),
					pumpAutomationEnabled: Boolean(
						localSettings.hardwareConfirmed &&
							localSettings.powerSupplyVerified &&
							localSettings.pumpAutomationEnabled
					),
					pumpControlMode: localSettings.pumpControlMode || 'AUTO'
				})
			});
			const data = await res.json();
			if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to save settings');
			feedback = $t('set.savedMsg');
			await agriStore.refresh(60, true);
			initialized = false;
		} catch (err) {
			errorMsg = err.message;
		} finally {
			saving = false;
		}
	}

	async function saveSensor(sensor) {
		saving = true;
		feedback = '';
		errorMsg = '';
		try {
			const res = await fetch('/api/sensors', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					sensorId: sensor.sensorId,
					label: sensor.label,
					calibration: sensor.calibration
				})
			});
			const data = await res.json();
			if (!res.ok || !data.ok) throw new Error(data.error || 'Failed to update sensor');
			feedback = `${$t('common.calibrated')}: ${sensor.sensorId}`;
			await agriStore.refresh(60, true);
			initialized = false;
		} catch (err) {
			errorMsg = err.message;
		} finally {
			saving = false;
		}
	}
</script>

<svelte:head>
	<title>{$t('set.title')} — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<!-- Clean Farmer Header -->
	<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-[#1F2924]">{$t('set.title')}</h1>
			<p class="text-sm text-[#526058] mt-1">
				{$t('set.subtitle')}
			</p>
		</div>
		<button
			type="button"
			on:click={() => syncFromStore($agriStore)}
			class="self-start px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#D8E2DC] bg-white text-[#1F2924] hover:bg-[#F3EFE6] transition-colors shrink-0"
		>
			{$t('set.reload')}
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

	{#if localSettings}
		<!-- 1. MAIN FARMER SETTINGS GRID: Crop + Moisture Range (Left) & Pump Permission + Quick Status (Right) -->
		<div class="grid grid-cols-1 lg:grid-cols-12 gap-5">
			<!-- Left 7 cols: Sugarcane Stage & Visual Soil Moisture Limits -->
			<section class="lg:col-span-7 cane-surface rounded-2xl p-5 sm:p-6 space-y-5">
				<div class="flex flex-wrap items-center justify-between gap-2">
					<h2 class="text-lg font-bold text-[#1F2924]">{$t('set.stageThresholds')}</h2>
					<a
						href="/region"
						class="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#E8F3EC] text-[#1B4332] border border-[#C3DBC9] hover:bg-[#d7ebdf] transition-colors"
					>
						{$t('nav.region')}
					</a>
				</div>

				<div>
					<Label class="text-xs mb-1.5 font-semibold text-[#1F2924]">{$t('set.growthStage')}</Label>
					<Select bind:value={localSettings.cropGrowthStage} size="sm">
						{#each $agriStore.growthStages || [] as stage}
							<option value={stage.id}>{stage.label}</option>
						{/each}
					</Select>
				</div>

				<!-- Visual Soil Moisture Target Band Preview -->
				<div class="rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC] space-y-2.5">
					<div class="flex items-center justify-between text-xs">
						<span class="font-semibold text-[#1F2924]">{$t('set.targetPreview')}</span>
						<span class="font-bold text-[#2D6A4F]">{optMinClamped}% – {optMaxClamped}%</span>
					</div>
					<div class="relative h-3.5 w-full rounded-full bg-amber-100 dark:bg-[#2a2112] overflow-hidden">
						<div
							class="absolute top-0 bottom-0 bg-[#2D6A4F] rounded-full transition-all duration-300"
							style="left: {optMinClamped}%; width: {Math.max(4, optMaxClamped - optMinClamped)}%;"
						></div>
						<div
							class="absolute top-0 bottom-0 right-0 bg-sky-200/70 dark:bg-sky-900/40"
							style="width: {Math.max(0, 100 - optMaxClamped)}%;"
						></div>
					</div>
					<div class="flex justify-between text-[11px] text-[#526058]">
						<span>{$t('badge.dry')} (&lt;{optMinClamped}%)</span>
						<span class="font-semibold text-[#1B4332]">{$t('badge.optimal')} ({optMinClamped}–{optMaxClamped}%)</span>
						<span>{$t('badge.wet')} (&gt;{optMaxClamped}%)</span>
					</div>
				</div>

				<!-- Clean 4 Numeric Inputs -->
				<div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
					<div>
						<Label class="text-xs mb-1 text-[#526058]">{$t('set.optMin')}</Label>
						<Input type="number" min="0" max="100" size="sm" bind:value={localSettings.thresholds.moistureOptimalMinPct} />
					</div>
					<div>
						<Label class="text-xs mb-1 text-[#526058]">{$t('set.optMax')}</Label>
						<Input type="number" min="0" max="100" size="sm" bind:value={localSettings.thresholds.moistureOptimalMaxPct} />
					</div>
					<div>
						<Label class="text-xs mb-1 text-[#526058]">{$t('set.lowAlert')}</Label>
						<Input type="number" min="0" max="100" size="sm" bind:value={localSettings.thresholds.moistureLowPct} />
					</div>
					<div>
						<Label class="text-xs mb-1 text-[#526058]">{$t('set.highAlert')}</Label>
						<Input type="number" min="0" max="100" size="sm" bind:value={localSettings.thresholds.moistureHighPct} />
					</div>
				</div>
			</section>

			<!-- Right 5 cols: Simple Pump Safety Permissions + Save + Quick Summary -->
			<div class="lg:col-span-5 space-y-5">
				<section class="cane-surface rounded-2xl p-5 sm:p-6 space-y-4">
					<h2 class="text-lg font-bold text-[#1F2924]">{$t('set.safetyLock')}</h2>

					<div class="space-y-3 rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC]">
						<label class="flex items-start gap-2.5 text-xs text-[#1F2924] cursor-pointer">
							<input
								type="checkbox"
								class="mt-0.5 rounded border-[#C3DBC9] text-[#2D6A4F]"
								bind:checked={localSettings.hardwareConfirmed}
								on:change={() => {
									if (!localSettings.hardwareConfirmed) localSettings.pumpAutomationEnabled = false;
								}}
							/>
							<span>{$t('set.chkWiring')}</span>
						</label>
						<label class="flex items-start gap-2.5 text-xs text-[#1F2924] cursor-pointer">
							<input
								type="checkbox"
								class="mt-0.5 rounded border-[#C3DBC9] text-[#2D6A4F]"
								bind:checked={localSettings.powerSupplyVerified}
								on:change={() => {
									if (!localSettings.powerSupplyVerified) localSettings.pumpAutomationEnabled = false;
								}}
							/>
							<span>{$t('set.chkPower')}</span>
						</label>
						<label class="flex items-start gap-2.5 text-xs text-[#1F2924] cursor-pointer">
							<input
								type="checkbox"
								class="mt-0.5 rounded border-[#C3DBC9] text-[#2D6A4F]"
								disabled={!localSettings.hardwareConfirmed || !localSettings.powerSupplyVerified}
								bind:checked={localSettings.pumpAutomationEnabled}
							/>
							<span class={!localSettings.hardwareConfirmed || !localSettings.powerSupplyVerified ? 'opacity-50' : 'font-semibold'}>
								{$t('set.chkEnable')}
							</span>
						</label>
						<div class="pt-2 border-t border-[#E4EAE3]">
							<Label class="text-xs mb-1 text-[#526058]">{$t('set.maxRunLabel')}</Label>
							<Input type="number" min="5" max="240" size="sm" bind:value={localSettings.maxPumpRuntimeMin} />
						</div>
					</div>

					<button
						type="button"
						on:click={saveSystemSettings}
						disabled={saving}
						class="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-[#1B4332] text-white hover:bg-[#2D6A4F] disabled:opacity-60 transition-colors"
					>
						{saving ? $t('set.saving') : $t('set.saveSystem')}
					</button>
				</section>

				<!-- Clean Farmer Field Summary -->
				<section class="cane-surface rounded-2xl p-5 space-y-2.5 text-xs text-[#526058]">
					<h2 class="text-base font-bold text-[#1F2924]">{$t('set.sysSummary')}</h2>
					<div class="flex justify-between py-1.5 border-b border-[#E4EAE3]">
						<span>{$t('set.modeLabel')}</span>
						<strong class="text-[#1F2924]">
							{$agriStore.mode === 'MOCK' ? $t('header.demoMode') : $t('header.live')}
						</strong>
					</div>
					<div class="flex justify-between py-1.5 border-b border-[#E4EAE3]">
						<span>{$t('set.stationLabel')}</span>
						<strong class="text-[#1F2924]">
							{espStatus === 'ONLINE' ? $t('badge.online') : espStatus === 'MOCK_SIMULATED' ? $t('badge.demo') : $t('badge.offline')}
						</strong>
					</div>
					<div class="flex justify-between py-1.5 border-b border-[#E4EAE3]">
						<span>{$t('set.sensorsReady')}</span>
						<strong class="text-[#1F2924]">{activeSoils.length}</strong>
					</div>
					<div class="flex justify-between py-1.5">
						<span>{$t('set.pumpToday')}</span>
						<strong class="text-[#1F2924]">
							{$agriStore.pumpRuntime?.runtimeTodayMin ?? 0} {$t('set.minUnit')}
						</strong>
					</div>
				</section>
			</div>
		</div>

		<!-- 2. COLLAPSIBLE ADVANCED HARDWARE & CALIBRATION (Hidden by default so farmers stay safe!) -->
		<section class="cane-surface rounded-2xl p-4 sm:p-5">
			<div class="flex flex-wrap items-center justify-between gap-3">
				<div>
					<h2 class="text-sm font-bold text-[#1F2924]">{$t('set.advSection')}</h2>
					<p class="text-xs text-[#526058] mt-0.5">{$t('set.advSub')}</p>
				</div>
				<button
					type="button"
					on:click={() => (showAdvanced = !showAdvanced)}
					class="px-3.5 py-2 rounded-xl text-xs font-semibold border border-[#D8E2DC] bg-[#FAF8F3] text-[#1F2924] hover:bg-[#F3EFE6] transition-colors shrink-0"
				>
					{showAdvanced ? $t('set.hideAdv') : $t('set.showAdv')}
				</button>
			</div>

			{#if showAdvanced}
				<div class="mt-5 pt-5 border-t border-[#E4EAE3] space-y-5">
					<!-- Raw ADC & Timeout Controls -->
					<div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5 rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC]">
						<div>
							<Label class="text-xs mb-1">Uncalibrated Dry Raw ADC</Label>
							<Input type="number" size="sm" bind:value={localSettings.thresholds.rawDryThreshold} />
						</div>
						<div>
							<Label class="text-xs mb-1">Uncalibrated Wet Raw ADC</Label>
							<Input type="number" size="sm" bind:value={localSettings.thresholds.rawWetThreshold} />
						</div>
						<div>
							<Label class="text-xs mb-1">ESP32 Offline Timeout (seconds)</Label>
							<Input type="number" size="sm" bind:value={localSettings.deviceOfflineTimeoutSec} />
						</div>
						<div class="sm:col-span-3">
							<button
								type="button"
								on:click={saveSystemSettings}
								disabled={saving}
								class="px-4 py-2 rounded-xl text-xs font-semibold bg-[#2D6A4F] text-white hover:bg-[#1B4332] disabled:opacity-60 transition-colors"
							>
								{saving ? $t('set.saving') : $t('set.saveSystem')}
							</button>
						</div>
					</div>

					<!-- Soil Probe Calibration Cards -->
					<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
						{#each activeSoils as sensor, idx}
							<div class="rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC] space-y-3.5">
								<div class="flex items-center justify-between">
									<div>
										<h3 class="text-sm font-bold text-[#1F2924]">Soil Sensor {idx + 1} Calibration</h3>
										<p class="text-xs text-[#526058]">Probe ID: {sensor.sensorId}</p>
									</div>
									<Badge color={sensor.calibration?.isCalibrated ? 'green' : 'yellow'}>
										{sensor.calibration?.isCalibrated ? 'Calibrated' : 'Uncalibrated'}
									</Badge>
								</div>

								<div class="grid grid-cols-2 gap-3">
									<div>
										<Label class="text-xs mb-1">Dry Reference (Raw ADC)</Label>
										<Input
											type="number"
											size="sm"
											bind:value={sensor.calibration.dryRaw}
											placeholder="e.g. 4095"
										/>
									</div>
									<div>
										<Label class="text-xs mb-1">Wet Reference (Raw ADC)</Label>
										<Input
											type="number"
											size="sm"
											bind:value={sensor.calibration.wetRaw}
											placeholder="e.g. 1872"
										/>
									</div>
								</div>

								<label class="flex items-center gap-2 text-xs text-[#1F2924] cursor-pointer">
									<input
										type="checkbox"
										bind:checked={sensor.calibration.isCalibrated}
										class="rounded text-[#1B4332]"
									/>
									<span>Mark {sensor.sensorId} calibration endpoints as verified</span>
								</label>

								<button
									type="button"
									on:click={() => saveSensor(sensor)}
									disabled={saving}
									class="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1B4332] text-white hover:bg-[#2D6A4F] disabled:opacity-60 transition-colors"
								>
									{saving ? $t('set.saving') : `Save ${sensor.sensorId} Calibration`}
								</button>
							</div>
						{/each}
					</div>

					<!-- Server & Registered Controller Technical Tables -->
					<div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
						<div class="rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC] space-y-2 text-xs text-[#526058]">
							<h3 class="text-sm font-bold text-[#1F2924]">{$t('set.cloudConn')}</h3>
							<div class="flex justify-between py-1 border-b border-[#E4EAE3]">
								<span>Storage Backend</span>
								<strong class="text-[#1F2924]">{$agriStore.storage?.activeBackend || '—'}</strong>
							</div>
							<div class="flex justify-between py-1 border-b border-[#E4EAE3]">
								<span>MongoDB Atlas Connected</span>
								<strong class="text-[#1F2924]">{$agriStore.storage?.mongodb?.connected ? 'Yes' : 'No'}</strong>
							</div>
							{#if dhtSensor}
								<div class="flex justify-between py-1 border-b border-[#E4EAE3]">
									<span>DHT22 Sensor Status</span>
									<strong class="text-[#1F2924]">{dhtSensor.status}</strong>
								</div>
							{/if}
							<div class="pt-1">
								<span>Telemetry Endpoint:</span>
								<code class="ml-1 px-1.5 py-0.5 rounded bg-[#F3EFE6] font-mono text-[#1F2924]">POST /api/telemetry</code>
							</div>
						</div>

						<div class="rounded-xl p-4 bg-[#FAF8F3] border border-[#D8E2DC] space-y-2">
							<h3 class="text-sm font-bold text-[#1F2924]">{$t('set.devices')}</h3>
							<div class="overflow-x-auto">
								<table class="w-full text-xs text-left">
									<thead class="text-[#526058] uppercase border-b border-[#D8E2DC]">
										<tr>
											<th class="py-1.5 pr-3">Device ID</th>
											<th class="py-1.5 pr-3">Status</th>
											<th class="py-1.5">Last Seen</th>
										</tr>
									</thead>
									<tbody class="divide-y divide-[#E4EAE3]">
										{#each $agriStore.devices || [] as dev}
											<tr>
												<td class="py-2 pr-3 font-mono font-semibold text-[#1F2924]">{dev.deviceId}</td>
												<td class="py-2 pr-3">
													<Badge color={dev.connectivity?.online ? 'green' : dev.connectivity?.status === 'MOCK_SIMULATED' ? 'yellow' : 'red'}>
														{dev.connectivity?.status || dev.status}
													</Badge>
												</td>
												<td class="py-2">{formatTimestamp(dev.lastSeenAt)}</td>
											</tr>
										{/each}
									</tbody>
								</table>
							</div>
						</div>
					</div>
				</div>
			{/if}
		</section>
	{/if}
</div>
