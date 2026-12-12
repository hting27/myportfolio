"""Export the YouBike gradient-boosted tree models to a compact JSON file for the browser.

Usage (run from the youbike-predict project folder):
  python -I export_youbike_model.py models/model.joblib reports/backtest.json OUT.json

The rent (bikes) and return (docks) models for 10/20/30 minutes are exported exactly:
every tree node keeps its float64 threshold or leaf value, so the browser reproduces
scikit-learn's predict / predict_proba. Nothing is retrained or rounded.
"""
import base64
import json
import sys

import numpy as np


def b64(arr):
    return base64.b64encode(np.ascontiguousarray(arr).tobytes()).decode("ascii")


def export_hgb(est):
    trees = [p[0].nodes for p in est._predictors]
    sizes = np.array([len(t) for t in trees], dtype=np.uint32)
    nodes = np.concatenate(trees)
    assert not nodes["is_categorical"].any(), "categorical splits are not supported"
    assert sizes.max() < 65536
    leaf = nodes["is_leaf"].astype(bool)
    feature = np.where(leaf, -1, nodes["feature_idx"]).astype(np.int8)
    value = np.where(leaf, nodes["value"], nodes["num_threshold"]).astype("<f8")
    return {
        "baseline": float(np.asarray(est._baseline_prediction).ravel()[0]),
        "sizes": b64(sizes.astype("<u4")),
        "feature": b64(feature),
        "missingLeft": b64(nodes["missing_go_to_left"].astype(np.uint8)),
        "left": b64(nodes["left"].astype("<u2")),
        "right": b64(nodes["right"].astype("<u2")),
        "value": b64(value),
    }


def main(model_path, report_path, out_path):
    import joblib
    sys.path.insert(0, ".")
    b = joblib.load(model_path)
    out = {
        "source": "youbike-predict models/model.joblib (scikit-learn HistGradientBoosting)",
        "features": {"rent": b["features"], "return": b["dock_features"]},
        "horizons": sorted(b["models"]),
        "models": {"rent": {}, "return": {}},
    }
    for mode, key in (("rent", "models"), ("return", "dock_models")):
        for h, (reg, clf) in b[key].items():
            assert type(clf).__name__ == "HistGradientBoostingClassifier"
            out["models"][mode][str(h)] = {
                "base": reg.base,
                "reg": export_hgb(reg.model),   # predicts the change; add the current count back
                "clf": export_hgb(clf),         # logit of P(count >= 1)
            }
    t = b["station_hour_table"]
    hours = {}
    for sno, g in t.groupby("sno"):
        g = g.set_index("hour").reindex(range(24))
        rnd = lambda s: [None if pd_isna(x) else float(x) for x in s]  # noqa: E731
        hours[str(sno)] = [rnd(g["station_hour_mean"]), rnd(g["station_hour_docks"])]
    out["stationHour"] = hours
    rep = json.load(open(report_path, encoding="utf-8"))
    # The saved web model is refit on all collected data; the backtest used a held-out final day.
    out["dataRange"] = [rep["info"]["start"], rep["info"]["end"]]
    out["backtestTestRange"] = rep["info"].get("test_range")
    json.dump(out, open(out_path, "w"), separators=(",", ":"))


def pd_isna(x):
    return x is None or (isinstance(x, float) and np.isnan(x))


if __name__ == "__main__":
    main(*sys.argv[1:4])
