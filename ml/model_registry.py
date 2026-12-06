"""
Versioned Model Registry & History Manager for AgriCloud Sugarcane AI Engine.

Guarantees:
- Assigns semantic/timestamped model versions.
- Maintains full training history (ml/artifacts/training_history.json).
- Never overwrites a better active REAL_TELEMETRY model with a worse RMSE model
  unless force=True is explicitly requested.
- Keeps DEMO_DATA artifacts strictly separated from REAL_TELEMETRY status.
"""

from __future__ import annotations

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ARTIFACTS_DIR = Path("ml/artifacts")
VERSIONS_DIR = ARTIFACTS_DIR / "versions"
HISTORY_PATH = ARTIFACTS_DIR / "training_history.json"
ACTIVE_REPORT_PATH = ARTIFACTS_DIR / "model_report.json"


def _load_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return default


def register_training_run(
    report: dict[str, Any],
    artifact_path: str | Path = ACTIVE_REPORT_PATH,
    force: bool = False,
) -> dict[str, Any]:
    """Save versioned artifact, record history, and guard active model against regression."""
    ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)
    VERSIONS_DIR.mkdir(parents=True, exist_ok=True)
    target_path = Path(artifact_path)
    target_path.parent.mkdir(parents=True, exist_ok=True)

    now_tag = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    version = f"sugarcane-{report.get('trainedOn', 'unknown').lower()}-{now_tag}"
    report["modelVersion"] = version

    version_file = VERSIONS_DIR / f"{version}.json"
    version_file.write_text(json.dumps(report, indent=2), encoding="utf-8")

    # Append to training history
    history: list[dict[str, Any]] = _load_json(HISTORY_PATH, [])
    selected = report.get("selectedModel") or {}
    metrics = selected.get("metrics") or {}

    history_entry = {
        "modelVersion": version,
        "trainedAt": report.get("trainedAt"),
        "cropType": report.get("cropType", "sugarcane"),
        "trainedOn": report.get("trainedOn"),
        "status": report.get("status"),
        "modelName": selected.get("name"),
        "rmse": metrics.get("rmse"),
        "mae": metrics.get("mae"),
        "r2": metrics.get("r2"),
        "totalRows": (report.get("datasetSummary") or {}).get("totalRows", 0),
        "promotedToActive": False,
        "notes": "",
    }

    existing_active = _load_json(target_path, None)
    should_promote = True

    if report.get("status") != "TRAINED":
        # Insufficient real data: preserve existing active only if it's a real trained model; otherwise write insufficient report
        if existing_active and existing_active.get("status") == "TRAINED" and existing_active.get("trainedOn") == "REAL_TELEMETRY":
            should_promote = False
            history_entry["notes"] = "Insufficient data in new run; kept existing active REAL_TELEMETRY model."
        else:
            should_promote = True
            history_entry["notes"] = "Recorded NOT_TRAINED/INSUFFICIENT_DATA status."
    elif existing_active and existing_active.get("status") == "TRAINED" and not force:
        existing_on = existing_active.get("trainedOn")
        new_on = report.get("trainedOn")
        existing_rmse = ((existing_active.get("selectedModel") or {}).get("metrics") or {}).get("rmse")
        new_rmse = metrics.get("rmse")
        existing_features = ((existing_active.get("datasetSummary") or {}).get("features") or [])
        is_compatible_schema = bool(
            existing_active.get("cropType") == "sugarcane"
            and "sensorForecasts" in existing_active
            and "sensor_index" in existing_features
        )

        # Legacy incompatible artifacts (e.g. old 8-feature non-sugarcane schema) must be upgraded cleanly
        if not is_compatible_schema:
            should_promote = True
            history_entry["notes"] = "Upgraded legacy incompatible schema to dual-sensor sugarcane model."
        # Never overwrite a real telemetry model with a DEMO_DATA model
        elif existing_on == "REAL_TELEMETRY" and new_on == "DEMO_DATA":
            should_promote = False
            history_entry["notes"] = "Blocked DEMO_DATA model from overwriting active REAL_TELEMETRY model."
        # Never overwrite a better model of the same tier with a worse RMSE model
        elif (
            existing_on == new_on
            and isinstance(existing_rmse, (int, float))
            and isinstance(new_rmse, (int, float))
            and new_rmse > existing_rmse
        ):
            should_promote = False
            history_entry["notes"] = (
                f"New candidate RMSE ({new_rmse}) is worse than active model ({existing_rmse}); active model preserved."
            )

    if should_promote:
        target_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
        history_entry["promotedToActive"] = True
        if not history_entry["notes"]:
            history_entry["notes"] = "Promoted as active model artifact."

    history.append(history_entry)
    HISTORY_PATH.write_text(json.dumps(history[-100:], indent=2), encoding="utf-8")
    return {
        "modelVersion": version,
        "versionFile": str(version_file),
        "promotedToActive": should_promote,
        "activeReportPath": str(target_path),
        "notes": history_entry["notes"],
    }


def get_training_history() -> list[dict[str, Any]]:
    return _load_json(HISTORY_PATH, [])
