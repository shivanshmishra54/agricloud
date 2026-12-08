/**
 * Alert evaluation engine for soil moisture, sensor/ESP32 connectivity,
 * unusual water flow, and pump status changes.
 */

export function evaluateTelemetryAlerts(reading, previousReading, settings) {
	const alerts = [];
	const thresholds = settings?.thresholds || {};
	const now = reading.timestamp || new Date().toISOString();
	const dataSource = reading.dataSource || 'LIVE';

	// 1. Soil moisture sensor checks
	for (const sensor of reading.soilSensors || []) {
		if (sensor.rawValue === null && sensor.moisturePercentage === null) {
			alerts.push(
				buildAlert({
					type: 'SENSOR_DISCONNECTED',
					severity: 'WARNING',
					message: `Soil sensor ${sensor.sensorId} reported null readings (disconnected or wiring issue).`,
					sensorId: sensor.sensorId,
					deviceId: reading.deviceId,
					dataSource,
					createdAt: now
				})
			);
			continue;
		}

		if (sensor.moisturePercentage !== null && sensor.moisturePercentage !== undefined) {
			if (sensor.moisturePercentage < (thresholds.moistureLowPct ?? 35)) {
				alerts.push(
					buildAlert({
						type: 'LOW_SOIL_MOISTURE',
						severity: 'CRITICAL',
						message: `Low soil moisture on ${sensor.sensorId}${sensor.plotId ? ` (${sensor.plotId})` : ''}: ${sensor.moisturePercentage}% (below ${thresholds.moistureLowPct ?? 35}% threshold).`,
						sensorId: sensor.sensorId,
						deviceId: reading.deviceId,
						dataSource,
						createdAt: now
					})
				);
			} else if (sensor.moisturePercentage > (thresholds.moistureHighPct ?? 85)) {
				alerts.push(
					buildAlert({
						type: 'EXCESSIVE_SOIL_MOISTURE',
						severity: 'WARNING',
						message: `Excessive soil moisture on ${sensor.sensorId}${sensor.plotId ? ` (${sensor.plotId})` : ''}: ${sensor.moisturePercentage}% (above ${thresholds.moistureHighPct ?? 85}% threshold).`,
						sensorId: sensor.sensorId,
						deviceId: reading.deviceId,
						dataSource,
						createdAt: now
					})
				);
			}
		} else if (sensor.rawValue !== null) {
			// Uncalibrated ADC fallback checks (for standard capacitive sensors: higher ADC = drier)
			if (sensor.rawValue > (thresholds.rawDryThreshold ?? 2600)) {
				alerts.push(
					buildAlert({
						type: 'LOW_SOIL_MOISTURE',
						severity: 'WARNING',
						message: `High dry raw ADC on ${sensor.sensorId}: ${sensor.rawValue} (above ${thresholds.rawDryThreshold ?? 2600}; calibrate sensor for exact %).`,
						sensorId: sensor.sensorId,
						deviceId: reading.deviceId,
						dataSource,
						createdAt: now
					})
				);
			} else if (sensor.rawValue < (thresholds.rawWetThreshold ?? 1200)) {
				alerts.push(
					buildAlert({
						type: 'EXCESSIVE_SOIL_MOISTURE',
						severity: 'INFO',
						message: `Low wet raw ADC on ${sensor.sensorId}: ${sensor.rawValue} (below ${thresholds.rawWetThreshold ?? 1200}; calibrate sensor for exact %).`,
						sensorId: sensor.sensorId,
						deviceId: reading.deviceId,
						dataSource,
						createdAt: now
					})
				);
			}
		}
	}

	// 2. DHT22 disconnection check
	if (
		reading.environment?.temperatureC === null &&
		reading.environment?.humidityPercentage === null
	) {
		alerts.push(
			buildAlert({
				type: 'SENSOR_DISCONNECTED',
				severity: 'WARNING',
				message: 'DHT22 sensor reported null temperature and humidity.',
				sensorId: 'DHT22_01',
				deviceId: reading.deviceId,
				dataSource,
				createdAt: now
			})
		);
	}

	// 3. Unusual water flow checks
	const flowRate = reading.waterFlow?.flowRate;
	const pumpStatus = reading.pump?.status || 'UNKNOWN';
	if (flowRate !== null && flowRate !== undefined) {
		if (flowRate > (thresholds.flowMaxLpm ?? 15)) {
			alerts.push(
				buildAlert({
					type: 'UNUSUAL_WATER_FLOW',
					severity: 'CRITICAL',
					message: `Unusually high water flow detected: ${flowRate} L/min (limit ${thresholds.flowMaxLpm ?? 15} L/min).`,
					sensorId: 'FLOW_01',
					deviceId: reading.deviceId,
					dataSource,
					createdAt: now
				})
			);
		} else if (flowRate > 0.2 && pumpStatus === 'OFF') {
			alerts.push(
				buildAlert({
					type: 'UNUSUAL_WATER_FLOW',
					severity: 'WARNING',
					message: `Water flow (${flowRate} L/min) detected while pump status is OFF — check valve/relay wiring.`,
					sensorId: 'FLOW_01',
					deviceId: reading.deviceId,
					dataSource,
					createdAt: now
				})
			);
		}
	}

	// 4. Pump status change check
	if (previousReading && previousReading.pump?.status && previousReading.pump.status !== pumpStatus) {
		alerts.push(
			buildAlert({
				type: 'PUMP_STATUS_CHANGE',
				severity: 'INFO',
				message: `Pump status changed from ${previousReading.pump.status} to ${pumpStatus}.`,
				sensorId: 'PUMP_RELAY',
				deviceId: reading.deviceId,
				dataSource,
				createdAt: now
			})
		);
	}

	return alerts;
}

export function computeDeviceConnectivity(device, timeoutSec = 120) {
	if (!device || !device.lastSeenAt) {
		return { online: false, status: 'OFFLINE', secondsSinceLastSeen: null };
	}
	const diffSec = Math.max(0, Math.round((Date.now() - new Date(device.lastSeenAt).getTime()) / 1000));
	const online = diffSec <= timeoutSec;
	return {
		online,
		status: online ? 'ONLINE' : 'OFFLINE',
		secondsSinceLastSeen: diffSec
	};
}

function buildAlert({ type, severity, message, sensorId, deviceId, dataSource, createdAt }) {
	return {
		alertId: `alt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
		type,
		severity,
		message,
		sensorId: sensorId || null,
		deviceId: deviceId || null,
		dataSource,
		acknowledged: false,
		createdAt
	};
}
