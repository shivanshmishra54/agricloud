<script>
	import { Card, Button, Badge, Input, Select, Label } from 'flowbite-svelte';
	import { agriStore } from '$lib/stores/agricloud.js';
	import { formatTimestamp, getActiveSoilConfigs } from '$lib/utils/formatters.js';

	let saving = false;
	let feedback = '';
	let errorMsg = '';

	let initialized = false;
	let localSettings = null;
	let localSensors = [];

	$: if ($agriStore.settings && !initialized) {
		syncFromStore($agriStore);
	}

	function syncFromStore(s) {
		localSettings = JSON.parse(JSON.stringify(s.settings));
		localSensors = JSON.parse(JSON.stringify(s.sensors || []));
		initialized = true;
	}

	$: activeSoils = getActiveSoilConfigs(localSensors);
	$: dhtSensor = localSensors.find((s) => s.sensorType === 'DHT22') || null;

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
			feedback = 'Sugarcane settings, thresholds, and pump safety config saved.';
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
			feedback = `Saved calibration settings for ${sensor.sensorId}.`;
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
	<title>Settings & Calibration — AgriCloud</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
		<div>
			<h1 class="text-2xl font-bold text-[#1F2924]">Settings & Calibration</h1>
			<p class="text-sm text-[#526058] mt-1">
				Configure sugarcane growth stage, moisture thresholds, and calibration endpoints for SOIL_01 and SOIL_02.
			</p>
		</div>
		<Button size="xs" color="light" on:click={() => syncFromStore($agriStore)}>
			Reload Current Config
		</Button>
	</div>

	{#if feedback}
		<div class="p-3 rounded-xl bg-[#E8F3EC] border border-[#C3DBC9] text-xs text-[#1B4332]">
			{feedback}
		</div>
	{/if}
	{#if errorMsg}
		<div class="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900">
			{errorMsg}
		</div>
	{/if}

	{#if localSettings}
		<!-- 1. Sugarcane Growth Stage, Thresholds & Cloud Status -->
		<div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
			<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white space-y-4">
				<h2 class="text-lg font-bold text-[#1F2924]">Sugarcane Stage & Thresholds</h2>
				<p class="text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200">
					Thresholds are configurable starting baselines and require local soil calibration and agronomic validation.
				</p>

				<div>
					<Label class="text-xs mb-1">Sugarcane Growth Stage</Label>
					<Select bind:value={localSettings.cropGrowthStage} size="sm">
						{#each $agriStore.growthStages || [] as stage}
							<option value={stage.id}>{stage.label}</option>
						{/each}
					</Select>
				</div>

				<div class="grid grid-cols-2 gap-3">
					<div>
						<Label class="text-xs mb-1">Low Moisture Alert (%)</Label>
						<Input type="number" size="sm" bind:value={localSettings.thresholds.moistureLowPct} />
					</div>
					<div>
						<Label class="text-xs mb-1">High Moisture Alert (%)</Label>
						<Input type="number" size="sm" bind:value={localSettings.thresholds.moistureHighPct} />
					</div>
					<div>
						<Label class="text-xs mb-1">Optimal Min (%)</Label>
						<Input type="number" size="sm" bind:value={localSettings.thresholds.moistureOptimalMinPct} />
					</div>
					<div>
						<Label class="text-xs mb-1">Optimal Max (%)</Label>
						<Input type="number" size="sm" bind:value={localSettings.thresholds.moistureOptimalMaxPct} />
					</div>
					<div>
						<Label class="text-xs mb-1">Uncalibrated Dry Raw ADC</Label>
						<Input type="number" size="sm" bind:value={localSettings.thresholds.rawDryThreshold} />
					</div>
					<div>
						<Label class="text-xs mb-1">Uncalibrated Wet Raw ADC</Label>
						<Input type="number" size="sm" bind:value={localSettings.thresholds.rawWetThreshold} />
					</div>
					<div class="col-span-2">
						<Label class="text-xs mb-1">ESP32 Offline Timeout (seconds)</Label>
						<Input type="number" size="sm" bind:value={localSettings.deviceOfflineTimeoutSec} />
					</div>
				</div>

				<div class="p-3 rounded-xl bg-[#FAF8F3] border border-[#D8E2DC] space-y-2.5">
					<p class="text-xs font-bold uppercase tracking-wider text-[#1B4332]">Relay &amp; Pump Safety Lock</p>
					<label class="flex items-start gap-2 text-xs text-[#1F2924] cursor-pointer">
						<input
							type="checkbox"
							class="mt-0.5 rounded border-[#C3DBC9] text-[#2D6A4F]"
							bind:checked={localSettings.hardwareConfirmed}
							on:change={() => {
								if (!localSettings.hardwareConfirmed) localSettings.pumpAutomationEnabled = false;
							}}
						/>
						<span>Relay hardware wired &amp; bench-tested safely (GPIO 26, Active-LOW)</span>
					</label>
					<label class="flex items-start gap-2 text-xs text-[#1F2924] cursor-pointer">
						<input
							type="checkbox"
							class="mt-0.5 rounded border-[#C3DBC9] text-[#2D6A4F]"
							bind:checked={localSettings.powerSupplyVerified}
							on:change={() => {
								if (!localSettings.powerSupplyVerified) localSettings.pumpAutomationEnabled = false;
							}}
						/>
						<span>Pump power supply verified separately (NO/COM isolated circuit)</span>
					</label>
					<label class="flex items-start gap-2 text-xs text-[#1F2924] cursor-pointer">
						<input
							type="checkbox"
							class="mt-0.5 rounded border-[#C3DBC9] text-[#2D6A4F]"
							disabled={!localSettings.hardwareConfirmed || !localSettings.powerSupplyVerified}
							bind:checked={localSettings.pumpAutomationEnabled}
						/>
						<span class={!localSettings.hardwareConfirmed || !localSettings.powerSupplyVerified ? 'opacity-50' : ''}>
							Enable Cloud Auto &amp; Manual Pump Control
						</span>
					</label>
				</div>

				<Button color="green" size="sm" on:click={saveSystemSettings} disabled={saving}>
					{saving ? 'Saving...' : 'Save Thresholds & Safety Config'}
				</Button>
			</Card>

			<!-- Dual Soil Sensor Calibration & Cloud Status -->
			<div class="space-y-5">
				{#each activeSoils as sensor, idx}
					<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white space-y-3.5">
						<div class="flex items-center justify-between">
							<div>
								<h2 class="text-lg font-bold text-[#1F2924]">Soil Sensor {idx + 1} Calibration</h2>
								<p class="text-xs text-[#526058]">Active probe: {sensor.sensorId}</p>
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

						<Button color="green" size="sm" on:click={() => saveSensor(sensor)} disabled={saving}>
							{saving ? 'Saving...' : `Save ${sensor.sensorId} Calibration`}
						</Button>
					</Card>
				{/each}

				<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white space-y-2.5 text-xs text-[#526058]">
					<h2 class="text-base font-bold text-[#1F2924]">Cloud & API Connectivity</h2>
					<div class="flex justify-between py-1 border-b border-[#E4EAE3]">
						<span>Operating Mode</span>
						<strong class="text-[#1F2924]">{$agriStore.mode}</strong>
					</div>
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
				</Card>
			</div>
		</div>

		<!-- 2. Registered ESP32 Devices -->
		<Card class="min-w-full border border-[#D8E2DC] shadow-sm bg-white">
			<h2 class="text-lg font-bold text-[#1F2924] mb-3">Registered ESP32 Controller</h2>
			<div class="overflow-x-auto">
				<table class="w-full text-xs text-left">
					<thead class="text-[#526058] uppercase border-b border-[#D8E2DC]">
						<tr>
							<th class="py-2 pr-3">Device ID</th>
							<th class="py-2 pr-3">Name</th>
							<th class="py-2 pr-3">Firmware</th>
							<th class="py-2 pr-3">Status</th>
							<th class="py-2">Last Seen</th>
						</tr>
					</thead>
					<tbody class="divide-y divide-[#E4EAE3]">
						{#each $agriStore.devices || [] as dev}
							<tr>
								<td class="py-2.5 pr-3 font-mono font-semibold text-[#1F2924]">{dev.deviceId}</td>
								<td class="py-2.5 pr-3">{dev.deviceName}</td>
								<td class="py-2.5 pr-3">{dev.firmwareVersion || 'Unreported'}</td>
								<td class="py-2.5 pr-3">
									<Badge color={dev.connectivity?.online ? 'green' : dev.connectivity?.status === 'MOCK_SIMULATED' ? 'yellow' : 'red'}>
										{dev.connectivity?.status || dev.status}
									</Badge>
								</td>
								<td class="py-2.5">{formatTimestamp(dev.lastSeenAt)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</Card>
	{/if}
</div>
