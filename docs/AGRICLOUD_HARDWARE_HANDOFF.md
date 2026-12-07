# AgriCloud Hardware Integration Handoff

Use this guide on the hardware developer's laptop / ESP32 firmware to stream real sugarcane sensor telemetry directly to AgriCloud over HTTPS. You do **not** need MongoDB credentials, Vercel login access, or the software developer's laptop.

## 1. Production Deployment Endpoints
- **Production Website URL:** `https://agricloud.vercel.app`
- **Production Telemetry Endpoint:** `https://agricloud.vercel.app/api/telemetry`
- **Production Health Check:** `https://agricloud.vercel.app/api/health`
- **HTTP Method:** `POST` (for `/api/telemetry`), `GET` (for `/api/health`)

## 2. Authentication & Required Headers
Telemetry ingestion is protected by a shared device token stored server-side on Vercel (`DEVICE_API_KEY`).

Required HTTP request headers:
```http
Content-Type: application/json
x-device-token: <YOUR_DEVICE_API_KEY>
```
*(Ask the software developer privately for the generated `DEVICE_API_KEY`; never commit it to Git or paste it in public docs.)*

## 3. Supported JSON Telemetry Payload (`SOIL_01` + `SOIL_02` + `DHT22`)
```json
{
  "deviceId": "AGRICLOUD_ESP32_01",
  "firmwareVersion": "1.0.0",
  "timestamp": "2026-12-07T12:00:00Z",
  "dataSource": "LIVE",
  "soilSensors": [
    {
      "sensorId": "SOIL_01",
      "rawValue": 1850,
      "moisturePercentage": null
    },
    {
      "sensorId": "SOIL_02",
      "rawValue": 2100,
      "moisturePercentage": null
    }
  ],
  "environment": {
    "temperatureC": 29.4,
    "humidityPercentage": 61.2
  },
  "pump": {
    "status": "UNKNOWN"
  }
}
```
### Field Notes
- **Timestamp Format:** UTC ISO-8601 (`YYYY-MM-DDTHH:mm:ssZ`). If the ESP32 does not have NTP sync yet (`year < 2024` or omitted/`null`), the backend automatically assigns server UTC time and marks `timestampSource: "SERVER_CLOCK_FALLBACK"`. Note that duplicate check uses `(deviceId, dataSource, timestamp)` when `DEVICE` timestamps match exactly.
- **`soilSensors`:** Send `SOIL_01` and `SOIL_02` with `rawValue` in `0..4095` (12-bit ESP32 ADC). Set `moisturePercentage: null` so the cloud backend computes calibrated `%` once dry/wet endpoints are calibrated in Settings (or omit calibration until verified).
- **`environment`:** DHT22 `temperatureC` (`-40..80`) and `humidityPercentage` (`0..100`). Pass `null` if a read fails rather than sending fake numbers.
- **`pump.status`:** Send `"UNKNOWN"` unless relay state is confirmed wired and read accurately, or `"ON"` / `"OFF"` if confirmed integrated.
- **Payload Size Limit:** Maximum `16 KB` (`16384` bytes).

## 4. Expected API Responses
### Success (`201 Created`)
```json
{
  "ok": true,
  "readingId": "rdg_1733486400000_ab12cd",
  "deviceId": "AGRICLOUD_ESP32_01",
  "dataSource": "LIVE",
  "receivedAt": "2026-12-06T12:00:00.120Z",
  "alertsTriggered": 0,
  "control": {
    "pumpAutomationEnabled": false,
    "recommendedPumpState": "OFF",
    "reason": "Pump automation locked pending hardware safety confirmation."
  }
}
```
### Duplicate Device Timestamp Retry (`200 OK`)
```json
{
  "ok": true,
  "duplicate": true,
  "readingId": "rdg_1733486400000_ab12cd",
  "deviceId": "AGRICLOUD_ESP32_01",
  "timestamp": "2026-12-06T12:00:00.000Z",
  "message": "Duplicate device timestamp ignored"
}
```
### Error Responses
- `401 Unauthorized`: Invalid or missing `x-device-token`.
- `400 Bad Request`: Invalid JSON or schema validation failure (`details` lists specific field errors).
- `413 Payload Too Large`: Request body exceeds `16384` bytes.
- `429 Too Many Requests`: Exceeded `60` requests/minute rate limit (`Retry-After: 60`).
- `503 Service Unavailable`: `DEVICE_API_KEY` not configured on server.

## 5. Copyable `curl` Verification Command
Ask the software developer privately for `<YOUR_DEVICE_API_KEY>`:
```bash
curl -i -X POST "https://agricloud.vercel.app/api/telemetry" \
  -H "Content-Type: application/json" \
  -H "x-device-token: <YOUR_DEVICE_API_KEY>" \
  -d '{
    "deviceId": "AGRICLOUD_ESP32_01",
    "timestamp": "2026-12-07T12:00:00Z",
    "dataSource": "LIVE",
    "soilSensors": [{ "sensorId": "SOIL_01", "rawValue": 1850, "moisturePercentage": null }],
    "environment": { "temperatureC": 29.4, "humidityPercentage": 61.2 },
    "pump": { "status": "UNKNOWN" }
  }'
```

## 6. Recommended ESP32 Firmware Behaviour
1. **Sampling Interval:** Send readings every **15–30 minutes** (or every **60 seconds** during active calibration/bench testing).
2. **TLS HTTPS Client:** Use `WiFiClientSecure` on ESP32 (`HTTPClient`) targeting `https://agricloud.vercel.app/api/telemetry`.
3. **Retries & Backoff:**
   - Retry only on network timeout or HTTP `5xx` with exponential backoff (`5s`, `15s`, `45s`, max 3 retries).
   - Do **not** retry indefinitely on `400` or `401`; log the JSON error body to Serial Monitor and check token/payload formatting.
   - If NTP fails temporarily, omit `timestamp` (or send `null`) rather than sending `1970-01-01`.
