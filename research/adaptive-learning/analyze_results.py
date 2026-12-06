import argparse
import json
import statistics
from pathlib import Path

import numpy as np
from sklearn.metrics import roc_auc_score

from data import load_interactions
from train import metrics, confidence_report


def distribution(values):
    return {"mean": float(np.mean(values)), "sd": statistics.stdev(values),
            "ci95": np.quantile(values, [.025, .975]).tolist()}


def analyze(data, predictions, repetitions):
    frame, _ = load_interactions(data)
    stored = np.load(predictions, allow_pickle=False)
    test = frame.set_index("row").loc[stored["rows"]].reset_index()
    labels = test.correct.to_numpy()
    if not np.array_equal(labels, stored["labels"]):
        raise ValueError("Prediction rows do not match the original dataset")
    groups = list(test.groupby("learner", sort=False).indices.values())
    baseline, current = stored["baseline"], stored["challenger"]
    if not all(np.isfinite(p).all() and ((p >= 0) & (p <= 1)).all() for p in [baseline, current]):
        raise ValueError("Invalid probabilities")
    rng = np.random.default_rng(934)
    samples = {name: [] for name in ["accuracy", "auc", "brier", "accuracy_gain", "auc_gain"]}
    for _ in range(repetitions):
        indices = np.concatenate([groups[index] for index in rng.integers(0, len(groups), len(groups))])
        y, p, old = labels[indices], current[indices], baseline[indices]
        accuracy = float(np.mean((p >= .5) == y))
        auc = float(roc_auc_score(y, p))
        samples["accuracy"].append(accuracy)
        samples["auc"].append(auc)
        samples["brier"].append(float(np.mean((p - y) ** 2)))
        samples["accuracy_gain"].append(accuracy - float(np.mean((old >= .5) == y)))
        samples["auc_gain"].append(auc - float(roc_auc_score(y, old)))
    predicted = current >= .5
    tp = int(np.sum(predicted & (labels == 1)))
    tn = int(np.sum(~predicted & (labels == 0)))
    fp = int(np.sum(predicted & (labels == 0)))
    fn = int(np.sum(~predicted & (labels == 1)))
    precision, recall = tp / (tp + fp), tp / (tp + fn)
    return {
        "scope": "Reanalysis of stored ASSISTments09 test predictions; no retraining or new holdout",
        "learners": len(groups), "rows": len(labels), "seed": 934,
        "metrics": metrics(labels, current), "baseline": metrics(labels, baseline),
        "confusion_matrix": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
        "precision": precision, "recall": recall, "f1": 2 * precision * recall / (precision + recall),
        "confidence": confidence_report(labels, current),
        "bootstrap": {"unit": "learner", "repetitions": repetitions,
                      "metrics": {name: distribution(values) for name, values in samples.items()}},
        "residual_sd": statistics.stdev((current - labels).tolist()),
        "training_seed_sd": None,
        "limitations": ["Bootstrap SD measures sample uncertainty, not variation across retraining runs",
                        "Repeated use of this benchmark is not fresh external validation",
                        "These probabilities predict a student's next response, not assistant answer correctness",
                        "Not a learning-gain or curriculum-effectiveness study"]}


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--predictions", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--repetitions", type=int, default=1000)
    args = parser.parse_args()
    if not 100 <= args.repetitions <= 10000:
        raise ValueError("Use 100 to 10000 bootstrap repetitions")
    result = analyze(args.data, args.predictions, args.repetitions)
    Path(args.output).write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps({"rows": result["rows"], "learners": result["learners"], "accuracy": result["metrics"]["accuracy"], "bootstrap": result["bootstrap"]}))
