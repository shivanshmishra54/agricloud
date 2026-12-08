/**
 * Region-aware soil types, sugarcane varieties, locations, and dynamic moisture target presets.
 * Zero extra hardware required — tunes cloud advisory, threshold targets, and AI context.
 */

export const SOIL_TYPES = [
	{
		id: 'LOAMY',
		label: 'Loamy / Alluvial Soil (दोमट मिट्टी)',
		drainage: 'Balanced',
		lowOffset: 0,
		minOffset: 0,
		maxOffset: 0,
		highOffset: 0,
		notes: 'Balanced drainage and moisture retention; standard baseline thresholds.'
	},
	{
		id: 'BLACK_CLAY',
		label: 'Black Cotton / Clay Soil (काली / चिकनी मिट्टी)',
		drainage: 'Slow',
		lowOffset: 3,
		minOffset: 1,
		maxOffset: -3,
		highOffset: -5,
		notes: 'Holds water longer; lower upper limit prevents root-zone waterlogging.'
	},
	{
		id: 'SANDY_LOAM',
		label: 'Sandy / Light Soil (रेतीली दोमट)',
		drainage: 'Fast',
		lowOffset: 7,
		minOffset: 5,
		maxOffset: 3,
		highOffset: 3,
		notes: 'Drains quickly; triggers earlier irrigation warning to avoid dry stress.'
	}
];

export const SUGARCANE_VARIETIES = [
	{
		id: 'CO_0238',
		label: 'Co 0238 — Early High-Yield (North / UP / Punjab)',
		regionHint: 'Subtropical North India',
		vegetativeBoost: 3,
		ripeningOffset: -3,
		notes: 'High-sugar early cultivar; strong water response in tillering and grand growth.'
	},
	{
		id: 'CO_86032',
		label: 'Co 86032 — Mid-Late (Maharashtra / Karnataka / South)',
		regionHint: 'Peninsular India',
		vegetativeBoost: 2,
		ripeningOffset: -2,
		notes: 'Widely grown mid-late variety suited to black and medium soils.'
	},
	{
		id: 'CON_07072',
		label: 'CoN 07072 — Coastal & Salinity Tolerant (Gujarat)',
		regionHint: 'Western / Coastal Gujarat',
		vegetativeBoost: 1,
		ripeningOffset: -2,
		notes: 'Resilient coastal cultivar suited to warm humid belts.'
	},
	{
		id: 'COJ_88',
		label: 'CoJ 88 — Mid-Late High Sugar (Punjab)',
		regionHint: 'Punjab Belt',
		vegetativeBoost: 1,
		ripeningOffset: -2,
		notes: 'Balanced water demand with good ratoon tolerance.'
	},
	{
		id: 'RATOON_GENERAL',
		label: 'Ratoon Crop / Khodwa (पेड़ी / खोडवा)',
		regionHint: 'All Regions',
		vegetativeBoost: 4,
		ripeningOffset: -2,
		notes: 'Shallower initial root zone benefits from steadier early moisture.'
	}
];

export const FARM_LOCATIONS = [
	{ id: 'NONE', label: 'Not Selected (Hardware Telemetry Only)', state: '', lat: null, lon: null },
	{ id: 'PUNE_MH', label: 'Pune / Baramati, Maharashtra', state: 'Maharashtra', lat: 18.1516, lon: 74.5777 },
	{ id: 'KOLHAPUR_MH', label: 'Kolhapur, Maharashtra', state: 'Maharashtra', lat: 16.705, lon: 74.2433 },
	{ id: 'AHMEDNAGAR_MH', label: 'Ahilyanagar / Kopargaon, Maharashtra', state: 'Maharashtra', lat: 19.0948, lon: 74.748 },
	{ id: 'LUCKNOW_UP', label: 'Lucknow, Uttar Pradesh', state: 'Uttar Pradesh', lat: 26.8467, lon: 80.9462 },
	{ id: 'MUZAFFARNAGAR_UP', label: 'Muzaffarnagar, Uttar Pradesh', state: 'Uttar Pradesh', lat: 29.4727, lon: 77.7085 },
	{ id: 'LUDHIANA_PB', label: 'Ludhiana, Punjab', state: 'Punjab', lat: 30.901, lon: 75.8573 },
	{ id: 'SURAT_GJ', label: 'Surat / Bardoli, Gujarat', state: 'Gujarat', lat: 21.1702, lon: 72.8311 },
	{ id: 'BELAGAVI_KA', label: 'Belagavi, Karnataka', state: 'Karnataka', lat: 15.8497, lon: 74.4977 }
];

const STAGE_BASES = {
	GERMINATION: { lowPct: 45, optimalMinPct: 55, optimalMaxPct: 78, highPct: 86 },
	TILLERING: { lowPct: 38, optimalMinPct: 48, optimalMaxPct: 76, highPct: 85 },
	GRAND_GROWTH: { lowPct: 40, optimalMinPct: 50, optimalMaxPct: 78, highPct: 86 },
	MATURITY_RIPENING: { lowPct: 28, optimalMinPct: 35, optimalMaxPct: 62, highPct: 74 },
	UNKNOWN: { lowPct: 35, optimalMinPct: 45, optimalMaxPct: 75, highPct: 85 }
};

function clampPct(val, min = 15, max = 95) {
	return Math.round(Math.max(min, Math.min(max, val)));
}

export function getSoilTypeProfile(soilTypeId) {
	return SOIL_TYPES.find((s) => s.id === soilTypeId) || SOIL_TYPES[0];
}

export function getSugarcaneVarietyProfile(varietyId) {
	return SUGARCANE_VARIETIES.find((v) => v.id === varietyId) || SUGARCANE_VARIETIES[0];
}

export function resolveFarmLocation(farmLocation) {
	if (!farmLocation || typeof farmLocation !== 'object') {
		return FARM_LOCATIONS[0];
	}
	const preset = FARM_LOCATIONS.find((l) => l.id === farmLocation.id);
	if (preset && preset.id !== 'NONE') {
		return preset;
	}
	const lat = Number(farmLocation.lat);
	const lon = Number(farmLocation.lon);
	if (farmLocation.id === 'CUSTOM' && Number.isFinite(lat) && Number.isFinite(lon)) {
		return {
			id: 'CUSTOM',
			label: farmLocation.label || `GPS (${lat.toFixed(2)}, ${lon.toFixed(2)})`,
			state: farmLocation.state || '',
			lat,
			lon
		};
	}
	return FARM_LOCATIONS[0];
}

/**
 * Compute recommended soil moisture target band from Sugarcane Stage + Soil Type + Variety.
 */
export function computeRecommendedThresholds({
	cropGrowthStage = 'TILLERING',
	soilType = 'LOAMY',
	sugarcaneVariety = 'CO_0238'
} = {}) {
	const base = STAGE_BASES[cropGrowthStage] || STAGE_BASES.UNKNOWN;
	const soil = getSoilTypeProfile(soilType);
	const variety = getSugarcaneVarietyProfile(sugarcaneVariety);

	const stageBoost =
		cropGrowthStage === 'MATURITY_RIPENING'
			? variety.ripeningOffset
			: variety.vegetativeBoost;

	const moistureLowPct = clampPct(base.lowPct + soil.lowOffset + Math.round(stageBoost * 0.5), 20, 70);
	const moistureOptimalMinPct = clampPct(
		Math.max(moistureLowPct + 5, base.optimalMinPct + soil.minOffset + stageBoost),
		25,
		75
	);
	const moistureOptimalMaxPct = clampPct(
		Math.max(moistureOptimalMinPct + 12, base.optimalMaxPct + soil.maxOffset),
		45,
		90
	);
	const moistureHighPct = clampPct(
		Math.max(moistureOptimalMaxPct + 6, base.highPct + soil.highOffset),
		55,
		96
	);

	return {
		moistureLowPct,
		moistureOptimalMinPct,
		moistureOptimalMaxPct,
		moistureHighPct
	};
}

/**
 * Compute sugarcane age in days, automatic growth stage, and harvest countdown from planting date.
 */
export function computePlantingTimeline(plantingDateStr, referenceDate = new Date()) {
	if (!plantingDateStr || typeof plantingDateStr !== 'string') return null;
	const trimmed = plantingDateStr.trim();
	if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;

	const plantedMs = Date.parse(`${trimmed}T00:00:00Z`);
	if (!Number.isFinite(plantedMs)) return null;

	const refMs = referenceDate instanceof Date ? referenceDate.getTime() : Date.now();
	const rawDays = Math.floor((refMs - plantedMs) / 86400000);
	const cropAgeDays = Math.max(0, rawDays);

	let autoStageId = 'MATURITY_RIPENING';
	if (cropAgeDays <= 45) autoStageId = 'GERMINATION';
	else if (cropAgeDays <= 120) autoStageId = 'TILLERING';
	else if (cropAgeDays <= 240) autoStageId = 'GRAND_GROWTH';

	const harvestTargetDays = 330;
	const daysToHarvest = Math.max(0, harvestTargetDays - cropAgeDays);

	return {
		plantingDate: trimmed,
		cropAgeDays,
		autoStageId,
		daysToHarvest,
		harvestReady: cropAgeDays >= harvestTargetDays
	};
}
