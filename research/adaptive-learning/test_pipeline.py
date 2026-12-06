import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

import numpy as np
import pandas as pd
import torch

from data import history_features, load_interactions, sequence_windows, split_learners
from model import KnowledgeTracer, collate, predict
from train import metrics, save_weights


def fixture():
    return pd.DataFrame([{"learner": f"learner-{learner}", "order_id": index,
                          "skill": str(index % 3), "question": str(index % 5),
                          "correct": index % 2, "row": learner * 9 + index}
                         for learner in range(30) for index in range(9)])


class PipelineTests(unittest.TestCase):
    def test_splits_are_disjoint_and_complete(self):
        frame = fixture()
        parts = split_learners(frame, 42)
        ids = [set(part.learner) for part in parts.values()]
        for index, left in enumerate(ids):
            for right in ids[index + 1:]:
                self.assertFalse(left & right)
        self.assertEqual(set.union(*ids), set(frame.learner))
        self.assertEqual(sum(map(len, parts.values())), len(frame))

    def test_splits_reproducible(self):
        first, second = split_learners(fixture(), 42), split_learners(fixture(), 42)
        for name in first:
            pd.testing.assert_frame_equal(first[name], second[name])

    def test_current_and_future_answers_cannot_change_current_features(self):
        frame = fixture().iloc[:9].copy()
        first, _ = history_features(frame)
        frame.loc[4:, "correct"] = 1 - frame.loc[4:, "correct"]
        second, _ = history_features(frame)
        self.assertEqual(first[:5], second[:5])
        self.assertNotEqual(first[5], second[5])

    def test_new_learner_history_is_empty(self):
        features, lengths = history_features(fixture())
        for index in range(0, 270, 9):
            self.assertEqual(lengths[index], 0)
            self.assertEqual(features[index]["learner_success"], 0)
            self.assertEqual(features[index]["learner_failure"], 0)

    def test_no_current_answer_in_neural_input(self):
        frame = fixture().iloc[:9].copy()
        vocabulary = {"0": 1, "1": 2, "2": 3}
        first = sequence_windows(frame, vocabulary)[0][0]
        frame.loc[4:, "correct"] = 1 - frame.loc[4:, "correct"]
        second = sequence_windows(frame, vocabulary)[0][0]
        np.testing.assert_array_equal(first[:5], second[:5])
        self.assertNotEqual(first[5], second[5])

    def test_overlapping_context_scores_each_event_once(self):
        windows = sequence_windows(fixture(), {"0": 1}, length=6, context=2)
        scored = np.concatenate([rows[mask] for _, _, _, rows, mask in windows])
        np.testing.assert_array_equal(np.sort(scored), np.arange(270))

    def test_invalid_context_rejected(self):
        with self.assertRaises(ValueError):
            sequence_windows(fixture(), {}, length=4, context=4)

    def test_padding_excluded_from_loss(self):
        windows = sequence_windows(fixture().iloc[:7], {"0": 1}, length=4, context=0)
        _, _, _, _, mask = collate(windows)
        self.assertEqual(int(mask.sum()), 7)

    def test_unknown_skill_uses_training_prior(self):
        model = KnowledgeTracer(1)
        windows = sequence_windows(fixture().iloc[:9], {})
        prediction = predict(model, windows, "cpu", 9, .61)
        np.testing.assert_allclose(prediction, .61)

    def test_neural_predictions_are_causal(self):
        torch.manual_seed(1)
        model = KnowledgeTracer(3).eval()
        previous = torch.tensor([[0, 1, 2, 3, 4]])
        changed = torch.tensor([[0, 1, 2, 6, 7]])
        targets = torch.ones_like(previous)
        with torch.inference_mode():
            first, second = model(previous, targets), model(changed, targets)
        torch.testing.assert_close(first[:, :3], second[:, :3])

    def test_checkpoint_roundtrip(self):
        model = KnowledgeTracer(3).eval()
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "model.pt"
            torch.save(model.state_dict(), path)
            restored = KnowledgeTracer(3).eval()
            restored.load_state_dict(torch.load(path, weights_only=True))
            previous, target = torch.zeros((1, 2), dtype=torch.long), torch.ones((1, 2), dtype=torch.long)
            with torch.inference_mode():
                torch.testing.assert_close(model(previous, target), restored(previous, target))

    def test_interrupted_save_preserves_previous_weights(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "model.pt"
            save_weights(path, {"weight": torch.tensor([1.])})
            original = path.read_bytes()
            def interrupted_write(state, temporary):
                temporary.write_bytes(b"incomplete")
                raise OSError("Simulated full disk")
            with patch("train.torch.save", side_effect=interrupted_write):
                with self.assertRaises(OSError):
                    save_weights(path, {"weight": torch.tensor([2.])})
            self.assertEqual(path.read_bytes(), original)
            torch.testing.assert_close(torch.load(path, weights_only=True)["weight"], torch.tensor([1.]))

    def test_loader_rejects_duplicate_events(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "events.csv"
            pd.DataFrame([{"user_id": 1, "order_id": 1, "problem_id": 1, "skill_id": 1, "correct": 1}] * 2).to_csv(path, index=False)
            with self.assertRaisesRegex(ValueError, "Duplicate"):
                load_interactions(path)

    def test_loader_filters_missing_skills_and_open_response(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "events.csv"
            rows = [{"user_id": 1, "order_id": i, "problem_id": 1, "skill_id": 1 if i else None,
                     "correct": 1, "answer_type": "open_response" if i == 1 else "algebra"} for i in range(3)]
            pd.DataFrame(rows).to_csv(path, index=False)
            frame, audit = load_interactions(path)
            self.assertEqual(len(frame), 1)
            self.assertEqual(audit["excluded_rows"], 2)

    def test_metrics_handles_one_class(self):
        result = metrics(np.ones(3), np.array([.8, .9, .6]))
        self.assertIsNone(result["auc"])
        self.assertTrue(np.isfinite(result["log_loss"]))

    def test_nonfinite_predictions_rejected(self):
        with self.assertRaises(ValueError):
            metrics(np.array([0, 1]), np.array([np.nan, .8]))


if __name__ == "__main__":
    unittest.main()
