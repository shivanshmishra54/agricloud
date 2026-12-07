"""
Standalone evaluation CLI wrapper for AgriCloud Sugarcane AI/ML Engine.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

ML_DIR = Path(__file__).resolve().parent
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from agronomy.sugarcane import validate_crop_type
from demo_data_generator import generate_demo_dataset
from pipeline import run_sugarcane_pipeline
from preprocessing.loaders import load_csv_dataset, load_from_api, load_manzano_paraguay_csv


def main() -> None:
    parser = argparse.ArgumentParser(description="Evaluate AgriCloud Sugarcane Models")
    parser.add_argument("--crop", default="sugarcane")
    parser.add_argument("--source", choices=["demo", "live", "mock", "csv", "manzano"], default="demo")
    parser.add_argument("--input", default="ml/data/demo_sugarcane_telemetry.csv")
    parser.add_argument("--api-url", default="http://localhost:5173")
    args = parser.parse_args()

    validate_crop_type(args.crop)
    if args.source == "demo":
        path = generate_demo_dataset(args.input)
        rows, meta = load_csv_dataset(path, expected_crop=args.crop)
    elif args.source == "manzano":
        rows, meta = load_manzano_paraguay_csv(args.input)
    else:
        rows, meta = load_from_api(args.api_url, data_source=args.source.upper())

    report = run_sugarcane_pipeline(rows, source_meta=meta, mode="evaluate", crop=args.crop)
    print(json.dumps({
        "status": report["status"],
        "trainedOn": report["trainedOn"],
        "modelsCompared": report["modelsCompared"],
        "selectedModel": report["selectedModel"],
        "reportsExported": report.get("reportsExported"),
    }, indent=2))


if __name__ == "__main__":
    main()
