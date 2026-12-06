import argparse
import csv
import hashlib
import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
from matplotlib import pyplot as plt


def render(folder):
    result = json.loads((folder / "results.json").read_text(encoding="utf-8"))
    audit = json.loads((folder / "data-audit.json").read_text(encoding="utf-8"))
    selected = result["test"]["calibrated_blend"]
    names = {"global": "Global prior", "skill_prior": "Skill prior", "pfa": "PFA",
             "dkt_two_seed": "DKT ensemble", "selected_blend": "PFA + DKT", "calibrated_blend": "Calibrated PFA + DKT"}
    fields = ["model", "count", "auc", "log_loss", "brier", "accuracy", "ece"]
    with (folder / "metrics.csv").open("w", newline="", encoding="utf-8") as output:
        writer = csv.DictWriter(output, fieldnames=fields)
        writer.writeheader()
        for name, scores in result["test"].items():
            writer.writerow({"model": name, **{key: scores[key] for key in fields[1:]}})
    figure, axes = plt.subplots(1, 2, figsize=(12, 4.8), layout="constrained")
    for key, color in [("pfa", "#9aa5b5"), ("selected_blend", "#9070c4"), ("calibrated_blend", "#2262d8")]:
        bins = result["test"][key]["calibration_bins"]
        axes[0].plot([item["predicted"] for item in bins], [item["observed"] for item in bins],
                     marker="o", markersize=4, color=color, label=names[key])
    axes[0].plot([0, 1], [0, 1], linestyle="--", color="#777777", linewidth=1, label="Perfect calibration")
    axes[0].set(xlim=(0, 1), ylim=(0, 1), xlabel="Predicted correctness", ylabel="Observed correctness", title="Calibration on held-out learners")
    axes[0].legend(fontsize=8, frameon=False)
    labels = list(names)
    values = [result["test"][key]["log_loss"] for key in labels]
    axes[1].barh([names[key] for key in labels], values, color=["#2262d8" if key == "calibrated_blend" else "#c1cddd" for key in labels])
    axes[1].invert_yaxis()
    axes[1].set(xlim=(0, max(values) * 1.18), xlabel="Log loss (lower is better)", title="Identical test events for all models")
    for index, value in enumerate(values):
        axes[1].text(value + .008, index, f"{value:.3f}", va="center", fontsize=9)
    for axis in axes:
        axis.spines[["top", "right"]].set_visible(False)
    figure.suptitle(f"ASSISTments 2009-2010 · {audit['partitions']['test']['learners']} test learners · {selected['count']:,} events", fontsize=13)
    figure.savefig(folder / "evaluation.png", dpi=160, bbox_inches="tight")
    plt.close(figure)
    card = {
        "name": "Sana learner response model v0.1",
        "target": "Next first-attempt correctness, not direct mastery or learning gain",
        "architecture": {"pfa_weight": 1 - result["chosen_neural_weight"], "dkt_weight": result["chosen_neural_weight"],
                         "dkt_seeds": [42, 43], "hidden_size": 96, "calibration": "Platt scaling on separate learners"},
        "data": audit,
        "test_metrics": {key: value for key, value in selected.items() if key != "calibration_bins"},
        "intervals": result["learner_bootstrap"],
        "intended_use": "Offline research of learner response prediction; later domain validation required",
        "not_validated_for": ["Kazakhstan UNT learners", "Chat or task solving", "Exam score guarantees", "Optimal learning plans", "Learning gains"],
        "uncertainty": result["confidence"],
        "failure_modes": result["limitations"] + ["Very high confidence is sparse and can be wrong", "Sparse and unseen skills require additional evidence", "The neural-only model did not outperform PFA on this split"],
        "fallback": "Unknown skills return no trained estimate; limited observed history is explicitly marked",
        "production_connected": False,
    }
    (folder / "model-card.json").write_text(json.dumps(card, indent=2, ensure_ascii=False), encoding="utf-8")
    lines = [card["name"], "", result["scope"],
             f"Rows: {audit['retained_rows']}; learners: {audit['learners']}; skill bundles: {audit['skill_bundles']}",
             f"Test: {audit['partitions']['test']['learners']} distinct learners, {selected['count']} responses",
             f"Selected blend: PFA {1-result['chosen_neural_weight']:.0%}, DKT {result['chosen_neural_weight']:.0%}; separate calibration", ""]
    for key, values in result["test"].items():
        lines.append(f"{names[key]:24} AUC {values['auc']:.4f} | accuracy {values['accuracy']:.2%} | log loss {values['log_loss']:.4f} | Brier {values['brier']:.4f}")
    lines.extend(["", f"Learner-bootstrap AUC 95% interval: {result['learner_bootstrap']['auc_95']}",
                  "High-confidence coverage is selective; confidence is not guaranteed correctness."])
    for threshold, values in result["confidence"].items():
        accuracy = "n/a" if values["accuracy"] is None else f"{values['accuracy']:.2%}"
        lines.append(f"Confidence >= {threshold}: {values['count']} events, coverage {values['coverage']:.2%}, observed accuracy {accuracy}")
    lines.extend(["", "No final-test tuning was performed. External benchmark scores do not establish AkadilEDU effectiveness.",
                  "The core predicts future answers. Chat, video retrieval and learning plans are separate components.",
                  "", "Source: " + str(audit["source"]), "", "Local commands (from research/adaptive-learning):",
                  ".venv/Scripts/python -m unittest -v test_pipeline",
                  ".venv/Scripts/python integration_check.py --data data/assistments.csv --run runs/assist09-complete",
                  ".venv/Scripts/python infer.py --run runs/assist09-complete --input <request.json> --output <predictions.json>"])
    (folder / "summary.txt").write_text("\n".join(lines) + "\n", encoding="utf-8")
    artifacts = {path.name: {"sha256": hashlib.sha256(path.read_bytes()).hexdigest(), "bytes": path.stat().st_size}
                 for path in folder.iterdir() if path.is_file() and path.name != "artifacts.json"}
    (folder / "artifacts.json").write_text(json.dumps(artifacts, indent=2), encoding="utf-8")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", required=True)
    arguments = parser.parse_args()
    render(Path(arguments.run))
