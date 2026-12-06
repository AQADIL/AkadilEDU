import hashlib
from collections import defaultdict

import numpy as np
import pandas as pd


def load_interactions(path):
    raw = pd.read_csv(path, encoding="latin1", low_memory=False)
    required = {"user_id", "order_id", "problem_id", "skill_id", "correct"}
    if not required.issubset(raw.columns):
        raise ValueError(f"Missing columns: {sorted(required - set(raw.columns))}")
    if raw.duplicated(["user_id", "order_id"]).any():
        raise ValueError("Duplicate events: use the corrected collapsed source")
    keep = raw[list(required)].notna().all(axis=1) & raw.correct.isin([0, 1])
    if "answer_type" in raw:
        keep &= raw.answer_type.ne("open_response")
    frame = raw.loc[keep, sorted(required)].copy()
    frame["learner"] = frame.user_id.astype(str).map(
        lambda value: hashlib.sha256(value.encode()).hexdigest()[:24]
    )
    frame["skill"] = frame.skill_id.astype(str)
    frame["question"] = frame.problem_id.astype(str)
    frame["correct"] = frame.correct.astype(np.int64)
    frame = frame.sort_values(["learner", "order_id"], kind="stable").reset_index(drop=True)
    frame = frame[["learner", "order_id", "skill", "question", "correct"]]
    frame["row"] = np.arange(len(frame))
    audit = {"raw_rows": len(raw), "retained_rows": len(frame),
             "excluded_rows": len(raw) - len(frame), "learners": frame.learner.nunique(),
             "skill_bundles": frame.skill.nunique(), "questions": frame.question.nunique(),
             "correct_rate": float(frame.correct.mean())}
    return frame, audit


def split_learners(frame, seed):
    learners = np.array(sorted(frame.learner.unique()))
    if len(learners) < 20:
        raise ValueError("At least 20 learners required for four disjoint partitions")
    np.random.default_rng(seed).shuffle(learners)
    a, b, c = (int(len(learners) * fraction) for fraction in (.7, .8, .9))
    groups = dict(zip(["train", "validation", "calibration", "test"],
                      np.split(learners, [a, b, c])))
    return {name: frame.loc[frame.learner.isin(ids)].copy() for name, ids in groups.items()}


def history_features(frame):
    features = []
    lengths = []
    for _, group in frame.groupby("learner", sort=False):
        skill_counts = defaultdict(lambda: [0, 0])
        question_counts = defaultdict(lambda: [0, 0])
        total = [0, 0]
        for row in group.itertuples():
            success, failure = skill_counts[row.skill]
            item_success, item_failure = question_counts[row.question]
            lengths.append(sum(total))
            features.append({"skill": row.skill, "question": row.question,
                             "skill_success": np.log1p(success), "skill_failure": np.log1p(failure),
                             "learner_success": np.log1p(total[0]), "learner_failure": np.log1p(total[1]),
                             "item_success": np.log1p(item_success), "item_failure": np.log1p(item_failure),
                             f"success:{row.skill}": np.log1p(success),
                             f"failure:{row.skill}": np.log1p(failure)})
            index = 0 if row.correct else 1
            skill_counts[row.skill][index] += 1
            question_counts[row.question][index] += 1
            total[index] += 1
    return features, np.asarray(lengths)


def sequence_windows(frame, vocabulary, length=128, context=32):
    if not 0 <= context < length:
        raise ValueError("Context must be shorter than the sequence window")
    windows = []
    stride = length - context
    for _, group in frame.groupby("learner", sort=False):
        skills = group.skill.map(vocabulary).fillna(0).to_numpy(dtype=np.int64)
        labels = group.correct.to_numpy(dtype=np.float32)
        interactions = 2 * skills + labels.astype(np.int64) + 1
        previous = np.concatenate(([0], interactions[:-1]))
        row_ids = group.row.to_numpy(dtype=np.int64)
        for start in range(0, len(group), stride):
            left, right = max(0, start - context), min(len(group), start + stride)
            mask = np.arange(left, right) >= start
            windows.append((previous[left:right], skills[left:right], labels[left:right],
                            row_ids[left:right], mask))
    return windows
