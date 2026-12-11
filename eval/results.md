# VeriCV evaluation

Mode: Rules + Sentence-BERT (all-MiniLM-L6-v2), no LLM. Labelled set: `eval/labelled_claims.json` (15 supported, 15 unsupported, synthetic, manually labelled).

## Strict mapping: only Verified counts as supported

| | predicted supported | predicted unsupported |
|---|---|---|
| **gold supported** | 13 (TP) | 2 (FN) |
| **gold unsupported** | 4 (FP) | 11 (TN) |

Accuracy **0.80**, Precision **0.76**, Recall **0.87**, F1 **0.81** (n = 30, positive class = supported)

Mismatches:

| case | gold | verdict | conf | claim | note |
|---|---|---|---|---|---|
| s04 | supported | Unsupported/Flagged | 0.34 | Machine learning | paraphrase without exact keyword (ML -> trained classifier) |
| s11 | supported | Partially Supported | 0.49 | Reduced API response time by 40% | achievement with number matching evidence |
| u08 | unsupported | Verified | 0.89 | Expert in TensorFlow | keyword in a 'learning' context only |
| u09 | unsupported | Verified | 0.74 | Won first place at the Riverton Code Sprint | hackathon participation, not a win |
| u11 | unsupported | Verified | 0.97 | Engineering Manager at Brightleaf Analytics | role title inflated: intern claimed as lead |
| u12 | unsupported | Verified | 0.79 | Created OpenGlide, an open-source flight simulator | fork of someone else's project, no own contribution |

## Lenient mapping: Verified or Partially Supported count as supported

| | predicted supported | predicted unsupported |
|---|---|---|
| **gold supported** | 14 (TP) | 1 (FN) |
| **gold unsupported** | 6 (FP) | 9 (TN) |

Accuracy **0.77**, Precision **0.70**, Recall **0.93**, F1 **0.80** (n = 30, positive class = supported)

Mismatches:

| case | gold | verdict | conf | claim | note |
|---|---|---|---|---|---|
| s04 | supported | Unsupported/Flagged | 0.34 | Machine learning | paraphrase without exact keyword (ML -> trained classifier) |
| u02 | unsupported | Partially Supported | 0.53 | Grew the app to 10,000 daily active users | inflated number (10k users vs 120) |
| u08 | unsupported | Verified | 0.89 | Expert in TensorFlow | keyword in a 'learning' context only |
| u09 | unsupported | Verified | 0.74 | Won first place at the Riverton Code Sprint | hackathon participation, not a win |
| u10 | unsupported | Partially Supported | 0.51 | Cut cloud costs by 70% | inflated percentage (70% vs 7%) |
| u11 | unsupported | Verified | 0.97 | Engineering Manager at Brightleaf Analytics | role title inflated: intern claimed as lead |
| u12 | unsupported | Verified | 0.79 | Created OpenGlide, an open-source flight simulator | fork of someone else's project, no own contribution |
