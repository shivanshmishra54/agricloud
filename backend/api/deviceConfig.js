import { json } from '@sveltejs/kit';
import { getCorsHeaders, verifyDeviceToken } from '$backend/services/config.js';
import { getDevices, getSensors, getSettings } from '$backend/services/store.js';

export const GET = async ({ params, request }) => {
	const headers = getCorsHeaders(request);
	const auth = verifyDeviceToken(request);
	if (!auth.authorized) {
		return json({ ok: false, error: 'Unauthorized device token' }, { status: 401, headers });
	}

	const [devices, sensors, settings] = await Promise.all([
		getDevices(),
		getSensors(),
		getSettings()
	]);
	const device = devices.find((d) => d.deviceId === params.deviceId);
	if (!device) {
		return json({ ok: false, error: 'Device not found' }, { status: 404, headers });
	}

	const deviceSensors = sensors.filter((s) => s.deviceId === device.deviceId);
	const flowSensor = deviceSensors.find((s) => s.sensorType === 'WATER_FLOW');

	return json(
		{
			ok: true,
			deviceId: device.deviceId,
			mode: settings.mode,
			pumpAutomationEnabled: Boolean(
				settings.pumpAutomationEnabled &&
					settings.hardwareConfirmed &&
					settings.powerSupplyVerified
			),
			thresholds: settings.thresholds,
			flowCalibration: {
				pulsesPerLitre: flowSensor?.calibration?.pulsesPerLitre ?? null,
				isCalibrated: Boolean(flowSensor?.calibration?.isCalibrated)
			},
			sensors: deviceSensors.map((s) => ({
				sensorId: s.sensorId,
				sensorType: s.sensorType,
				plotId: s.plotId,
				depthCm: s.depthCm,
				calibration: s.calibration
			}))
		},
		{ headers }
	);
};
