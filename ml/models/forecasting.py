"""
Model A: Soil Moisture Forecasting for Sensor 1 (SOIL_01) and Sensor 2 (SOIL_02).

Evaluates:
- PersistenceBaseline (y_hat[t+1] = y[t])
- LinearRegression (also exports weights for Node.js serverless inference)
- DecisionTreeRegressor
- RandomForestRegressor (when scikit-learn is available; bagged pure-Python trees fallback)

Uses strictly chronological splits (never random shuffling) and training-split-only
median imputation to prevent data leakage.
"""

from __future__ import annotations

import math
import random
import statistics
from typing import Any

from features.engineering import FEATURE_COLUMNS

try:
    import numpy as np
    from sklearn.ensemble import RandomForestRegressor
    from sklearn.linear_model import LinearRegression
    from sklearn.tree import DecisionTreeRegressor

    HAS_SKLEARN = True
except Exception:
    HAS_SKLEARN = False


def evaluate_regression(y_true: list[float], y_pred: list[float]) -> dict[str, float]:
    n = len(y_true)
    if n == 0:
        return {"mae": 0.0, "rmse": 0.0, "r2": 0.0}
    errors = [yt - yp for yt, yp in zip(y_true, y_pred)]
    mae = sum(abs(e) for e in errors) / n
    rmse = math.sqrt(sum(e * e for e in errors) / n)
    mean_y = sum(y_true) / n
    ss_tot = sum((yt - mean_y) ** 2 for yt in y_true)
    r2 = 1.0 - (sum(e * e for e in errors) / ss_tot) if ss_tot > 1e-12 else 0.0
    return {"mae": round(mae, 4), "rmse": round(rmse, 4), "r2": round(r2, 4)}


def _fit_ridge_ols_pure(X: list[list[float]], y: list[float], alpha: float = 1e-3) -> tuple[float, list[float]]:
    n_features = len(X[0])
    p = n_features + 1
    A = [[0.0 for _ in range(p)] for _ in range(p)]
    b = [0.0 for _ in range(p)]

    for row, target in zip(X, y):
        aug = [1.0] + row
        for i in range(p):
            b[i] += aug[i] * target
            for j in range(p):
                A[i][j] += aug[i] * aug[j]

    for i in range(1, p):
        A[i][i] += alpha

    M = [A[i] + [b[i]] for i in range(p)]
    for col in range(p):
        pivot_row = max(range(col, p), key=lambda r: abs(M[r][col]))
        M[col], M[pivot_row] = M[pivot_row], M[col]
        pivot = M[col][col]
        if abs(pivot) < 1e-12:
            continue
        for j in range(col, p + 1):
            M[col][j] /= pivot
        for r in range(p):
            if r != col and abs(M[r][col]) > 1e-12:
                factor = M[r][col]
                for j in range(col, p + 1):
                    M[r][j] -= factor * M[col][j]

    weights = [M[i][p] for i in range(p)]
    return weights[0], weights[1:]


def _predict_linear_pure(X: list[list[float]], intercept: float, coefs: list[float]) -> list[float]:
    return [intercept + sum(c * x for c, x in zip(coefs, row)) for row in X]


def _compute_z_stats(X: list[list[float]]) -> tuple[list[float], list[float]]:
    n = len(X)
    p = len(X[0])
    means = [sum(row[j] for row in X) / n for j in range(p)]
    stds: list[float] = []
    for j in range(p):
        var = sum((row[j] - means[j]) ** 2 for row in X) / n
        sd = math.sqrt(var)
        stds.append(sd if sd > 1e-9 else 0.0)
    return means, stds


def _apply_z_stats(X: list[list[float]], means: list[float], stds: list[float]) -> list[list[float]]:
    p = len(means)
    return [[((row[j] - means[j]) / stds[j] if stds[j] > 0 else 0.0) for j in range(p)] for row in X]


def _fit_tuned_linear_pure(X_train: list[list[float]], y_train: list[float]) -> tuple[float, list[float]]:
    """
    Fit standardized Ridge OLS with chronological inner train/validation selection
    across direct and winsorized-residual targets, returning unstandardized raw weights.
    """
    n = len(X_train)
    p = len(X_train[0])
    if n < 40:
        return _fit_ridge_ols_pure(X_train, y_train, alpha=1e-2)

    val_split = int(n * 0.75)
    X_sub, y_sub = X_train[:val_split], y_train[:val_split]
    X_val, y_val = X_train[val_split:], y_train[val_split:]

    means_sub, stds_sub = _compute_z_stats(X_sub)
    X_sub_z = _apply_z_stats(X_sub, means_sub, stds_sub)
    X_val_z = _apply_z_stats(X_val, means_sub, stds_sub)

    dy_sub = [y_sub[i] - X_sub[i][0] for i in range(len(X_sub))]
    dy_abs = sorted(abs(d) for d in dy_sub)
    clip_lim = max(2.0, dy_abs[int(0.98 * (len(dy_abs) - 1))])
    dy_sub_clip = [max(-clip_lim, min(clip_lim, d)) for d in dy_sub]

    best_cfg = ("direct", 1.0)
    best_val_rmse = float("inf")

    for mode, target_vec in [("direct", y_sub), ("residual_clip", dy_sub_clip)]:
        for alpha in (0.1, 1.0, 10.0, 100.0, 500.0):
            b0_z, w_z = _fit_ridge_ols_pure(X_sub_z, target_vec, alpha=alpha)
            if mode == "direct":
                preds = _predict_linear_pure(X_val_z, b0_z, w_z)
            else:
                preds = [X_val[i][0] + (b0_z + sum(c * x for c, x in zip(w_z, X_val_z[i]))) for i in range(len(X_val))]
            preds = [max(0.0, min(100.0, v)) for v in preds]
            rmse = math.sqrt(sum((yt - yp) ** 2 for yt, yp in zip(y_val, preds)) / len(y_val))
            if rmse < best_val_rmse:
                best_val_rmse = rmse
                best_cfg = (mode, alpha)

    mode, alpha = best_cfg
    means, stds = _compute_z_stats(X_train)
    X_tr_z = _apply_z_stats(X_train, means, stds)
    if mode == "direct":
        b0_z, w_z = _fit_ridge_ols_pure(X_tr_z, y_train, alpha=alpha)
        raw_coefs = [(w_z[j] / stds[j] if stds[j] > 0 else 0.0) for j in range(p)]
        raw_intercept = b0_z - sum(raw_coefs[j] * means[j] for j in range(p))
        return raw_intercept, raw_coefs

    dy_tr = [y_train[i] - X_train[i][0] for i in range(n)]
    dy_abs_full = sorted(abs(d) for d in dy_tr)
    clip_full = max(2.0, dy_abs_full[int(0.98 * (len(dy_abs_full) - 1))])
    dy_tr_clip = [max(-clip_full, min(clip_full, d)) for d in dy_tr]
    b0_z, w_z = _fit_ridge_ols_pure(X_tr_z, dy_tr_clip, alpha=alpha)
    raw_coefs = [(w_z[j] / stds[j] if stds[j] > 0 else 0.0) for j in range(p)]
    raw_intercept = b0_z - sum(raw_coefs[j] * means[j] for j in range(p))
    raw_coefs[0] += 1.0  # Embed y[t] + predicted delta back into raw linear inferenceWeights
    return raw_intercept, raw_coefs


def _fit_tree_pure(
    X: list[list[float]], y: list[float], max_depth: int = 4, min_leaf: int = 3, depth: int = 0, max_bins: int = 24
) -> dict[str, Any]:
    if depth >= max_depth or len(y) <= max(2, min_leaf * 2):
        return {"leaf": True, "value": sum(y) / len(y)}

    best_sse = float("inf")
    best_feat = None
    best_thresh = None
    best_left: list[int] = []
    best_right: list[int] = []
    n = len(X)
    total_sum = sum(y)

    for feat in range(len(X[0])):
        col_vals = sorted(row[feat] for row in X)
        if col_vals[0] == col_vals[-1]:
            continue
        if len(col_vals) <= max_bins:
            unique_vals = sorted(set(col_vals))
            thresholds = [(unique_vals[k] + unique_vals[k + 1]) / 2.0 for k in range(len(unique_vals) - 1)]
        else:
            step = max(1, (n - 1) // max_bins)
            thresholds = sorted({col_vals[i] for i in range(min_leaf - 1, n - min_leaf, step)})

        for thresh in thresholds:
            left_idx = [i for i, r in enumerate(X) if r[feat] <= thresh]
            if len(left_idx) < min_leaf or (n - len(left_idx)) < min_leaf:
                continue
            ly = [y[i] for i in left_idx]
            ls = sum(ly)
            rs = total_sum - ls
            n_left = len(ly)
            n_right = n - n_left
            lm = ls / n_left
            rm = rs / n_right
            right_idx = [i for i, r in enumerate(X) if r[feat] > thresh]
            sse = sum((v - lm) ** 2 for v in ly) + sum((y[i] - rm) ** 2 for i in right_idx)
            if sse < best_sse:
                best_sse = sse
                best_feat = feat
                best_thresh = thresh
                best_left = left_idx
                best_right = right_idx

    if best_feat is None:
        return {"leaf": True, "value": sum(y) / len(y)}

    return {
        "leaf": False,
        "feature": best_feat,
        "threshold": best_thresh,
        "left": _fit_tree_pure([X[i] for i in best_left], [y[i] for i in best_left], max_depth, min_leaf, depth + 1, max_bins),
        "right": _fit_tree_pure([X[i] for i in best_right], [y[i] for i in best_right], max_depth, min_leaf, depth + 1, max_bins),
    }


def _predict_tree_row(node: dict[str, Any], row: list[float]) -> float:
    if node["leaf"]:
        return node["value"]
    if row[node["feature"]] <= node["threshold"]:
        return _predict_tree_row(node["left"], row)
    return _predict_tree_row(node["right"], row)


def _fit_bagged_forest_pure(
    X: list[list[float]], y: list[float], n_trees: int = 16, max_depth: int = 5, min_leaf: int = 2, seed: int = 42
) -> list[dict[str, Any]]:
    rng = random.Random(seed)
    n = len(X)
    trees: list[dict[str, Any]] = []
    for _ in range(n_trees):
        idxs = [rng.randrange(0, n) for _ in range(n)]
        trees.append(_fit_tree_pure([X[i] for i in idxs], [y[i] for i in idxs], max_depth=max_depth, min_leaf=min_leaf))
    return trees


def _predict_forest_pure(trees: list[dict[str, Any]], X: list[list[float]]) -> list[float]:
    preds = []
    for row in X:
        preds.append(sum(_predict_tree_row(t, row) for t in trees) / len(trees))
    return preds


def classify_trend(delta: float) -> str:
    if delta > 0.3:
        return "INCREASING"
    if delta < -0.3:
        return "DECREASING"
    return "STABLE"


def train_and_evaluate_forecaster(
    sensor1_rows: list[dict[str, Any]],
    sensor2_rows: list[dict[str, Any]],
    min_rows: int = 30,
) -> dict[str, Any]:
    """
    Train & evaluate multi-sensor soil moisture forecasting models on Sensor 1 & Sensor 2.
    Uses chronological 80/20 split per sensor so no future observations leak into training.
    """
    combined_train: list[dict[str, Any]] = []
    combined_test: list[dict[str, Any]] = []
    split_details: dict[str, Any] = {}

    for label, seq in [("SOIL_01", sensor1_rows), ("SOIL_02", sensor2_rows)]:
        if len(seq) < 10:
            continue
        idx = int(len(seq) * 0.8)
        tr = [dict(r) for r in seq[:idx]]
        te = [dict(r) for r in seq[idx:]]
        combined_train.extend(tr)
        combined_test.extend(te)
        split_details[label] = {"total": len(seq), "train": len(tr), "test": len(te)}

    total_rows = len(combined_train) + len(combined_test)
    if total_rows < min_rows or len(combined_train) < 15 or len(combined_test) < 5:
        return {
            "status": "INSUFFICIENT_DATA",
            "totalRows": total_rows,
            "trainRows": len(combined_train),
            "testRows": len(combined_test),
            "modelsCompared": [],
            "selectedModel": None,
            "sensorForecasts": {},
            "actualVsPredicted": [],
        }

    # Leak-free training-split-only median imputation for temperature_c and humidity_pct
    train_medians: dict[str, float] = {}
    for col, fallback in [("temperature_c", 28.0), ("humidity_pct", 60.0)]:
        vals = [float(r[col]) for r in combined_train if r.get(col) is not None]
        med = float(statistics.median(vals)) if vals else fallback
        train_medians[col] = med
        for r in combined_train:
            if r.get(col) is None:
                r[col] = med
        for r in combined_test:
            if r.get(col) is None:
                r[col] = med

    X_train = [[float(r[c]) for c in FEATURE_COLUMNS] for r in combined_train]
    y_train = [float(r["target_next_moisture_pct"]) for r in combined_train]
    X_test = [[float(r[c]) for c in FEATURE_COLUMNS] for r in combined_test]
    y_test = [float(r["target_next_moisture_pct"]) for r in combined_test]

    baseline_preds = [float(r["moisture_pct"]) for r in combined_test]
    models_compared: list[dict[str, Any]] = [
        {
            "name": "PersistenceBaseline",
            "metrics": evaluate_regression(y_test, baseline_preds),
            "isBaseline": True,
        }
    ]
    preds_by_model: dict[str, list[float]] = {"PersistenceBaseline": baseline_preds}

    if HAS_SKLEARN:
        X_tr_np = np.array(X_train, dtype=float)
        y_tr_np = np.array(y_train, dtype=float)
        X_te_np = np.array(X_test, dtype=float)

        lr = LinearRegression().fit(X_tr_np, y_tr_np)
        dt = DecisionTreeRegressor(max_depth=4, min_samples_leaf=3, random_state=42).fit(X_tr_np, y_tr_np)
        rf = RandomForestRegressor(n_estimators=60, max_depth=5, min_samples_leaf=2, random_state=42).fit(X_tr_np, y_tr_np)

        for name, est in [("LinearRegression", lr), ("DecisionTreeRegressor", dt), ("RandomForestRegressor", rf)]:
            p = [float(max(0.0, min(100.0, val))) for val in est.predict(X_te_np).tolist()]
            models_compared.append({"name": name, "metrics": evaluate_regression(y_test, p), "isBaseline": False})
            preds_by_model[name] = p

        lr_intercept = float(lr.intercept_)
        lr_coefs = [float(c) for c in lr.coef_]
    else:
        lr_intercept, lr_coefs = _fit_tuned_linear_pure(X_train, y_train)
        lr_p = [float(max(0.0, min(100.0, v))) for v in _predict_linear_pure(X_test, lr_intercept, lr_coefs)]
        models_compared.append({"name": "LinearRegression", "metrics": evaluate_regression(y_test, lr_p), "isBaseline": False})
        preds_by_model["LinearRegression"] = lr_p

        use_residual_trees = len(X_train) >= 100
        tree_target = [y_train[i] - X_train[i][0] for i in range(len(X_train))] if use_residual_trees else y_train
        adaptive_leaf = max(3, min(15, len(X_train) // 100)) if use_residual_trees else 3

        dt_tree = _fit_tree_pure(X_train, tree_target, max_depth=4, min_leaf=adaptive_leaf)
        if use_residual_trees:
            dt_p = [float(max(0.0, min(100.0, X_test[i][0] + _predict_tree_row(dt_tree, X_test[i])))) for i in range(len(X_test))]
        else:
            dt_p = [float(max(0.0, min(100.0, _predict_tree_row(dt_tree, row)))) for row in X_test]
        models_compared.append({"name": "DecisionTreeRegressor", "metrics": evaluate_regression(y_test, dt_p), "isBaseline": False})
        preds_by_model["DecisionTreeRegressor"] = dt_p

        rf_trees = _fit_bagged_forest_pure(X_train, tree_target, n_trees=16, max_depth=5, min_leaf=adaptive_leaf)
        rf_raw = _predict_forest_pure(rf_trees, X_test)
        if use_residual_trees:
            rf_p = [float(max(0.0, min(100.0, X_test[i][0] + rf_raw[i]))) for i in range(len(X_test))]
        else:
            rf_p = [float(max(0.0, min(100.0, v))) for v in rf_raw]
        models_compared.append({"name": "RandomForestRegressor", "metrics": evaluate_regression(y_test, rf_p), "isBaseline": False})
        preds_by_model["RandomForestRegressor"] = rf_p

    ml_candidates = [m for m in models_compared if not m["isBaseline"]]
    best_entry = min(ml_candidates, key=lambda m: m["metrics"]["rmse"])
    best_preds = preds_by_model[best_entry["name"]]

    # Latest forecasts per sensor
    sensor_forecasts: dict[str, Any] = {}
    for sensor_id in ("SOIL_01", "SOIL_02"):
        indices = [i for i, r in enumerate(combined_test) if r["sensor_id"] == sensor_id]
        if indices:
            last_i = indices[-1]
            curr_m = float(combined_test[last_i]["moisture_pct"])
            pred_m = round(float(best_preds[last_i]), 2)
            delta = round(pred_m - curr_m, 2)
            sensor_forecasts[sensor_id] = {
                "currentMoisturePct": round(curr_m, 2),
                "predictedNextMoisturePct": pred_m,
                "expectedChangePct": delta,
                "trend": classify_trend(delta),
                "sourceTimestamp": combined_test[last_i]["timestamp"],
            }

    actual_vs_predicted = [
        {
            "timestamp": combined_test[i]["timestamp"],
            "sensorId": combined_test[i]["sensor_id"],
            "actualMoisturePct": round(float(y_test[i]), 2),
            "predictedMoisturePct": round(float(best_preds[i]), 2),
            "error": round(float(best_preds[i] - y_test[i]), 2),
        }
        for i in range(len(combined_test))
    ]

    return {
        "status": "TRAINED",
        "engine": "scikit-learn" if HAS_SKLEARN else "pure-python-fallback",
        "totalRows": total_rows,
        "trainRows": len(combined_train),
        "testRows": len(combined_test),
        "splitDetails": split_details,
        "imputationMedians": train_medians,
        "modelsCompared": models_compared,
        "selectedModel": {
            "name": best_entry["name"],
            "metrics": best_entry["metrics"],
            "inferenceWeights": {
                "intercept": round(lr_intercept, 6),
                "coefficients": {col: round(c, 6) for col, c in zip(FEATURE_COLUMNS, lr_coefs)},
                "note": "LinearRegression coefficients exported for lightweight Node.js serverless inference.",
            },
        },
        "sensorForecasts": sensor_forecasts,
        "actualVsPredicted": actual_vs_predicted[-60:],
    }
