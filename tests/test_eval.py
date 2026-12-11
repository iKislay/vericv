def test_metrics():
    from eval.evaluate import metrics
    m = metrics(["supported", "supported", "unsupported", "unsupported"],
                ["supported", "unsupported", "supported", "unsupported"])
    assert (m["tp"], m["fn"], m["fp"], m["tn"]) == (1, 1, 1, 1)
    assert m["accuracy"] == m["precision"] == m["recall"] == m["f1"] == 0.5
    assert metrics(["unsupported"], ["unsupported"])["f1"] == 0.0  # no positives: no division by zero
