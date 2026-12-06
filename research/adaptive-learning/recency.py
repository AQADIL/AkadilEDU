from collections import defaultdict, deque

import numpy as np


def recency_features(frame, vocabulary):
    output = []
    for _, group in frame.groupby("learner", sort=False):
        skills = defaultdict(lambda: {"answers": [], "last": None, "streak": 0})
        items = defaultdict(list)
        recent = deque(maxlen=10)
        total_correct = 0
        for index, row in enumerate(group.itertuples()):
            state = skills[row.skill]
            answers = state["answers"]
            item = items[row.question]
            success = sum(answers)
            output.append([
                vocabulary.get(row.skill, np.nan),
                np.log1p(index), (total_correct + 1) / (index + 2),
                np.log1p(len(answers)), (success + 1) / (len(answers) + 2),
                np.log1p(success), np.log1p(len(answers) - success),
                np.mean(answers[-3:]) if answers else np.nan,
                np.mean(answers[-8:]) if answers else np.nan,
                answers[-1] if answers else np.nan, state["streak"],
                np.log1p(index - state["last"]) if state["last"] is not None else np.nan,
                np.mean(recent) if recent else np.nan,
                np.log1p(len(item)), (sum(item) + 1) / (len(item) + 2),
            ])
            correct = int(row.correct)
            state["streak"] = max(0, state["streak"]) + 1 if correct else min(0, state["streak"]) - 1
            state["last"] = index
            answers.append(correct)
            item.append(correct)
            recent.append(correct)
            total_correct += correct
    return np.asarray(output, dtype=np.float64)
