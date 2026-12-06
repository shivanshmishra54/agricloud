"""
Model C: Statistical Moisture Trend & Sensor Fault / Anomaly Detection.

Explicitly separates hardware/sensor malfunctions (null dropouts, frozen/stuck ADC,
non-physical sudden spikes without irrigation) from genuine agricultural water stress.
"""

from __future__ import annotations

import statistics
from typing import Any


def detect_sensor_anomalies(
    cleaned_rows: list[dict[str, Any]],
    sensor_key: str = "soil_1_pct",
    sensor_label: str = "SOIL_01",
    raw_key: str = "soil_1_raw",
) -> dict[str, Any]:
    """Inspect recent sequential readings for sensor faults vs. genuine moisture trends."""
    if len(cleaned_rows) < 4:
        return {
            "sensorId": sensor_label,
            "status": "INSUFFICIENT_HISTORY",
            "anomaliesDetected": 0,
            "flags": [],
            "note": "Need at least 4 sequential readings for statistical anomaly checks.",
        }

    flags: list[dict[str, Any]] = []
    recent = cleaned_rows[-min(48, len(cleaned_rows)):]

    # 1. Null dropout check on latest reading
    latest = recent[-1]
    if latest.get(sensor_key) is None and latest.get(raw_key) is None:
        flags.append(
            {
                "type": "SENSOR_DROPOUT",
                "severity": "WARNING",
                "timestamp": latest["timestamp"],
                "message": f"{sensor_label} reported null raw and calibrated values (possible loose wiring/disconnect).",
            }
        )

    # 2. Frozen / stuck identical readings (>= 6 consecutive identical non-null raw values)
    raw_seq = [(r["timestamp"], r.get(raw_key)) for r in recent if r.get(raw_key) is not None]
    if len(raw_seq) >= 6:
        tail_vals = [v for _, v in raw_seq[-6:]]
        if len(set(tail_vals)) == 1:
            flags.append(
                {
                    "type": "STUCK_SENSOR_VALUE",
                    "severity": "WARNING",
                    "timestamp": raw_seq[-1][0],
                    "message": f"{sensor_label} raw reading remained identically at {tail_vals[0]} for 6 consecutive samples (check probe contact/ADC).",
                }
            )

    # 3. Non-physical sudden step jumps (> 20% in one step when pump_on != 1)
    pct_seq = [r for r in recent if r.get(sensor_key) is not None]
    deltas = []
    for i in range(1, len(pct_seq)):
        d = float(pct_seq[i][sensor_key]) - float(pct_seq[i - 1][sensor_key])
        deltas.append(d)
        if abs(d) > 20.0 and pct_seq[i].get("pump_on") != 1:
            flags.append(
                {
                    "type": "SUDDEN_STEP_SPIKE",
                    "severity": "WARNING",
                    "timestamp": pct_seq[i]["timestamp"],
                    "message": f"{sensor_label} jumped by {d:+.1f}% in one interval without relay ON (possible loose wire or external disturbance, not normal evapotranspiration).",
                }
            )

    # 4. Z-score outlier check on step deltas
    if len(deltas) >= 10:
        med = statistics.median(deltas)
        stdev = statistics.stdev(deltas)
        if stdev > 0.05:
            z = abs(deltas[-1] - med) / stdev
            if z > 4.0 and abs(deltas[-1]) > 5.0 and pct_seq[-1].get("pump_on") != 1:
                flags.append(
                    {
                        "type": "STATISTICAL_RATE_OUTLIER",
                        "severity": "INFO",
                        "timestamp": pct_seq[-1]["timestamp"],
                        "message": f"{sensor_label} latest rate of change ({deltas[-1]:+.2f}%) is {z:.1f} sigma from typical baseline.",
                    }
                )

    return {
        "sensorId": sensor_label,
        "status": "FAULT_SUSPECTED" if any(f["severity"] == "WARNING" for f in flags) else "NOMINAL",
        "anomaliesDetected": len(flags),
        "flags": flags,
        "note": "Distinguishes sensor hardware faults from genuine agricultural drying.",
    }
