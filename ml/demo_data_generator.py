"""
Synthetic DEMO DATA generator for AgriCloud Sugarcane AI/ML Engine.

Hardware-aligned strictly to:
- 2 Soil Moisture Sensors (SOIL_01, SOIL_02) with raw ADC + calibrated %
- 1 DHT22 (temperature_c, humidity_pct)
- 1 Relay module (pump_on: 0/1)

Explicitly tags all records with crop_type='sugarcane' and data_source='DEMO_DATA'.
Never includes flow-sensor or rainfall fields.
"""

from __future__ import annotations

import csv
import math
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path


def generate_demo_dataset(
    output_path: str | Path = "ml/data/demo_sugarcane_telemetry.csv",
    num_hours: int = 96,
    interval_minutes: int = 30,
    seed: int = 42,
) -> Path:
    rng = random.Random(seed)
    out = Path(output_path)
    out.parent.mkdir(parents=True, exist_ok=True)

    total_rows = max(48, int((num_hours * 60) / interval_minutes))
    start_ts = datetime.now(timezone.utc) - timedelta(minutes=total_rows * interval_minutes)

    # Demo calibration endpoints (12-bit ESP32 ADC)
    s1_dry, s1_wet = 3000.0, 1100.0
    s2_dry, s2_wet = 3050.0, 1150.0

    soil_1_pct = 66.0
    soil_2_pct = 61.0
    pump_on = 0

    fieldnames = [
        "timestamp",
        "crop_type",
        "data_source",
        "device_id",
        "soil_1_raw",
        "soil_1_pct",
        "soil_1_plot",
        "soil_1_depth_cm",
        "soil_2_raw",
        "soil_2_pct",
        "soil_2_plot",
        "soil_2_depth_cm",
        "temperature_c",
        "humidity_pct",
        "pump_on",
        "crop_growth_stage",
        "mulching_status",
    ]

    with out.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()

        for i in range(total_rows):
            ts = start_ts + timedelta(minutes=i * interval_minutes)
            hour = ts.hour + ts.minute / 60.0

            temp_c = round(27.5 + 6.0 * math.sin(((hour - 9.0) / 24.0) * 2.0 * math.pi) + rng.uniform(-0.35, 0.35), 2)
            humidity_pct = round(
                max(28.0, min(92.0, 63.0 - 14.0 * math.sin(((hour - 9.0) / 24.0) * 2.0 * math.pi) + rng.uniform(-1.0, 1.0))),
                2,
            )

            evap = max(0.15, (temp_c - 18.0) / 22.0) * (1.0 - (humidity_pct - 50.0) / 200.0)
            soil_1_pct -= 0.42 * evap + rng.uniform(0.0, 0.12)  # Mulched plot dries slower
            soil_2_pct -= 0.85 * evap + rng.uniform(0.0, 0.18)  # Non-mulched plot dries faster

            if pump_on == 0 and soil_2_pct < 38.0:
                pump_on = 1
            elif pump_on == 1:
                soil_1_pct += 4.8 + rng.uniform(-0.25, 0.25)
                soil_2_pct += 7.2 + rng.uniform(-0.35, 0.35)
                if soil_2_pct >= 68.0:
                    pump_on = 0

            soil_1_pct = round(max(18.0, min(85.0, soil_1_pct)), 2)
            soil_2_pct = round(max(15.0, min(85.0, soil_2_pct)), 2)

            s1_raw = int(round(s1_dry - (soil_1_pct / 100.0) * (s1_dry - s1_wet)))
            s2_raw = int(round(s2_dry - (soil_2_pct / 100.0) * (s2_dry - s2_wet)))

            writer.writerow(
                {
                    "timestamp": ts.isoformat(),
                    "crop_type": "sugarcane",
                    "data_source": "DEMO_DATA",
                    "device_id": "AGRICLOUD_ESP32_01",
                    "soil_1_raw": s1_raw,
                    "soil_1_pct": soil_1_pct,
                    "soil_1_plot": "PLOT_01",
                    "soil_1_depth_cm": 15,
                    "soil_2_raw": s2_raw,
                    "soil_2_pct": soil_2_pct,
                    "soil_2_plot": "PLOT_02",
                    "soil_2_depth_cm": 15,
                    "temperature_c": temp_c,
                    "humidity_pct": humidity_pct,
                    "pump_on": pump_on,
                    "crop_growth_stage": "TILLERING",
                    "mulching_status": "PLOT_01=MULCHED;PLOT_02=NON_MULCHED",
                }
            )

    return out


if __name__ == "__main__":
    p = generate_demo_dataset()
    print(f"Generated sugarcane DEMO DATA CSV at {p}")
