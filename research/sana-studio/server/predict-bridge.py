import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "adaptive-learning"))
from infer import LearnerPredictor
import torch

parser = argparse.ArgumentParser()
parser.add_argument("--run", required=True)
parser.add_argument("--boost")
args = parser.parse_args()
torch.set_num_threads(2)
payload = json.load(sys.stdin)
result = LearnerPredictor(args.run, args.boost).predict_candidates(payload["history"], payload["candidates"])
sys.stdout.write(json.dumps(result, ensure_ascii=False))
