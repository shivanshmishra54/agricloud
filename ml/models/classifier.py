"""
Model B: Sugarcane Irrigation Requirement Classification.

Classes:
- IRRIGATION_REQUIRED
- MONITOR_SOIL_MOISTURE
- IRRIGATION_NOT_CURRENTLY_REQUIRED
- INSUFFICIENT_DATA

Strict Rule:
Never generates arbitrary/fake target labels merely to train a classifier.
Trains DecisionTree / RandomForest / Logistic Regression ONLY when validated
experimental/agronomic target labels exist; otherwise reports NOT_TRAINED and
falls back to transparent configurable sugarcane rules.
"""

from __future__ import annotations

from typing import Any

from features.engineering import FEATURE_COLUMNS

VALID_CLASSES = [
    "IRRIGATION_REQUIRED",
    "MONITOR_SOIL_MOISTURE",
    "IRRIGATION_NOT_CURRENTLY_REQUIRED",
]

try:
    import numpy as np
    from sklearn.ensemble import RandomForestClassifier
    from sklearn.linear_model import LogisticRegression
    from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support
    from sklearn.tree import DecisionTreeClassifier

    HAS_SKLEARN_CLF = True
except Exception:
    HAS_SKLEARN_CLF = False


def train_and_evaluate_classifier(
    feature_rows: list[dict[str, Any]],
    min_labeled_rows: int = 40,
) -> dict[str, Any]:
    """Train classifier ONLY if reliable validated labels exist in the dataset."""
    labeled = [
        r
        for r in feature_rows
        if str(r.get("irrigation_label") or "").strip().upper() in VALID_CLASSES
    ]

    if len(labeled) < min_labeled_rows:
        return {
            "status": "NOT_TRAINED_NO_VALIDATED_LABELS",
            "labeledRows": len(labeled),
            "requiredRows": min_labeled_rows,
            "reason": (
                f"Only {len(labeled)} validated irrigation target labels found "
                f"(minimum {min_labeled_rows} required). Using transparent configurable sugarcane rule-based advisory instead of fabricating labels."
            ),
            "modelsCompared": [],
            "selectedModel": None,
        }

    distinct_classes = sorted({str(r["irrigation_label"]).strip().upper() for r in labeled})
    if len(distinct_classes) < 2:
        return {
            "status": "NOT_TRAINED_SINGLE_CLASS",
            "labeledRows": len(labeled),
            "reason": f"Only one target class ({distinct_classes}) present; at least 2 classes required for classification.",
            "modelsCompared": [],
            "selectedModel": None,
        }

    split_idx = int(len(labeled) * 0.8)
    train_rows = labeled[:split_idx]
    test_rows = labeled[split_idx:]

    if not HAS_SKLEARN_CLF:
        return {
            "status": "NOT_TRAINED_SKLEARN_UNAVAILABLE",
            "labeledRows": len(labeled),
            "reason": "scikit-learn classifier extensions unavailable in current host policy; rule-based classification remains active.",
            "modelsCompared": [],
            "selectedModel": None,
        }

    X_tr = np.array([[float(r.get(c) or 0.0) for c in FEATURE_COLUMNS] for r in train_rows], dtype=float)
    y_tr = [str(r["irrigation_label"]).strip().upper() for r in train_rows]
    X_te = np.array([[float(r.get(c) or 0.0) for c in FEATURE_COLUMNS] for r in test_rows], dtype=float)
    y_te = [str(r["irrigation_label"]).strip().upper() for r in test_rows]

    candidates = [
        ("LogisticRegression", LogisticRegression(max_iter=500)),
        ("DecisionTreeClassifier", DecisionTreeClassifier(max_depth=4, random_state=42)),
        ("RandomForestClassifier", RandomForestClassifier(n_estimators=50, max_depth=5, random_state=42)),
    ]

    compared = []
    for name, clf in candidates:
        clf.fit(X_tr, y_tr)
        preds = clf.predict(X_te).tolist()
        acc = float(accuracy_score(y_te, preds))
        prec, rec, f1, _ = precision_recall_fscore_support(y_te, preds, average="weighted", zero_division=0)
        cm = confusion_matrix(y_te, preds, labels=distinct_classes).tolist()
        compared.append(
            {
                "name": name,
                "metrics": {
                    "accuracy": round(acc, 4),
                    "precision": round(float(prec), 4),
                    "recall": round(float(rec), 4),
                    "f1Score": round(float(f1), 4),
                },
                "confusionMatrix": {"labels": distinct_classes, "matrix": cm},
            }
        )

    best = max(compared, key=lambda m: m["metrics"]["f1Score"])
    return {
        "status": "TRAINED",
        "labeledRows": len(labeled),
        "trainRows": len(train_rows),
        "testRows": len(test_rows),
        "modelsCompared": compared,
        "selectedModel": best,
    }
