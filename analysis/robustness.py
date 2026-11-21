"""Robustness checks requested in the final-report review.

1. Representativeness of the 400-review test set against the 2,000-review study sample.
2. Dependence between reviews of the same app: intraclass correlation (ICC) and design effect.
3. RQ1 with app fixed effects (aspect effect net of which app was reviewed).
4. RQ2 at the app level (categories contain only 1-2 apps each).
5. Aspect labels: any-aspect match and accuracy after merging overlapping categories.
6. RQ3 by whether any official guidance was retrieved.

Usage: python -m analysis.robustness   (writes reports/tables/robustness_*.csv)
"""
import json

import numpy as np
import pandas as pd
import statsmodels.api as sm
import statsmodels.formula.api as smf
from scipy import stats

from config import ASPECTS, DATA_PROCESSED, DATA_RAW, ROOT

TAB = ROOT / "reports" / "tables"
rows = []


def out(section, measure, value):
    rows.append({"section": section, "measure": measure, "value": value})
    print(f"[{section}] {measure}: {value}")


def icc_oneway(df, group, y):
    """ANOVA estimator of ICC(1) with unequal group sizes."""
    g = df.groupby(group)[y]
    k, n = g.ngroups, len(df)
    ni = g.size().values
    grand = df[y].mean()
    msb = (ni * (g.mean().values - grand) ** 2).sum() / (k - 1)
    msw = ((df[y] - g.transform("mean")) ** 2).sum() / (n - k)
    n0 = (n - (ni ** 2).sum() / n) / (k - 1)
    return (msb - msw) / (msb + (n0 - 1) * msw), n / k


sample = pd.read_csv(DATA_PROCESSED / "analysis_sample.csv")
gold = pd.read_excel(DATA_PROCESSED / "gold_set_reviewer1.xlsx")
raw = pd.read_csv(sorted(DATA_RAW.glob("playstore_reviews_*window*.csv"))[-1])
res = pd.read_json(DATA_PROCESSED / "analyzer_results.jsonl", lines=True).drop_duplicates("review_id", keep="last")
res = res[res["review_id"].isin(sample["review_id"])].merge(sample[["review_id", "app_name", "service_category", "rating"]], on="review_id")

# 1. representativeness --------------------------------------------------------------------------
test = sample[sample["review_id"].isin(gold["review_id"])]
for var in ["app_name", "rating"]:
    obs = test[var].value_counts().sort_index()
    exp = sample[var].value_counts(normalize=True).reindex(obs.index) * len(test)
    chi2, p = stats.chisquare(obs, exp)
    out("representativeness", f"test vs study sample, {var}: chi2({len(obs) - 1})", f"{chi2:.2f}, p = {p:.3f}")
    pd.DataFrame({"test_pct": (obs / len(test) * 100).round(1),
                  "study_pct": (sample[var].value_counts(normalize=True) * 100).round(1)}).to_csv(TAB / f"robustness_repr_{var}.csv")
out("representativeness", "mean rating test / study", f"{test['rating'].mean():.2f} / {sample['rating'].mean():.2f}")
star = lambda r: "negative" if r <= 2 else ("neutral" if r == 3 else "positive")
g2 = gold.merge(sample[["review_id", "rating"]], on="review_id")
out("representativeness", "human label vs star-proxy agreement", f"{(g2['label_sentiment'] == g2['rating'].map(star)).mean():.3f}")

# 2. dependence within apps ------------------------------------------------------------------------
icc_r, m_r = icc_oneway(raw.dropna(subset=["rating"]), "app_name", "rating")
out("dependence", "ICC rating within app (all reviews)", f"{icc_r:.3f}")
asp = res[res["relevant"] & res["aspects"].map(len).gt(0)].copy()
asp["primary_aspect"] = asp["aspects"].map(lambda a: a[0]["aspect"])
asp["neg"] = asp["aspects"].map(lambda a: a[0]["sentiment"] == "negative").astype(int)
icc_n, m_n = icc_oneway(asp, "app_name", "neg")
deff = 1 + (m_n - 1) * icc_n
out("dependence", "ICC negativity within app (RQ1 sample)", f"{icc_n:.3f}")
out("dependence", "RQ1 design effect / effective n", f"{deff:.2f} / {len(asp) / deff:.0f} (of {len(asp)})")
g_test = gold.copy()
g_test["neg"] = (g_test["label_sentiment"] == "negative").astype(int)
icc_g, m_g = icc_oneway(g_test, "app_name", "neg")
out("dependence", "RQ4 design effect / effective n (human negativity within app)", f"{1 + (m_g - 1) * icc_g:.2f} / {len(g_test) / (1 + (m_g - 1) * icc_g):.0f}")

# 3. RQ1 with app fixed effects --------------------------------------------------------------------
X = pd.DataFrame([{a: int(any(x["aspect"] == a for x in al)) for a in ASPECTS} for al in asp["aspects"]], index=asp.index)
X = X.loc[:, X.sum() >= 10].drop(columns=["other"], errors="ignore")
y = (asp["overall_sentiment"] == "negative").astype(int)
apps = pd.get_dummies(asp["app_name"], drop_first=True, dtype=int)
base = sm.Logit(y, sm.add_constant(apps)).fit(disp=0)
full = sm.Logit(y, sm.add_constant(pd.concat([X, apps], axis=1))).fit(disp=0, method="bfgs", maxiter=2000)
lr = 2 * (full.llf - base.llf)
out("rq1_app_fe", f"LR test, aspects given app: chi2({X.shape[1]})", f"{lr:.2f}, p = {stats.chi2.sf(lr, X.shape[1]):.2e}")
fe = pd.DataFrame({"odds_ratio": np.exp(full.params), "ci_low": np.exp(full.conf_int()[0]), "ci_high": np.exp(full.conf_int()[1]), "p": full.pvalues}).loc[X.columns]
fe.round(3).to_csv(TAB / "robustness_rq1_app_fixed_effects.csv")
print(fe.round(3))

# 4. RQ2 at the app level ----------------------------------------------------------------------------
app_means = raw.groupby(["service_category", "app_name"])["rating"].mean().reset_index()
f, p = stats.f_oneway(*[g["rating"].values for _, g in app_means.groupby("service_category")])
out("rq2_app_level", "ANOVA on 8 app means by category: F(4, 3)", f"{f:.2f}, p = {p:.3f}")
mm = smf.mixedlm("rating ~ C(service_category)", raw.dropna(subset=["rating"]), groups="app_name").fit(reml=True)
wald = mm.wald_test("C(service_category)[T.health] = C(service_category)[T.identity_documents] = C(service_category)[T.payments] = C(service_category)[T.transport] = 0", scalar=True)
out("rq2_app_level", "mixed model (app random intercept), Wald test of category", f"chi2 = {float(wald.statistic):.2f}, p = {float(wald.pvalue):.3f}")
out("rq2_app_level", "share of rating variance between apps (ICC)", f"{icc_r:.3f}")

# 5. aspect labels -------------------------------------------------------------------------------
ga = gold[gold["label_primary_aspect"].isin(ASPECTS)][["review_id", "label_primary_aspect"]].merge(asp[["review_id", "primary_aspect", "aspects"]], on="review_id")
out("aspect", "n comparable", len(ga))
out("aspect", "primary-aspect accuracy", f"{(ga['primary_aspect'] == ga['label_primary_aspect']).mean():.3f}")
anym = ga.apply(lambda r: r["label_primary_aspect"] in [x["aspect"] for x in r["aspects"]], axis=1).mean()
out("aspect", "human aspect among any agent aspect", f"{anym:.3f}")
merge = {"app_update_bugs": "technical_failure", "server_downtime_performance": "technical_failure",
         "other": "general_experience", "ui_usability": "general_experience"}
mg = lambda s: s.map(lambda a: merge.get(a, a))
out("aspect", "accuracy with merged categories (8 groups)", f"{(mg(ga['primary_aspect']) == mg(ga['label_primary_aspect'])).mean():.3f}")
per = ga.groupby("label_primary_aspect").apply(lambda d: pd.Series({"n": len(d), "recall": (d["primary_aspect"] == d.name).mean()}))
per.round(3).to_csv(TAB / "robustness_aspect_recall.csv")
print(per.round(3))

# 6. RQ3 by guidance availability ---------------------------------------------------------------------
ab = pd.DataFrame([json.loads(l) for l in (DATA_PROCESSED / "rq4_ablation.jsonl").open(encoding="utf-8")])
for has, d in ab.groupby(ab["n_hits"] > 0):
    tag = "with guidance" if has else "no guidance"
    out("rq3", f"{tag}: n, claim-free RAG / no-RAG",
        f"{len(d)}, {(d['rag_unsupported_claims'] == 0).mean():.2f} / {(d['no_rag_unsupported_claims'] == 0).mean():.2f}")

# 7. RQ4 clustered by app ------------------------------------------------------------------------------
preds = pd.read_csv(DATA_PROCESSED / "baseline_predictions.csv")
d = gold[["review_id", "app_name", "label_sentiment", "label_language"]].merge(
    res[["review_id", "overall_sentiment"]], on="review_id").merge(preds, on="review_id")
for c, col in [("agent", "overall_sentiment"), ("xlmr", "xlmr_label"), ("vader", "vader_label")]:
    d[c] = d[col] == d["label_sentiment"]
per_app = d.groupby("app_name")[["agent", "xlmr", "vader"]].mean().round(3)
per_app.to_csv(TAB / "robustness_rq4_by_app.csv")
out("rq4_cluster", "apps where agent > XLM-R / > VADER", f"{(per_app.agent > per_app.xlmr).sum()} / {(per_app.agent > per_app.vader).sum()} of 8")
rng = np.random.default_rng(42)
groups = {k: v for k, v in d.groupby("app_name")}
names = list(groups)
dx, dv = [], []
for _ in range(5000):
    s = pd.concat([groups[x] for x in rng.choice(names, len(names))])
    dx.append(s["agent"].mean() - s["xlmr"].mean())
    dv.append(s["agent"].mean() - s["vader"].mean())
out("rq4_cluster", "app-cluster bootstrap 95% CI, accuracy difference vs XLM-R", str(np.round(np.percentile(dx, [2.5, 97.5]), 3)))
out("rq4_cluster", "app-cluster bootstrap 95% CI, accuracy difference vs VADER", str(np.round(np.percentile(dv, [2.5, 97.5]), 3)))
# reweight the language-stratified test set to the eligible population mix (12.5% non-English)
en = d["label_language"].eq("english")
for c in ["agent", "xlmr", "vader"]:
    out("rq4_reweighted", f"{c} accuracy at population language mix", f"{0.875 * d.loc[en, c].mean() + 0.125 * d.loc[~en, c].mean():.3f}")

# 8. intra-rater reliability (annotator re-labelled 80 reviews blind to the original labels) ------------
rl_file = DATA_PROCESSED / "relabel_check_rohan.xlsx"
if rl_file.exists():
    from sklearn.metrics import cohen_kappa_score
    rl = pd.read_excel(rl_file, sheet_name="relabel")[["review_id", "label_sentiment", "label_primary_aspect"]].dropna()
    m = rl.merge(gold[["review_id", "label_sentiment", "label_primary_aspect"]], on="review_id", suffixes=("_2", "_1"))
    for f in ["label_sentiment", "label_primary_aspect"]:
        out("intra_rater", f"{f}: n, agreement, kappa",
            f"{len(m)}, {(m[f + '_1'] == m[f + '_2']).mean():.3f}, {cohen_kappa_score(m[f + '_1'], m[f + '_2']):.3f}")
    a1, a2 = mg(m["label_primary_aspect_1"]), mg(m["label_primary_aspect_2"])
    out("intra_rater", "aspect, merged categories: agreement, kappa", f"{(a1 == a2).mean():.3f}, {cohen_kappa_score(a1, a2):.3f}")

pd.DataFrame(rows).to_csv(TAB / "robustness_summary.csv", index=False)
