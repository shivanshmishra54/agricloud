# AgriCloud — Hardware-to-Software IoT Integration Contract

This document defines the communication contract between the **ESP32 NodeMCU CP2102** firmware (Team Member 1 — Hardware Engineer) and the **AgriCloud** backend platform (Team Member 2 — Software Engineer).

---

## 1. Hardware Scope Supported

This contract is tailored strictly to the currently available hardware:
- **1× ESP32 NodeMCU CP2102** (Wi-Fi MCU, 12-bit ADC `0–4095`)
- **3× Soil Moisture Sensor Modules** (sensor count is configurable in payload array; do not assume 4 sensors)
- **1× DHT22 Temperature & Humidity Sensor**
- **1× YF-S201 Water Flow Sensor**
- **1× 5V Relay Module + Micro Submersible Water Pump** (monitoring only; automation disabled until electrical & power-supply safety is verified)

> **Safety Notice:** The 9V battery has **not** been verified as safe/sufficient for powering the submersible pump. Keep relay automation disabled in firmware and backend until electrical compatibility is confirmed.

---

## 2. Endpoint & Transport

- **Protocol:** HTTP / HTTPS (JSON over REST)
- **Primary Telemetry Endpoint:** `POST /api/telemetry`
- **Health Check Endpoint:** `GET /api/health`
- **Device Control / Config Poll Endpoint:** `GET /api/devices/AGRICLOUD_ESP32_01/config`
- **Legacy Compatibility Endpoint:** `POST /api/update` (preserved for older single-sensor payloads; new ESP32 firmware should use `POST /api/telemetry`)

### Required HTTP Headers

| Header | Required | Value | Notes |
|---|---|---|---|
| `Content-Type` | Yes | `application/json` | UTF-8 JSON body |
| `x-device-token` | When `DEVICE_API_KEY` is set | `<DEVICE_API_KEY>` | May also be passed as `Authorization: Bearer <DEVICE_API_KEY>` |

---

## 3. Request Payload Schema (`POST /api/telemetry`)

### Example Request Payload (Not Real Sensor Data)

```json
{
  "deviceId": "AGRICLOUD_ESP32_01",
  "firmwareVersion": "1.0.0",
  "timestamp": "2026-12-06T12:00:00Z",
  "dataSource": "LIVE",
  "soilSensors": [
    {
      "sensorId": "SOIL_01",
      "rawValue": 1850,
      "moisturePercentage": null,
      "plotId": "PLOT_01",
      "depthCm": null
    },
    {
      "sensorId": "SOIL_02",
      "rawValue": 1920,
      "moisturePercentage": null,
      "plotId": "PLOT_02",
      "depthCm": null
    },
    {
      "sensorId": "SOIL_03",
      "rawValue": 1780,
      "moisturePercentage": null,
      "plotId": null,
      "depthCm": null
    }
  ],
  "environment": {
    "temperatureC": 29.4,
    "humidityPercentage": 62.5
  },
  "waterFlow": {
    "pulseCount": 0,
    "flowRate": 0.0,
    "totalLitres": 0.0
  },
  "pump": {
    "status": "OFF"
  }
}
```

### Field Specifications & Validation Rules

| Field | Type | Required | Constraints / Notes |
|---|---|---|---|
| `deviceId` | `string` | Yes | Non-empty alphanumeric/underscore/hyphen ID (max 64 chars), e.g., `"AGRICLOUD_ESP32_01"`. |
| `firmwareVersion` | `string \| null` | No | Optional semantic version string, e.g., `"1.0.0"`. |
| `timestamp` | `string \| null` | No | ISO-8601 UTC timestamp (`YYYY-MM-DDTHH:mm:ssZ`). If omitted or invalid/un-synced (before 2024), the server records arrival time and flags `timestampSource: "SERVER"`. |
| `dataSource` | `"LIVE" \| "MOCK"` | No | Defaults to `"LIVE"` for `/api/telemetry`. Rejects unknown values. |
| `soilSensors` | `Array<SoilSensor>` | Yes | Configurable length (`1` to `8`). Currently 3 sensors (`SOIL_01`, `SOIL_02`, `SOIL_03`). |
| `soilSensors[].sensorId` | `string` | Yes | Unique sensor ID, e.g., `"SOIL_01"`. |
| `soilSensors[].rawValue` | `number \| null` | Yes (or `%`) | Raw ADC reading (`0` to `4095` for ESP32 12-bit ADC). Stored independently even before calibration. |
| `soilSensors[].moisturePercentage` | `number \| null` | No | `0` to `100` if calibrated on-device; if `null`, backend computes `%` only when calibration (`dryRaw`, `wetRaw`) is configured for that sensor. |
| `soilSensors[].plotId` | `string \| null` | No | Optional plot ID (`"PLOT_01"`, `"PLOT_02"`, etc.). If `null`, backend falls back to configured sensor-to-plot mapping. |
| `soilSensors[].depthCm` | `number \| null` | No | Optional installation depth in cm (`0`–`200`). |
| `environment.temperatureC` | `number \| null` | No | DHT22 temperature in °C (`-40` to `80`). `null` if sensor disconnected/NaN. |
| `environment.humidityPercentage` | `number \| null` | No | DHT22 relative humidity (`0` to `100`). `null` if sensor disconnected/NaN. |
| `waterFlow.pulseCount` | `number \| null` | No | Non-negative integer pulse count from YF-S201. |
| `waterFlow.flowRate` | `number \| null` | No | Flow rate in L/min (`>= 0`). If `null` and `pulseCount` + `intervalSec` + `pulsesPerLitre` calibration are present, backend can estimate or leave `null` until calibrated. |
| `waterFlow.totalLitres` | `number \| null` | No | Cumulative volume in litres (`>= 0`). |
| `pump.status` | `"ON" \| "OFF" \| "UNKNOWN"` | No | Defaults to `"UNKNOWN"` if omitted. Also accepts `1`/`0` normalized to `"ON"`/`"OFF"`. |

---

## 4. Calibration & Sensor Mapping Guidelines

1. **Soil Moisture Sensors (Raw vs. Calibrated):**
   - Because sensors are not yet calibrated in field soil, ESP32 firmware should always transmit `rawValue` (`analogRead(pin)` on ESP32 12-bit ADC: `0–4095`) and set `moisturePercentage: null` until dry/wet calibration points are measured.
   - Once the hardware engineer records `dryRaw` (in dry air/soil) and `wetRaw` (in saturated soil/water) per sensor, configure them in **AgriCloud → Settings → Sensor Calibration**. The backend will automatically compute:
     $$\text{moisture\%} = \text{clamp}\left(\frac{\text{dryRaw} - \text{rawValue}}{\text{dryRaw} - \text{wetRaw}} \times 100,\; 0,\; 100\right)$$
2. **YF-S201 Water Flow Sensor:**
   - Do **not** hardcode an unverified pulses-per-litre constant in backend logic.
   - `pulsesPerLitre` is stored as a configurable calibration parameter per flow sensor (default placeholder `null` or documented nominal datasheet reference `450` pulses/L marked as `unverified` until bucket-volume tested).
3. **Sensor-to-Plot Mapping:**
   - Default mapping supports 3 sensors:
     - `SOIL_01` → `PLOT_01` (Sugarcane — Mulched)
     - `SOIL_02` → `PLOT_02` (Sugarcane — Non-Mulched)
     - `SOIL_03` → `UNASSIGNED` (Backup / Reference / Spare plot)
   - Reassignable at any time in **Settings** without firmware changes.

---

## 5. Response Formats

### Success Response (`201 Created`)

```json
{
  "ok": true,
  "readingId": "rdg_1796558400000_a1b2c3",
  "deviceId": "AGRICLOUD_ESP32_01",
  "dataSource": "LIVE",
  "receivedAt": "2026-12-06T12:00:01.124Z",
  "alertsTriggered": 0,
  "control": {
    "pumpAutomationEnabled": false,
    "recommendedPumpState": "OFF",
    "reason": "Pump automation locked pending hardware safety confirmation."
  }
}
```

### Error Responses

| HTTP Status | Meaning | Example Body |
|---|---|---|
| `400 Bad Request` | Invalid JSON or failed schema validation | `{ "ok": false, "error": "Validation failed", "details": ["soilSensors[0].rawValue must be between 0 and 4095"] }` |
| `401 Unauthorized` | Missing or invalid `x-device-token` | `{ "ok": false, "error": "Unauthorized device token" }` |
| `500 Internal Server Error` | Unexpected server/database error | `{ "ok": false, "error": "Failed to persist telemetry" }` |

---

## 6. ESP32 Timestamp & Retry Recommendations

- **NTP Sync:** ESP32 should sync UTC time via `configTime(0, 0, "pool.ntp.org")` and format timestamps in ISO-8601 (`YYYY-MM-DDTHH:mm:ssZ`). If NTP has not synced yet, send `"timestamp": null` so the server applies its UTC clock.
- **Retry Policy:** On HTTP 5xx or network timeout, wait with exponential backoff (e.g., 5s, 15s, 30s) before retrying. Do not retry 400/401 errors without fixing payload/token.
- **Polling Interval:** Recommended telemetry interval is **15–60 seconds** for live lab testing and **5–15 minutes** for field deployment.
