import unittest
import numpy as np
import pandas as pd
from recency import recency_features


class RecencyTests(unittest.TestCase):
    def frame(self):
        return pd.DataFrame([{"learner":"fixture", "skill":"42", "question":str(i), "correct":value} for i,value in enumerate([1,0,1,1])])

    def test_current_and_future_labels_cannot_change_current_features(self):
        original=self.frame()
        changed=original.copy()
        changed.loc[2:,"correct"]=0
        first=recency_features(original,{"42":0})
        second=recency_features(changed,{"42":0})
        np.testing.assert_allclose(first[:3],second[:3],equal_nan=True)
        self.assertFalse(np.array_equal(first[3],second[3],equal_nan=True))

    def test_cold_start_has_no_observed_answers(self):
        row=recency_features(self.frame(),{"42":0})[0]
        self.assertEqual(row[1],0)
        self.assertEqual(row[4],.5)
        self.assertTrue(np.isnan(row[9]))

    def test_learner_histories_do_not_mix(self):
        frame=self.frame()
        other=frame.copy()
        other["learner"]="other"
        together=pd.concat([frame,other],ignore_index=True)
        values=recency_features(together,{"42":0})
        np.testing.assert_allclose(values[:4],values[4:],equal_nan=True)

    def test_unknown_skills_remain_missing_categories(self):
        values=recency_features(self.frame(),{})
        self.assertTrue(np.isnan(values[:,0]).all())


if __name__ == "__main__":
    unittest.main()
