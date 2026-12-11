"""Evaluate VeriCV verdicts against a hand-labelled claim set. Run: python -m eval.evaluate"""
import json
import os
from pathlib import Path

HERE = Path(__file__).parent


def metrics(gold: list[str], pred: list[str], pos: str = "supported") -> dict:
    tp = sum(g == pos and p == pos for g, p in zip(gold, pred))
    fp = sum(g != pos and p == pos for g, p in zip(gold, pred))
    fn = sum(g == pos and p != pos for g, p in zip(gold, pred))
    tn = len(gold) - tp - fp - fn
    prec = tp / (tp + fp) if tp + fp else 0.0
    rec = tp / (tp + fn) if tp + fn else 0.0
    return {"tp": tp, "fp": fp, "fn": fn, "tn": tn, "accuracy": (tp + tn) / len(gold) if gold else 0.0,
            "precision": prec, "recall": rec, "f1": 2 * prec * rec / (prec + rec) if prec + rec else 0.0}


def report(title: str, cases: list[dict], results: list[dict], supported_verdicts: set[str]) -> str:
    gold = [c["label"] for c in cases]
    pred = ["supported" if r["verdict"] in supported_verdicts else "unsupported" for r in results]
    m = metrics(gold, pred)
    lines = [f"## {title}", "",
             "| | predicted supported | predicted unsupported |", "|---|---|---|",
             f"| **gold supported** | {m['tp']} (TP) | {m['fn']} (FN) |",
             f"| **gold unsupported** | {m['fp']} (FP) | {m['tn']} (TN) |", "",
             f"Accuracy **{m['accuracy']:.2f}**, Precision **{m['precision']:.2f}**, "
             f"Recall **{m['recall']:.2f}**, F1 **{m['f1']:.2f}** (n = {len(gold)}, positive class = supported)", "",
             "Mismatches:", "", "| case | gold | verdict | conf | claim | note |", "|---|---|---|---|---|---|"]
    lines += [f"| {c['id']} | {g} | {r['verdict']} | {r['confidence']:.2f} | {c['claim']['text']} | {c['note']} |"
              for c, r, g, p in zip(cases, results, gold, pred) if g != p] or ["| - | | | | none | |"]
    return "\n".join(lines) + "\n"


def main():
    for k in ("LLM_BASE_URL", "LLM_MODEL"):  # evaluate the offline rule-based scorer only
        os.environ.pop(k, None)
    from app import llm
    from app.agents.coordinator import PARTIAL, VERIFIED, coordinate

    cases = json.loads((HERE / "labelled_claims.json").read_text(encoding="utf-8"))
    results = []
    for c in cases:
        claim = {**c["claim"], "id": c["id"]}
        results += coordinate([claim], c["evidence"], {c["id"]: c["flags"]} if c.get("flags") else {})

    mode = "LLM + Sentence-BERT" if llm.enabled() else "Rules + Sentence-BERT (all-MiniLM-L6-v2), no LLM"
    out = (f"# VeriCV evaluation\n\nMode: {mode}. Labelled set: `eval/labelled_claims.json` "
           f"({sum(c['label'] == 'supported' for c in cases)} supported, "
           f"{sum(c['label'] == 'unsupported' for c in cases)} unsupported, synthetic, manually labelled).\n\n"
           + report("Strict mapping: only Verified counts as supported", cases, results, {VERIFIED}) + "\n"
           + report("Lenient mapping: Verified or Partially Supported count as supported", cases, results,
                    {VERIFIED, PARTIAL}))
    print(out)
    (HERE / "results.md").write_text(out, encoding="utf-8")


if __name__ == "__main__":
    main()
