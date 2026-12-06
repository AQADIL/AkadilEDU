import argparse
import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import torch

from data import history_features, sequence_windows
from model import KnowledgeTracer, predict
from recency import recency_features


class LearnerPredictor:
    def __init__(self, run_path, boost_path=None):
        folder = Path(run_path)
        self.vocabulary = json.loads((folder / "vocabulary.json").read_text(encoding="utf-8"))
        self.prior = json.loads((folder / "priors.json").read_text(encoding="utf-8"))["global"]
        self.selection = json.loads((folder / "selection-locked.json").read_text(encoding="utf-8"))
        artifact = joblib.load(folder / "pfa.joblib")
        self.vectorizer, self.logistic = artifact["vectorizer"], artifact["model"]
        self.calibrator = joblib.load(folder / "calibrator.joblib")
        self.models = []
        self.boost = joblib.load(boost_path) if boost_path else None
        for seed in [42, 43]:
            model = KnowledgeTracer(len(self.vocabulary)).eval()
            model.load_state_dict(torch.load(folder / f"dkt-{seed}.pt", map_location="cpu", weights_only=True))
            self.models.append(model)

    def predict_candidates(self, history, candidates):
        if not isinstance(history, list) or not isinstance(candidates, list):
            raise ValueError("History and candidates must be arrays")
        if len(history) > 10000 or not 1 <= len(candidates) <= 100:
            raise ValueError("Input exceeds supported history or candidate limits")
        for event in history:
            self.validate_item(event)
            if type(event.get("correct")) is not int or event["correct"] not in (0, 1):
                raise ValueError("Observed correctness must be an integer 0 or 1")
        outputs = []
        for candidate in candidates:
            self.validate_item(candidate)
            if "correct" in candidate:
                raise ValueError("Candidate correctness must not be supplied")
            if candidate["skill"] not in self.vocabulary:
                outputs.append({**candidate, "probability": None, "status": "unseen_skill"})
                continue
            rows = [{"learner": "request", "order_id": index, "row": index, **event}
                    for index, event in enumerate(history)]
            rows.append({"learner": "request", "order_id": len(history), "row": len(history),
                         **candidate, "correct": 0})
            frame = pd.DataFrame(rows)
            features, _ = history_features(frame)
            pfa = self.logistic.predict_proba(self.vectorizer.transform(features[-1:]))[0, 1]
            windows = sequence_windows(frame, self.vocabulary)
            final_window = windows[-1:]
            dkt = np.mean([predict(model, final_window, "cpu", len(frame), self.prior)[-1] for model in self.models])
            weight = self.selection["neural_weight"]
            blended = np.clip((1 - weight) * pfa + weight * dkt, 1e-6, 1 - 1e-6)
            probability = self.calibrator.predict_proba([[np.log(blended / (1 - blended))]])[0, 1]
            if self.boost is not None:
                features = recency_features(frame, self.boost["vocabulary"])[-1:]
                recency = self.boost["model"].predict_proba(features)[0, 1]
                weight = self.boost["weight"]
                mixture = np.clip((1 - weight) * probability + weight * recency, 1e-6, 1 - 1e-6)
                probability = self.boost["calibrator"].predict_proba([[np.log(mixture / (1 - mixture))]])[0, 1]
            observed = sum(event["skill"] == candidate["skill"] for event in history)
            outputs.append({**candidate, "probability": float(probability), "prior_skill_answers": observed,
                            "status": "limited_history" if observed < 5 else "estimated"})
        return {"target": "next_response_correctness", "domain": "assistments09_external_benchmark", "model": "pfa_dkt_recency" if self.boost is not None else "pfa_dkt",
                "estimates": outputs}

    @staticmethod
    def validate_item(item):
        if not isinstance(item, dict) or not set(item).issubset({"skill", "question", "correct"}):
            raise ValueError("Unexpected event fields")
        if any(not isinstance(item.get(key), str) or not item[key].strip() or len(item[key]) > 128
               for key in ["skill", "question"]):
            raise ValueError("Skill and question must be non-empty string IDs")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", required=True)
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--boost")
    args = parser.parse_args()
    payload = json.loads(Path(args.input).read_text(encoding="utf-8"))
    result = LearnerPredictor(args.run, args.boost).predict_candidates(payload["history"], payload["candidates"])
    Path(args.output).write_text(json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8")
