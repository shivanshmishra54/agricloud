import { getEnvMode } from './config.js';

export const SUGARCANE_GROWTH_STAGES = [
	{
		id: 'GERMINATION',
		label: 'Germination & Emergence (0–45 days)',
		notes: 'Configurable baseline; requires local soil & cultivar validation.'
	},
	{
		id: 'TILLERING',
		label: 'Tillering / Formative Stage (45–120 days)',
		notes: 'Configurable baseline; moisture stress during tillering impacts shoot count.'
	},
	{
		id: 'GRAND_GROWTH',
		label: 'Grand Growth Phase (120–240 days)',
		notes: 'Configurable baseline; peak biomass & water demand phase.'
	},
	{
		id: 'MATURITY_RIPENING',
		label: 'Maturity & Ripening (240–360 days)',
		notes: 'Configurable baseline; reduced irrigation typically supports sucrose accumulation.'
	}
];

export function createDefaultDevices() {
	return [
		{
			deviceId: 'AGRICLOUD_ESP32_01',
			deviceName: 'ESP32 NodeMCU CP2102 Field Unit 1',
			status: 'OFFLINE',
			lastSeenAt: null,
			firmwareVersion: null,
			hardwareVerified: false,
			automationAllowed: false,
			notes: '1x ESP32 NodeMCU CP2102, 3x Soil Moisture, 1x DHT22, 1x YF-S201, 1x 5V Relay + Micro Pump'
		}
	];
}

export function createDefaultPlots() {
	return [
		{
			plotId: 'PLOT_01',
			plotName: 'Plot A — Sugarcane (Mulched)',
			plotType: 'CONTAINER_TESTBED',
			mulchingStatus: 'MULCHED',
			cropType: 'Sugarcane',
			cropGrowthStage: 'TILLERING',
			notes: 'Trash/organic mulch applied for moisture retention comparison'
		},
		{
			plotId: 'PLOT_02',
			plotName: 'Plot B — Sugarcane (Non-Mulched)',
			plotType: 'CONTAINER_TESTBED',
			mulchingStatus: 'NON_MULCHED',
			cropType: 'Sugarcane',
			cropGrowthStage: 'TILLERING',
			notes: 'Bare soil control plot without mulching'
		},
		{
			plotId: 'PLOT_03',
			plotName: 'Plot C — Unassigned / Spare Sensor',
			plotType: 'REFERENCE',
			mulchingStatus: 'UNASSIGNED',
			cropType: 'Sugarcane',
			cropGrowthStage: 'TILLERING',
			notes: 'Third soil moisture sensor slot (configurable assignment)'
		}
	];
}

export function createDefaultSensors() {
	return [
		{
			sensorId: 'SOIL_01',
			sensorType: 'SOIL_MOISTURE',
			label: 'Soil Moisture Sensor 1',
			deviceId: 'AGRICLOUD_ESP32_01',
			plotId: 'PLOT_01',
			depthCm: null,
			calibration: {
				isCalibrated: false,
				adcBits: 12,
				dryRaw: null,
				wetRaw: null,
				notes: 'Pending hardware calibration in dry air/soil and wet soil.'
			},
			status: 'OFFLINE',
			lastSeenAt: null
		},
		{
			sensorId: 'SOIL_02',
			sensorType: 'SOIL_MOISTURE',
			label: 'Soil Moisture Sensor 2',
			deviceId: 'AGRICLOUD_ESP32_01',
			plotId: 'PLOT_02',
			depthCm: null,
			calibration: {
				isCalibrated: false,
				adcBits: 12,
				dryRaw: null,
				wetRaw: null,
				notes: 'Pending hardware calibration in dry air/soil and wet soil.'
			},
			status: 'OFFLINE',
			lastSeenAt: null
		},
		{
			sensorId: 'SOIL_03',
			sensorType: 'SOIL_MOISTURE',
			label: 'Soil Moisture Sensor 3',
			deviceId: 'AGRICLOUD_ESP32_01',
			plotId: null,
			depthCm: null,
			calibration: {
				isCalibrated: false,
				adcBits: 12,
				dryRaw: null,
				wetRaw: null,
				notes: 'Pending plot assignment and calibration.'
			},
			status: 'OFFLINE',
			lastSeenAt: null
		},
		{
			sensorId: 'DHT22_01',
			sensorType: 'DHT22',
			label: 'DHT22 Temperature & Humidity',
			deviceId: 'AGRICLOUD_ESP32_01',
			plotId: null,
			depthCm: null,
			calibration: {
				isCalibrated: true,
				notes: 'Factory calibrated digital temperature & humidity sensor.'
			},
			status: 'OFFLINE',
			lastSeenAt: null
		},
		{
			sensorId: 'FLOW_01',
			sensorType: 'WATER_FLOW',
			label: 'YF-S201 Water Flow Sensor',
			deviceId: 'AGRICLOUD_ESP32_01',
			plotId: null,
			depthCm: null,
			calibration: {
				isCalibrated: false,
				pulsesPerLitre: null,
				nominalPulsesPerLitre: 450,
				notes: 'Configurable pulses-per-litre factor; requires bucket-volume calibration test.'
			},
			status: 'OFFLINE',
			lastSeenAt: null
		}
	];
}

export function createDefaultSettings() {
	return {
		_id: 'singleton',
		mode: getEnvMode(),
		pumpAutomationEnabled: false,
		pumpControlMode: 'AUTO',
		hardwareConfirmed: false,
		powerSupplyVerified: false,
		deviceOfflineTimeoutSec: 120,
		cropType: 'Sugarcane',
		cropGrowthStage: 'TILLERING',
		plantingDate: null,
		autoStageFromPlanting: true,
		maxPumpRuntimeMin: 30,
		soilType: 'LOAMY',
		sugarcaneVariety: 'CO_0238',
		farmLocation: {
			id: 'PUNE_MH',
			label: 'Pune / Baramati, Maharashtra',
			lat: 18.1516,
			lon: 74.5777
		},
		skipPumpOnRainForecast: true,
		thresholds: {
			moistureLowPct: 35,
			moistureOptimalMinPct: 45,
			moistureOptimalMaxPct: 75,
			moistureHighPct: 85,
			rawDryThreshold: 2600,
			rawWetThreshold: 1200,
			tempHighC: 38,
			tempLowC: 12,
			humidityLowPct: 30,
			humidityHighPct: 90,
			flowMaxLpm: 15,
			calibrated: false,
			requiresAgronomicValidation: true
		},
		// Legacy compatibility keys preserved for older clients
		threshold: 2600,
		systemStatus: 0,
		selectedPlant: null,
		updatedAt: new Date().toISOString()
	};
}
