"""
Time-series feature engineering for AgriCloud's 2 soil moisture sensors + DHT22 + relay.

Strictly causal (backward-looking) windows to eliminate target leakage.
Zero water-flow or rainfall features are assumed.
"""

from __future__ import annotations

from typing import Any

FEATURE_COLUMNS = [
    "moisture_pct",
    "moisture_lag_1",
    "moisture_delta_1",
    "rolling_mean_3",
    "rolling_trend_3",
    "temperature_c",
    "temp_delta_1",
    "humidity_pct",
    "humidity_delta_1",
    "pump_on",
    "time_since_irrigation_hrs",
    "hour_of_day",
    "stage_code",
    "sensor_index",
]

STAGE_ENCODING = {
    "UNKNOWN": 0.0,
    "GERMINATION": 1.0,
    "TILLERING": 2.0,
    "GRAND_GROWTH": 3.0,
    "MATURITY_RIPENING": 4.0,
}


def build_sensor_timeseries_rows(
    cleaned_rows: list[dict[str, Any]],
    sensor_key: str,
    sensor_index: int,
) -> list[dict[str, Any]]:
    """
    Build strictly causal time-series feature rows for a specific soil sensor
    ('soil_1_pct' or 'soil_2_pct').
    """
    seq = [r for r in cleaned_rows if r.get(sensor_key) is not None]
    if len(seq) < 5:
        return []

    engineered: list[dict[str, Any]] = []
    last_pump_dt = None

    for i in range(len(seq) - 1):
        curr = seq[i]
        nxt = seq[i + 1]
        if curr.get("pump_on") == 1:
            last_pump_dt = curr["dt"]

        if i < 2:
            continue

        prev1 = seq[i - 1]
        prev2 = seq[i - 2]

        m0 = float(curr[sensor_key])
        m1 = float(prev1[sensor_key])
        m2 = float(prev2[sensor_key])

        rolling_mean_3 = (m0 + m1 + m2) / 3.0
        rolling_trend_3 = (m0 - m2) / 2.0

        t0 = curr.get("temperature_c")
        t1 = prev1.get("temperature_c")
        temp_delta = (float(t0) - float(t1)) if (t0 is not None and t1 is not None) else 0.0

        h0 = curr.get("humidity_pct")
        h1 = prev1.get("humidity_pct")
        hum_delta = (float(h0) - float(h1)) if (h0 is not None and h1 is not None) else 0.0

        if last_pump_dt is not None:
            hrs_since_irr = min(240.0, max(0.0, (curr["dt"] - last_pump_dt).total_seconds() / 3600.0))
        else:
            hrs_since_irr = 48.0  # Unknown prior irrigation fallback

        stage_key = str(curr.get("crop_growth_stage") or "UNKNOWN").upper()
        stage_code = STAGE_ENCODING.get(stage_key, 0.0)

        engineered.append(
            {
                "timestamp": curr["timestamp"],
                "sensor_id": "SOIL_01" if sensor_index == 1 else "SOIL_02",
                "plot_group": curr.get("soil_1_plot" if sensor_index == 1 else "soil_2_plot") or f"SENSOR_{sensor_index}",
                "moisture_pct": m0,
                "moisture_lag_1": m1,
                "moisture_delta_1": m0 - m1,
                "rolling_mean_3": rolling_mean_3,
                "rolling_trend_3": rolling_trend_3,
                "temperature_c": t0,
                "temp_delta_1": temp_delta,
                "humidity_pct": h0,
                "humidity_delta_1": hum_delta,
                "pump_on": float(curr["pump_on"]) if curr.get("pump_on") is not None else 0.0,
                "time_since_irrigation_hrs": hrs_since_irr,
                "hour_of_day": float(curr["dt"].hour),
                "stage_code": stage_code,
                "sensor_index": float(sensor_index),
                "target_next_moisture_pct": float(nxt[sensor_key]),
                "irrigation_label": curr.get("irrigation_label") or "",
            }
        )

    return engineered
