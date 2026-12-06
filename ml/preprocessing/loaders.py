"""
Dataset ingestion loaders for AgriCloud Sugarcane AI/ML Engine.

Supports:
1. Standard AgriCloud CSV files (filtered strictly to crop_type == 'sugarcane').
2. Live or Mock telemetry from AgriCloud REST API (/api/telemetry) or MongoDB.
3. External Mendeley Data Paraguay sugarcane dataset (Manzano2022COMPAG_data.csv)
   if manually placed in ml/data/external/.
4. Synthetic DEMO_DATA generation (for code/UI testing only).
"""

from __future__ import annotations

import csv
import json
import os
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from agronomy.sugarcane import validate_crop_type


def load_csv_dataset(
    csv_path: str | Path,
    expected_crop: str = "sugarcane",
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Load a CSV dataset and strictly filter/validate crop_type == 'sugarcane'.
    Rejects non-sugarcane or unknown-crop datasets.
    """
    validate_crop_type(expected_crop)
    path = Path(csv_path)
    if not path.exists():
        raise FileNotFoundError(f"Dataset file not found: {path}")

    with path.open("r", encoding="utf-8") as f:
        raw_rows = list(csv.DictReader(f))

    if not raw_rows:
        return [], {"source": str(path), "datasetType": "CSV", "rawCount": 0, "filteredOutCount": 0}

    filtered_rows: list[dict[str, Any]] = []
    rejected_count = 0

    for row in raw_rows:
        crop_val = row.get("crop_type") or row.get("crop") or row.get("Crop")
        if crop_val is None or str(crop_val).strip() == "":
            rejected_count += 1
            continue
        if str(crop_val).strip().lower() != "sugarcane":
            rejected_count += 1
            continue
        filtered_rows.append(normalize_csv_row(row))

    if not filtered_rows:
        raise ValueError(
            f"Dataset {path} contains 0 validated 'sugarcane' records (rejected {rejected_count} rows with missing or unsupported crop_type)."
        )

    is_demo = all(r.get("data_source") == "DEMO_DATA" for r in filtered_rows)
    meta = {
        "source": str(path),
        "datasetType": "DEMO_DATA" if is_demo else "CSV_REAL",
        "cropType": "sugarcane",
        "rawCount": len(raw_rows),
        "sugarcaneRows": len(filtered_rows),
        "rejectedNonSugarcaneRows": rejected_count,
    }
    return filtered_rows, meta


def normalize_csv_row(row: dict[str, Any]) -> dict[str, Any]:
    """Normalize diverse column aliases into AgriCloud 2-sensor + DHT22 + relay schema."""
    return {
        "timestamp": row.get("timestamp"),
        "crop_type": "sugarcane",
        "data_source": row.get("data_source") or "REAL_TELEMETRY",
        "device_id": row.get("device_id") or "AGRICLOUD_ESP32_01",
        "soil_1_raw": row.get("soil_1_raw"),
        "soil_1_pct": row.get("soil_1_pct") if row.get("soil_1_pct") not in (None, "") else row.get("moisture_pct"),
        "soil_1_plot": row.get("soil_1_plot") or row.get("plot_id") or "PLOT_01",
        "soil_1_depth_cm": row.get("soil_1_depth_cm"),
        "soil_2_raw": row.get("soil_2_raw"),
        "soil_2_pct": row.get("soil_2_pct") if row.get("soil_2_pct") not in (None, "") else row.get("moisture_non_mulched_pct"),
        "soil_2_plot": row.get("soil_2_plot") or "PLOT_02",
        "soil_2_depth_cm": row.get("soil_2_depth_cm"),
        "temperature_c": row.get("temperature_c"),
        "humidity_pct": row.get("humidity_pct"),
        "pump_on": row.get("pump_on"),
        "crop_growth_stage": row.get("crop_growth_stage") or "TILLERING",
        "mulching_status": row.get("mulching_status") or "",
        "soil_type": row.get("soil_type") or "",
        "irrigation_label": row.get("irrigation_label") or "",
    }


def load_manzano_paraguay_csv(
    csv_path: str | Path = "ml/data/external/manzano_2022_paraguay_sugarcane/Manzano2022COMPAG_data.csv",
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Adapter for Mendeley Data 'Soil moisture and temperature data in agricultural soil'
    (DOI: 10.17632/fpbfmc9vnm.2, Paraguay sugarcane field, CC BY 4.0).
    Maps Node_ID=1 -> Sensor 1 and Node_ID=2 -> Sensor 2 (or returns multi-node rows for group-aware split).
    """
    path = Path(csv_path)
    if not path.exists():
        raise FileNotFoundError(
            f"External Mendeley dataset not found at {path}. Download manually from https://data.mendeley.com/datasets/fpbfmc9vnm"
        )

    rows_by_ts: dict[str, dict[str, Any]] = {}
    raw_count = 0
    with path.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for r in reader:
            raw_count += 1
            ts_raw = r.get("t") or r.get("Timestamp") or r.get("timestamp")
            node = str(r.get("Node_ID") or r.get("node_id") or "").strip()
            z_m = r.get("z_M") or r.get("Soil moisture") or r.get("soil_moisture")
            z_t = r.get("z_T") or r.get("Temperature") or r.get("temperature")
            if not ts_raw or node not in ("1", "2"):
                continue

            # Parse DD-MMM-YYYY HH:mm:ss if needed
            try:
                dt = datetime.strptime(ts_raw.strip(), "%d-%b-%Y %H:%M:%S").replace(tzinfo=timezone.utc)
                ts_iso = dt.isoformat()
            except ValueError:
                ts_iso = ts_raw.strip()

            entry = rows_by_ts.setdefault(
                ts_iso,
                {
                    "timestamp": ts_iso,
                    "crop_type": "sugarcane",
                    "data_source": "EXTERNAL_MENDELEY_SUGARCANE",
                    "device_id": "MANZANO_PARAGUAY_2022",
                    "soil_1_raw": None,
                    "soil_1_pct": None,
                    "soil_1_plot": "NODE_1",
                    "soil_2_raw": None,
                    "soil_2_pct": None,
                    "soil_2_plot": "NODE_2",
                    "temperature_c": None,
                    "humidity_pct": None,
                    "pump_on": None,
                    "crop_growth_stage": "UNKNOWN",
                },
            )
            if node == "1":
                entry["soil_1_pct"] = z_m
                entry["temperature_c"] = z_t  # Note: soil temp in Manzano 2022
            elif node == "2":
                entry["soil_2_pct"] = z_m

    rows = list(rows_by_ts.values())
    meta = {
        "source": str(path),
        "datasetType": "EXTERNAL_REAL_SUGARCANE",
        "cropType": "sugarcane",
        "rawCount": raw_count,
        "sugarcaneRows": len(rows),
        "note": "Manzano et al. 2022 Paraguay sugarcane field; temperature column reflects soil temperature (z_T).",
    }
    return rows, meta


def load_from_api(
    api_url: str = "http://localhost:5173",
    data_source: str = "LIVE",
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Fetch telemetry strictly from AgriCloud REST API (/api/telemetry)."""
    ds = data_source.strip().upper()
    if ds not in ("LIVE", "MOCK"):
        raise ValueError("data_source must be LIVE or MOCK")

    url = f"{api_url.rstrip('/')}/api/telemetry?dataSource={ds}&limit=2000"
    with urllib.request.urlopen(url, timeout=10) as resp:
        payload = json.loads(resp.read().decode("utf-8"))

    rows: list[dict[str, Any]] = []
    for r in payload.get("readings", []):
        soil_list = r.get("soilSensors") or []
        s1 = next((s for s in soil_list if s.get("sensorId") == "SOIL_01"), soil_list[0] if len(soil_list) > 0 else {})
        s2 = next((s for s in soil_list if s.get("sensorId") == "SOIL_02"), soil_list[1] if len(soil_list) > 1 else {})
        env = r.get("environment") or {}
        pump = r.get("pump") or {}
        pump_status = str(pump.get("status") or "UNKNOWN").upper()

        rows.append(
            {
                "timestamp": r.get("timestamp"),
                "crop_type": "sugarcane",
                "data_source": "DEMO_DATA" if r.get("dataSource") == "MOCK" else "REAL_TELEMETRY",
                "device_id": r.get("deviceId") or "AGRICLOUD_ESP32_01",
                "soil_1_raw": s1.get("rawValue"),
                "soil_1_pct": s1.get("moisturePercentage"),
                "soil_1_plot": s1.get("plotId"),
                "soil_1_depth_cm": s1.get("depthCm"),
                "soil_2_raw": s2.get("rawValue"),
                "soil_2_pct": s2.get("moisturePercentage"),
                "soil_2_plot": s2.get("plotId"),
                "soil_2_depth_cm": s2.get("depthCm"),
                "temperature_c": env.get("temperatureC"),
                "humidity_pct": env.get("humidityPercentage"),
                "pump_on": 1 if pump_status == "ON" else (0 if pump_status == "OFF" else None),
                "crop_growth_stage": "TILLERING",
            }
        )

    meta = {
        "source": url,
        "datasetType": "DEMO_DATA" if ds == "MOCK" else "REAL_TELEMETRY",
        "cropType": "sugarcane",
        "rawCount": len(rows),
        "sugarcaneRows": len(rows),
    }
    return rows, meta


def load_from_mongodb_env(data_source: str = "LIVE") -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """
    Load telemetry directly from MongoDB if pymongo is installed and MONGODB_URI is set in .env/environment.
    """
    uri = os.environ.get("MONGODB_URI", "").strip()
    db_name = os.environ.get("MONGODB_DB_NAME", "agricloud").strip()
    if not uri and Path(".env").exists():
        for line in Path(".env").read_text(encoding="utf-8").splitlines():
            if line.startswith("MONGODB_URI="):
                uri = line.split("=", 1)[1].strip()
            elif line.startswith("MONGODB_DB_NAME="):
                db_name = line.split("=", 1)[1].strip() or db_name

    if not uri:
        raise RuntimeError("MONGODB_URI is not configured.")

    try:
        from pymongo import MongoClient  # type: ignore
    except ImportError as exc:
        raise RuntimeError("pymongo is not installed; use --source api or export CSV.") from exc

    client = MongoClient(uri, serverSelectionTimeoutMS=8000)
    try:
        db = client[db_name]
        docs = list(db["sensor_readings"].find({"dataSource": data_source.upper()}).sort("timestamp", 1))
    finally:
        client.close()

    rows: list[dict[str, Any]] = []
    for r in docs:
        soil_list = r.get("soilSensors") or []
        s1 = next((s for s in soil_list if s.get("sensorId") == "SOIL_01"), soil_list[0] if len(soil_list) > 0 else {})
        s2 = next((s for s in soil_list if s.get("sensorId") == "SOIL_02"), soil_list[1] if len(soil_list) > 1 else {})
        env = r.get("environment") or {}
        pump = r.get("pump") or {}
        pump_status = str(pump.get("status") or "UNKNOWN").upper()
        rows.append(
            {
                "timestamp": r.get("timestamp"),
                "crop_type": "sugarcane",
                "data_source": "DEMO_DATA" if r.get("dataSource") == "MOCK" else "REAL_TELEMETRY",
                "device_id": r.get("deviceId") or "AGRICLOUD_ESP32_01",
                "soil_1_raw": s1.get("rawValue"),
                "soil_1_pct": s1.get("moisturePercentage"),
                "soil_1_plot": s1.get("plotId"),
                "soil_1_depth_cm": s1.get("depthCm"),
                "soil_2_raw": s2.get("rawValue"),
                "soil_2_pct": s2.get("moisturePercentage"),
                "soil_2_plot": s2.get("plotId"),
                "soil_2_depth_cm": s2.get("depthCm"),
                "temperature_c": env.get("temperatureC"),
                "humidity_pct": env.get("humidityPercentage"),
                "pump_on": 1 if pump_status == "ON" else (0 if pump_status == "OFF" else None),
                "crop_growth_stage": "TILLERING",
            }
        )

    return rows, {
        "source": f"mongodb://{db_name}.sensor_readings?dataSource={data_source.upper()}",
        "datasetType": "DEMO_DATA" if data_source.upper() == "MOCK" else "REAL_TELEMETRY",
        "cropType": "sugarcane",
        "rawCount": len(rows),
        "sugarcaneRows": len(rows),
    }
