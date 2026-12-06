import argparse
import copy
import hashlib
import json
import os
import platform
import random
import shutil
import time
from pathlib import Path

import joblib
import numpy as np
import sklearn
import torch
from sklearn.feature_extraction import DictVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, log_loss, roc_auc_score
from torch.nn import functional as functional

from data import history_features, load_interactions, sequence_windows, split_learners
from model import KnowledgeTracer, collate, predict


def save_json(path, value):
    temporary = path.with_suffix(path.suffix + ".pending")
    temporary.write_text(json.dumps(value, indent=2, ensure_ascii=False, allow_nan=False), encoding="utf-8")
    temporary.replace(path)


def save_weights(path, state):
    temporary = path.with_suffix(path.suffix + ".pending")
    torch.save(state, temporary)
    temporary.replace(path)


def metrics(labels, probability):
    probability = np.clip(np.asarray(probability), 1e-7, 1 - 1e-7)
    if not np.isfinite(probability).all():
        raise ValueError("Non-finite predictions")
    bins = []
    error = 0.0
    for index in range(10):
        mask = (probability >= index / 10) & (probability < (index + 1) / 10)
        if mask.any():
            predicted, observed = float(probability[mask].mean()), float(np.asarray(labels)[mask].mean())
            error += mask.mean() * abs(predicted - observed)
            bins.append({"lower": index / 10, "count": int(mask.sum()),
                         "predicted": predicted, "observed": observed})
    return {"count": len(labels), "auc": float(roc_auc_score(labels, probability)) if len(set(labels)) > 1 else None,
            "log_loss": float(log_loss(labels, probability, labels=[0, 1])),
            "brier": float(brier_score_loss(labels, probability)),
            "accuracy": float(accuracy_score(labels, probability >= .5)),
            "ece": float(error), "calibration_bins": bins}


def bootstrap(frame, probability, repetitions=200):
    groups = list(frame.groupby("learner", sort=False).indices.values())
    rng = np.random.default_rng(934)
    auc, brier = [], []
    labels = frame.correct.to_numpy()
    for _ in range(repetitions):
        indices = np.concatenate([groups[i] for i in rng.integers(0, len(groups), len(groups))])
        y, p = labels[indices], probability[indices]
        if len(set(y)) > 1:
            auc.append(roc_auc_score(y, p))
        brier.append(brier_score_loss(y, p))
    return {"unit": "learner", "resamples": repetitions,
            "auc_95": np.quantile(auc, [.025, .975]).tolist() if auc else None,
            "brier_95": np.quantile(brier, [.025, .975]).tolist()}


def confidence_report(labels, probability):
    labels = np.asarray(labels)
    output = {}
    for threshold in [.8, .9, .95, .99]:
        mask = np.maximum(probability, 1 - probability) >= threshold
        output[str(threshold)] = {"count": int(mask.sum()), "coverage": float(mask.mean()),
                                  "accuracy": float(np.mean((probability[mask] >= .5) == labels[mask])) if mask.any() else None}
    return output


def train_neural(train, validation, vocabulary, total_rows, prior, args, seed, output):
    random.seed(seed)
    np.random.seed(seed)
    torch.manual_seed(seed)
    if args.device == "cuda" and not torch.cuda.is_available():
        raise ValueError("CUDA requested but this PyTorch installation has no available CUDA device")
    device = torch.device(args.device)
    model = KnowledgeTracer(len(vocabulary)).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=.001, weight_decay=1e-4)
    train_windows = sequence_windows(train, vocabulary)
    validation_windows = sequence_windows(validation, vocabulary)
    best, stale, best_state = float("inf"), 0, None
    history = []
    rng = np.random.default_rng(seed)
    for epoch in range(1, args.epochs + 1):
        started = time.perf_counter()
        model.train()
        order = rng.permutation(len(train_windows))
        cumulative_loss, examples = 0.0, 0
        for start in range(0, len(order), 64):
            batch = [train_windows[index] for index in order[start:start + 64]]
            previous, target, labels, _, mask = collate(batch)
            previous, target, labels, mask = (value.to(device) for value in (previous, target, labels, mask))
            optimizer.zero_grad(set_to_none=True)
            logits = model(previous, target)
            loss = functional.binary_cross_entropy_with_logits(logits[mask], labels[mask])
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            count = int(mask.sum())
            cumulative_loss += float(loss.detach()) * count
            examples += count
        probability = predict(model, validation_windows, device, total_rows, prior)[validation.row.to_numpy()]
        score = metrics(validation.correct.to_numpy(), probability)
        record = {"epoch": epoch, "train_loss": cumulative_loss / examples,
                  "validation_log_loss": score["log_loss"], "validation_auc": score["auc"],
                  "seconds": time.perf_counter() - started}
        history.append(record)
        save_json(output / f"dkt-{seed}-history.json", history)
        print(json.dumps({"model": f"dkt-{seed}", **record}), flush=True)
        if score["log_loss"] < best - 1e-5:
            best, stale = score["log_loss"], 0
            best_state = copy.deepcopy(model.cpu().state_dict())
            save_weights(output / f"dkt-{seed}.pt", best_state)
            model.to(device)
        else:
            stale += 1
        if stale >= 3:
            break
    model.load_state_dict(best_state)
    model.to(device)
    return model, history


def run(args):
    output = Path(args.output)
    existing = output.parent
    while not existing.exists():
        existing = existing.parent
    if shutil.disk_usage(existing).free < 256 * 1024 * 1024:
        raise OSError("At least 256 MiB free disk space required before starting training")
    output.mkdir(parents=True, exist_ok=False)
    started = time.perf_counter()
    torch.set_num_threads(args.threads)
    torch.use_deterministic_algorithms(True)
    torch.backends.cudnn.benchmark = False
    protocol = json.loads(Path(__file__).with_name("protocol.json").read_text(encoding="utf-8"))
    protocol["actual_epochs_limit"] = args.epochs
    save_json(output / "protocol.json", protocol)
    frame, audit = load_interactions(args.data)
    partitions = split_learners(frame, 42)
    train, validation, calibration, test = [partitions[name] for name in ("train", "validation", "calibration", "test")]
    digest = hashlib.sha256(Path(args.data).read_bytes()).hexdigest()
    split_manifest = {name: sorted(part.learner.unique().tolist()) for name, part in partitions.items()}
    save_json(output / "splits.json", split_manifest)
    save_json(output / "data-audit.json", {**audit, "sha256": digest,
        "partitions": {name: {"learners": part.learner.nunique(), "rows": len(part)} for name, part in partitions.items()},
        "source": os.environ.get("ASSIST_SOURCE_PAGE"), "terms": "Official portal states free to use; cite exact dataset URL and Feng et al. (2009). No standardized license asserted.",
        "domain": "US mathematics tutoring 2009-2010, not Kazakhstan UNT", "download_url": os.environ.get("ASSIST_DATA_URL")})
    save_json(output / "environment.json", {"python": platform.python_version(), "platform": platform.platform(),
        "torch": torch.__version__, "numpy": np.__version__, "sklearn": sklearn.__version__,
        "device": args.device, "threads": args.threads, "arguments": vars(args)})
    print(json.dumps({"phase": "data_ready", **audit}), flush=True)
    prior = float(train.correct.mean())
    skill_stats = train.groupby("skill").correct.agg(["sum", "count"])
    skill_prior = ((skill_stats["sum"] + 10 * prior) / (skill_stats["count"] + 10)).to_dict()
    vocabulary = {skill: index + 1 for index, skill in enumerate(sorted(train.skill.unique()))}
    save_json(output / "vocabulary.json", vocabulary)
    save_json(output / "priors.json", {"global": prior, "skill": skill_prior})
    train_features, _ = history_features(train)
    validation_features, _ = history_features(validation)
    vectorizer = DictVectorizer(dtype=np.float64)
    x_train = vectorizer.fit_transform(train_features)
    if max(x_train.shape + (x_train.nnz,)) >= np.iinfo(np.int32).max:
        raise ValueError("Training matrix exceeds the selected solver's index capacity")
    x_train.indices = x_train.indices.astype(np.int32)
    x_train.indptr = x_train.indptr.astype(np.int32)
    x_validation = vectorizer.transform(validation_features)
    candidates = {}
    logistic_best, logistic_model = float("inf"), None
    for strength in [.1, 1., 10.]:
        model = LogisticRegression(C=strength, solver="liblinear", max_iter=500, random_state=42)
        model.fit(x_train, train.correct.to_numpy())
        probability = model.predict_proba(x_validation)[:, 1]
        score = metrics(validation.correct.to_numpy(), probability)
        candidates[f"pfa_C{strength}"] = score
        print(json.dumps({"model": f"pfa_C{strength}", "validation_auc": score["auc"], "validation_log_loss": score["log_loss"]}), flush=True)
        if score["log_loss"] < logistic_best:
            logistic_best, logistic_model = score["log_loss"], model
    joblib.dump({"vectorizer": vectorizer, "model": logistic_model}, output / "pfa.joblib")
    pfa_val = logistic_model.predict_proba(x_validation)[:, 1]
    neural_models = []
    for seed in [42, 43]:
        model, history = train_neural(train, validation, vocabulary, len(frame), prior, args, seed, output)
        neural_models.append(model)
        best_record = min(history, key=lambda item: item["validation_log_loss"])
        candidates[f"dkt_{seed}"] = best_record
    def neural_probability(part):
        windows = sequence_windows(part, vocabulary)
        return np.mean([predict(model, windows, args.device, len(frame), prior)[part.row.to_numpy()]
                        for model in neural_models], axis=0)
    neural_val = neural_probability(validation)
    blends = {weight: metrics(validation.correct.to_numpy(), (1 - weight) * pfa_val + weight * neural_val)
              for weight in [0., .25, .5, .75, 1.]}
    weight = min(blends, key=lambda value: blends[value]["log_loss"])
    candidates["ensemble_weights"] = blends
    candidates["chosen_neural_weight"] = weight
    save_json(output / "validation-selection.json", candidates)
    calibration_features, _ = history_features(calibration)
    pfa_cal = logistic_model.predict_proba(vectorizer.transform(calibration_features))[:, 1]
    cal_probability = (1 - weight) * pfa_cal + weight * neural_probability(calibration)
    def logits(probability):
        p = np.clip(probability, 1e-6, 1 - 1e-6)
        return np.log(p / (1 - p)).reshape(-1, 1)
    calibrator = LogisticRegression(C=100, solver="lbfgs", max_iter=500)
    calibrator.fit(logits(cal_probability), calibration.correct.to_numpy())
    joblib.dump(calibrator, output / "calibrator.joblib")
    save_json(output / "selection-locked.json", {"neural_weight": weight,
        "calibration_coefficient": calibrator.coef_.tolist(), "calibration_intercept": calibrator.intercept_.tolist(),
        "test_evaluation_started": False})
    test_started = time.perf_counter()
    test_features, lengths = history_features(test)
    pfa_test = logistic_model.predict_proba(vectorizer.transform(test_features))[:, 1]
    dkt_test = neural_probability(test)
    blended = (1 - weight) * pfa_test + weight * dkt_test
    calibrated = calibrator.predict_proba(logits(blended))[:, 1]
    probabilities = {"global": np.full(len(test), prior),
                     "skill_prior": test.skill.map(skill_prior).fillna(prior).to_numpy(),
                     "pfa": pfa_test, "dkt_two_seed": dkt_test,
                     "selected_blend": blended, "calibrated_blend": calibrated}
    labels = test.correct.to_numpy()
    scores = {name: metrics(labels, probability) for name, probability in probabilities.items()}
    by_history = {}
    for lower, upper in [(0, 5), (5, 20), (20, 100), (100, 1000000)]:
        mask = (lengths >= lower) & (lengths < upper)
        if mask.any():
            by_history[f"{lower}-{upper - 1}"] = metrics(labels[mask], calibrated[mask])
    by_skill = {skill: metrics(labels[indices], calibrated[indices])
                for skill, indices in test.groupby("skill", sort=False).indices.items() if len(indices) >= 50}
    report = {"scope": protocol["scope"], "selection": "Locked using validation and calibration learners before final test",
              "data_sha256": digest, "test": scores, "chosen_neural_weight": weight,
              "learner_bootstrap": bootstrap(test, calibrated), "history_groups": by_history,
              "skill_groups": by_skill, "confidence": confidence_report(labels, calibrated),
              "test_evaluation_seconds": time.perf_counter() - test_started,
              "total_seconds": time.perf_counter() - started,
              "unknown_test_skill_fraction": float((~test.skill.isin(vocabulary)).mean()),
              "limitations": protocol["limitations"]}
    save_json(output / "results.json", report)
    np.savez_compressed(output / "test-predictions.npz", labels=labels, rows=test.row.to_numpy(), **probabilities)
    print(json.dumps({"phase": "complete", "output": str(output), "test": {name: {k: v for k, v in score.items() if k != "calibration_bins"} for name, score in scores.items()}}), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--epochs", type=int, default=16)
    parser.add_argument("--threads", type=int, default=4)
    parser.add_argument("--device", choices=["cpu", "cuda"], default="cpu")
    arguments = parser.parse_args()
    if arguments.epochs < 1 or arguments.threads < 1:
        parser.error("epochs and threads must be positive")
    run(arguments)
