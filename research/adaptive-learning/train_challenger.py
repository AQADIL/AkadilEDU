import argparse
import hashlib
import json
import time
from pathlib import Path

import joblib
import numpy as np
import torch
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from threadpoolctl import threadpool_limits

from data import load_interactions, split_learners, history_features, sequence_windows
from model import predict
from infer import LearnerPredictor
from recency import recency_features
from train import metrics, confidence_report, bootstrap, save_json


def logits(values):
    bounded = np.clip(values, 1e-6, 1 - 1e-6)
    return np.log(bounded / (1 - bounded)).reshape(-1, 1)


def run(args):
    started = time.perf_counter()
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=False)
    baseline_path = Path(args.baseline)
    audit = json.loads((baseline_path / "data-audit.json").read_text(encoding="utf-8"))
    digest = hashlib.sha256(Path(args.data).read_bytes()).hexdigest()
    if digest != audit["sha256"]:
        raise ValueError("Dataset differs from the baseline split")
    torch.set_num_threads(args.threads)
    frame, _ = load_interactions(args.data)
    parts = split_learners(frame, 42)
    baseline = LearnerPredictor(baseline_path)
    vocabulary = {skill: index for index, skill in enumerate(sorted(parts["train"].skill.unique()))}
    if len(vocabulary) > 255:
        raise ValueError("Skill vocabulary exceeds categorical capacity")
    save_json(output / "protocol.json", {"data_sha256": digest, "selection": "validation log loss only", "calibration": "separate learners", "split_seed": 42, "scope": "ASSISTments09 external benchmark; not AkadilEDU validation", "test_caveat": "Same held-out benchmark as prior model; this is a regression comparison, not a new external study", "features": "strictly prior answers, recent correctness, streaks, event gaps", "candidate_leaves": [15, 31, 63], "iterations": 160})
    matrices = {name: recency_features(part, vocabulary) for name, part in parts.items() if name != "test"}
    validation = parts["validation"]
    records = []
    best_model = None
    best_score = float("inf")
    for leaves in [15, 31, 63]:
        model = HistGradientBoostingClassifier(max_iter=160, max_leaf_nodes=leaves, learning_rate=.06, min_samples_leaf=60, l2_regularization=5, categorical_features=[0], early_stopping=False, random_state=42)
        model.fit(matrices["train"], parts["train"].correct.to_numpy())
        probability = model.predict_proba(matrices["validation"])[:, 1]
        score = metrics(validation.correct.to_numpy(), probability)
        records.append({"leaves": leaves, "validation": score})
        print(json.dumps({"phase": "candidate", "leaves": leaves, "auc": score["auc"], "log_loss": score["log_loss"]}), flush=True)
        if score["log_loss"] < best_score:
            best_score, best_model = score["log_loss"], model

    def baseline_probability(part):
        features, _ = history_features(part)
        pfa = baseline.logistic.predict_proba(baseline.vectorizer.transform(features))[:, 1]
        windows = sequence_windows(part, baseline.vocabulary)
        neural = np.mean([predict(model, windows, "cpu", len(frame), baseline.prior)[part.row.to_numpy()] for model in baseline.models], axis=0)
        weight = baseline.selection["neural_weight"]
        return baseline.calibrator.predict_proba(logits((1 - weight) * pfa + weight * neural))[:, 1]

    old_val = baseline_probability(validation)
    boost_val = best_model.predict_proba(matrices["validation"])[:, 1]
    blends = {weight: metrics(validation.correct, (1 - weight) * old_val + weight * boost_val) for weight in [0., .25, .5, .75, 1.]}
    weight = min(blends, key=lambda value: blends[value]["log_loss"])
    cal = parts["calibration"]
    blended_cal = (1 - weight) * baseline_probability(cal) + weight * best_model.predict_proba(matrices["calibration"])[:, 1]
    calibrator = LogisticRegression(C=100, max_iter=500).fit(logits(blended_cal), cal.correct.to_numpy())
    selected = {"boost_weight": weight, "validation_candidates": records, "validation_blends": blends, "selection_locked": True}
    save_json(output / "selection.json", selected)
    joblib.dump({"model": best_model, "vocabulary": vocabulary, "weight": weight, "calibrator": calibrator}, output / "history-boost.joblib")
    test = parts["test"]
    baseline_test = baseline_probability(test)
    new_test = best_model.predict_proba(recency_features(test, vocabulary))[:, 1]
    blended = (1 - weight) * baseline_test + weight * new_test
    calibrated = calibrator.predict_proba(logits(blended))[:, 1]
    scores = {"baseline": metrics(test.correct, baseline_test), "challenger": metrics(test.correct, calibrated)}
    report = {"test": scores, "confidence": confidence_report(test.correct, calibrated), "learner_bootstrap": bootstrap(test, calibrated), "chosen_boost_weight": weight, "seconds": time.perf_counter() - started, "promotion": "Review validation choice and test regression before activating; no automatic replacement", "limitations": ["External domain", "No causal learning-gain evidence", "No guarantee of error-free answers", "Does not train the conversational language model"]}
    save_json(output / "results.json", report)
    np.savez_compressed(output / "predictions.npz", rows=test.row.to_numpy(), labels=test.correct.to_numpy(), baseline=baseline_test, challenger=calibrated)
    print(json.dumps({"phase": "complete", "baseline_auc": scores["baseline"]["auc"], "challenger_auc": scores["challenger"]["auc"], "weight": weight}), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--baseline", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--threads", type=int, default=3)
    args = parser.parse_args()
    with threadpool_limits(limits=args.threads):
        run(args)
