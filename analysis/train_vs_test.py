"""Development ("training") versus held-out accuracy of the sentiment classifiers.

No model is trained on the review data, so the comparison that matters is whether the agent does as well on data
it was NOT designed on as on the development (pilot) set where its prompts were written. Two references are used:
- star-rating proxy (1-2 stars negative, 3 neutral, 4-5 positive) on the development set and the study sample,
  computed exactly as in stats_tests.py;
- human reference labels on the held-out test set (reports/tables/rq1_gold_metrics.csv).

Usage: python -m analysis.train_vs_test   ->   reports/tables/train_vs_test.csv
"""
import pandas as pd
from sklearn.metrics import accuracy_score, cohen_kappa_score, f1_score

from config import DATA_PROCESSED

TAB = DATA_PROCESSED.parent.parent / "reports" / "tables"
LABELS = ["negative", "neutral", "positive"]
SYSTEMS = {"LLM agent": "overall_sentiment", "VADER": "vader_label", "XLM-R": "xlmr_label"}


def star(r: int) -> str:
    return "negative" if r <= 2 else "neutral" if r == 3 else "positive"


def proxy_scores(folder, split: str) -> list[dict]:
    df = (pd.read_json(folder / "analyzer_results.jsonl", lines=True).drop_duplicates("review_id")[["review_id", "overall_sentiment"]]
          .merge(pd.read_csv(folder / "baseline_predictions.csv"), on="review_id")
          .merge(pd.read_csv(folder / "analysis_sample.csv")[["review_id", "rating"]], on="review_id"))
    truth = df["rating"].map(star)
    return [{"split": split, "reference": "star-rating proxy", "system": name, "n": len(df),
             "accuracy": accuracy_score(truth, df[col]),
             "macro_f1": f1_score(truth, df[col], labels=LABELS, average="macro"),
             "cohen_kappa": cohen_kappa_score(truth, df[col])} for name, col in SYSTEMS.items()]


def main():
    rows = proxy_scores(DATA_PROCESSED / "pilot", "development (pilot, prompts designed here)")
    rows += proxy_scores(DATA_PROCESSED, "study sample (new data)")
    gold = pd.read_csv(TAB / "rq1_gold_metrics.csv")
    rows += [{"split": "held-out test set", "reference": "human labels", **r} for r in gold.to_dict("records")]
    out = pd.DataFrame(rows).round(3)
    out.to_csv(TAB / "train_vs_test.csv", index=False)
    print(out.to_string(index=False))


if __name__ == "__main__":
    main()
