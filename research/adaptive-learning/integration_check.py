import argparse
import contextlib
import json
from pathlib import Path

import numpy as np
import pandas as pd

from data import load_interactions, split_learners
from infer import LearnerPredictor
from train import run, save_json


def verify_training_run(folder, source):
    predictor = LearnerPredictor(folder)
    frame, _ = load_interactions(source)
    test = split_learners(frame, 42)["test"]
    predictions = np.load(folder / "test-predictions.npz")
    verified = 0
    for _, learner in test.groupby("learner", sort=False):
        rows = learner[["skill", "question", "correct"]].to_dict("records")
        for position in [0, 3, 32, 96, 130]:
            if position >= len(rows) or rows[position]["skill"] not in predictor.vocabulary:
                continue
            candidate = {key: rows[position][key] for key in ["skill", "question"]}
            probability = predictor.predict_candidates(rows[:position], [candidate])["estimates"][0]["probability"]
            index = test.index.get_loc(learner.index[position])
            if probability is None or abs(probability - predictions["calibrated_blend"][index]) >= 1e-5:
                raise AssertionError("Reloaded model does not reproduce evaluation predictions")
            verified += 1
        if verified >= 16:
            break
    if verified < 3:
        raise AssertionError("Not enough eligible inference cases")
    unknown = predictor.predict_candidates([], [{"skill": "unknown", "question": "unknown"}])
    if unknown["estimates"][0]["status"] != "unseen_skill":
        raise AssertionError("Unknown skills must not receive trained estimates")
    for history, candidates in [
        ([{"skill": "1", "question": "1", "correct": 2}], [{"skill": "1", "question": "1"}]),
        ([], [{"skill": "1", "question": "1", "correct": 1}]),
        ([], [{"skill": "", "question": "1"}]),
    ]:
        try:
            predictor.predict_candidates(history, candidates)
        except ValueError:
            continue
        raise AssertionError("Invalid request accepted")
    result = {"checkpoint_prediction_matches": verified, "unknown_skill_rejected": True,
              "invalid_requests_rejected": 3, "scope": "Software integration; no model tuning"}
    save_json(folder / "integration-check.json", result)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--run", required=True)
    parser.add_argument("--smoke", action="store_true")
    args = parser.parse_args()
    source, folder = Path(args.data), Path(args.run)
    if args.smoke:
        raw = pd.read_csv(source, encoding="latin1", low_memory=False)
        clean, _ = load_interactions(source)
        training = split_learners(clean, 42)["train"]
        ids = training.learner.unique()[:60]
        orders = training.loc[training.learner.isin(ids)].groupby("learner").head(25).order_id
        source = source.with_name("integration-smoke.csv")
        raw.loc[raw.order_id.isin(orders)].to_csv(source, index=False)
        subset, _ = load_interactions(source)
        if not set(subset.learner).issubset(set(training.learner)):
            raise AssertionError("Smoke test must use main training learners only")
        with folder.with_suffix(".log").open("w", encoding="utf-8") as log, contextlib.redirect_stdout(log):
            run(argparse.Namespace(data=str(source), output=str(folder), epochs=1, threads=2, device="cpu"))
    print(json.dumps(verify_training_run(folder, source)))
