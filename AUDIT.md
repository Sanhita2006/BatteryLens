# BatteryLens backend and database audit

Audited from the actual source in this repository (not from the UI). Scope: `server.ts`, `server/*`, `src/lib/batteryEngine.ts`,
`src/data/modelBundle.json`, the Python pipeline, tests, env handling and docs. Date of audit: 2026-12-27. Every finding below
was checked in code or by running it; where something could not be run it says so.

## 1. Summary

| Question | Answer |
|---|---|
| Real ML inference? | Yes, but **in the browser**: a TypeScript evaluator runs the exported 100-tree XGBoost ensemble. No server inference. |
| Real backend? | Yes: one Express server (accounts, vehicles, analyses, reports, listings, chats, Gemini routes, health). |
| Authentication functional? | Yes (Argon2id, server-side sessions, CSRF header, rate limits). Tested end to end. |
| Database connected? | Yes: SQLite via `node:sqlite`, migrations, foreign keys. **Kept; Postgres + Prisma not added** (see section 4). |
| Missing pieces found | 7 Python modules; PDFs stored in DB rows; assistant chats not persisted; no Helmet/CORS policy; no health endpoint; `.env.local` ignored by the server; SHAP additivity defect; XGBoost export defect. All addressed below. |
| Production-ready? | **No claim** (v13 adds the code and checks needed; deployment, SMTP, Gemini key and disks still have to be configured and verified by the owner - see DEPLOYMENT.md). Earlier text:  Suitable for a single-server deployment with the setup in README. Open items are listed in section 9. |

## 2. Feature classification (before this work)

| Feature | Where it runs | Real backend? | Real ML? | Synthetic/fallback data? | Persistent? |
|---|---|---|---|---|---|
| SoH point + 80/90% band | Browser (`batteryEngine.ts`) | No | Yes: exported XGBoost trees + conformal q-hat from the Python pipeline | No | No (guests) / yes if saved |
| Range estimate | Browser | No | Deterministic physics formula (documented), not learned | No | same |
| SHAP contributions | Browser | No | Seeded permutation-sampling estimate on the exported model (not the `shap` library) | No | same |
| Presets (3) | Browser constants | No | They are inputs, run through the real model | Hardcoded example vehicles | No |
| "Synthetic sample" dashboard photo | `syntheticSample.ts` | No | n/a | **Yes, labelled synthetic** | No |
| Model Validation / Formula pages | Browser, numbers read from `modelBundle.json` | No | Real recorded metrics | No | n/a |
| Listing extraction | `POST /api/extract-listing` -> Gemini; offline regex parser if Gemini is unavailable | Yes (Gemini) | No | Offline parser is a heuristic, not a model | No |
| AI buyer summary | `POST /api/buyer-report` -> Gemini with a numeric guard; falls back to template text | Yes (Gemini) | No | Template narrative is deterministic text, not Gemini | No |
| PDF report | Browser (jsPDF) | Only when saving to an account | n/a | No | Only when saved |
| AI Assistant | `POST /api/assistant` -> Gemini, grounded in project facts | Yes | n/a | "Built-in help" notes are fixed text, labelled as not AI | **Now** for signed-in users |
| Accounts, garage, history, reports, listings | Express + SQLite | Yes | n/a | No | Yes |

Observation (not changed): the "cold" preset (4 C, 3 years, 42,000 km) predicts about 21% SoH. This follows from the NASA cells aged
at 4 C in the lab; it is a property of the training data, not a code bug. It is stated here so nobody mistakes it for a car estimate.

## 3. Defects found and fixed

1. **SHAP additivity (ML engine).** `base + sum(contributions)` did not equal the prediction; the gap was a constant 1.38 SoH points in all
   three presets. Cause: 24 permutations were drawn from the first 24 of 60 background rows while the baseline was the mean over all 60.
   Fix: one permutation per background row (`nPerms = bgVecs.length`, same seed). Test: `tests/engine.test.ts` (|diff| < 1e-6).
   This is the only change to the prediction engine. Point predictions, bands and range are untouched.
2. **XGBoost export (`src/web_bundle.py`).** Leaf values were read from `base_weights`. In XGBoost 3.x those are pre-learning-rate weights, so a
   re-export produced a web model that disagreed with the Python model (parity check failed by 75 SoH points on the test fixture). Leaves now
   use `split_conditions[idx]`, the format's final leaf value. Verified by the exporter's own parity assertion in `tests/test_pipeline.py`.
   The shipped `modelBundle.json` was not regenerated and is byte-identical to the one you uploaded (hash-checked in tests).
3. **`.env.local` was ignored.** The server used `import "dotenv/config"`, which reads only `.env`, so the documented `.env.local` setup silently
   did nothing. `server/env.ts` now loads `.env.local` then `.env`. Test: `tests/server.smoke.test.ts`.
4. **PDFs stored as BLOBs in the database.** Moved to file storage (`server/storage.ts`); the row keeps filename, size, SHA-256 and a storage key.
   Migration `002` plus `finishStorageMigration` converts legacy rows without loss (tested).
5. **Analyses lost model context.** Saved analyses now keep SHAP contributions, SHAP base, narrative source (`gemini` or `template`) and
   server-stamped model metadata (app version, model source, dataset, seed, inference location).
6. **Assistant conversations were not persisted** (the earlier design was stateless by choice). Signed-in users' chats are now saved, owner-scoped
   and deletable; guests are never stored.
7. **No security headers / CORS policy / health check / body-size scoping / graceful shutdown.** Added (section 5).
8. **Gemini routes were unauthenticated and unthrottled** and returned upstream error text. They stay public (guests need them) but are now
   per-IP rate limited and return generic error messages; details go to the server log only.
9. **Multi-statement writes were not transactional** (registration, reset claim, quota checks, report insert). Now wrapped in `BEGIN IMMEDIATE` transactions.
10. **Missing Python modules** (section 7).

## 4. Database decision

The request says to add PostgreSQL + Prisma only if no proper persistent database exists, and not to replace a sound one. The project already had
SQLite with versioned migrations, foreign keys, per-user scoping, Argon2id hashes and tests. It is persistent and works. So it was **audited and
improved, not replaced**. Added: file storage for PDFs, three migrations, transactions, new indexes and CHECK constraints, the chat tables,
a legacy-data mover, a health check that reports DB state truthfully.

Limits you should know about: `node:sqlite` is marked experimental by Node (prints an ExperimentalWarning); SQLite is single-writer, single-server;
two app instances cannot share one database file safely. If you outgrow that, the data layer is isolated in `server/db.ts` and the SQL in
`server/accountApi.ts` / `server/assistant.ts`; moving to Postgres means porting those. That was not done because nothing here requires it,
and untested Postgres code would be a worse deliverable than tested SQLite.

Tables: `users`, `sessions`, `password_resets`, `vehicles`, `analyses`, `reports`, `listings`, `chat_sessions`, `chat_messages`
(every owned table has `user_id`, `ON DELETE CASCADE`, and an index on it).

## 5. Security review

Implemented and tested: Argon2id; random 256-bit session tokens (only SHA-256 stored); HttpOnly + SameSite=Lax + Secure-in-production cookies;
CSRF via required `X-Requested-With` plus Origin check; rate limits (sign-in per IP and email, sign-up, reset, Gemini routes, assistant);
input validation on every field; bound SQL parameters only; ownership enforced in every query (foreign ids return 404); Helmet with a strict CSP
and HSTS in production; same-origin CORS by default with an explicit allowlist option; safe error bodies; secrets only from the environment;
PDF magic-byte and size checks; report files stored with random names under a contained root (path traversal tested), mode 0600.

Remaining weaknesses (honest list):
- Rate limits are in memory per process (details in README, "Rate limiting"): they reset on restart, do not coordinate across instances, and are per IP, so an attacker with many addresses (for example an IPv6 /64) is not stopped by them.
- With no SMTP configured in production, password-reset links are written to the server log; anyone who can read the log can take over accounts that request a reset.
- Reset emails are sent without blocking the response, so response time no longer reveals whether an email has an account (changed in the final verification pass; the timing itself was not measured).
- The server sends the header `User-Agent: aistudio-build` to Gemini (left over from the original template). Harmless, but not your branding.
- No email verification on sign-up; no MFA; no account lockout beyond rate limiting.
- Password-reset email delivery (SMTP) is untested here; without SMTP the link is printed to the server log.
- The strict CSP is tested in a real browser for the app, PDF export and canvas/audio code paths, but audio output itself cannot be judged headlessly.
- Gemini routes for guests can be abused within the rate limit by anyone; add a WAF or CAPTCHA if exposed publicly at scale.
- `CSP style-src` allows `'unsafe-inline'` because the app uses inline styles.
- Model id default `gemini-4-hydrogen` could not be verified from the sandbox.

## 6. ML engine audit

- Source of truth: `src/data/modelBundle.json` (`source_of_truth: python_pipeline_xgboost_lobo`, seed 42, 29 NASA PCoE cells, 21 train / 8 test
  batteries, 100 depth-2 trees, test MAE about 6.92, LOBO CV MAE about 7.99, conformal q-hat 12.28 at 80% and 17.75 at 90%).
- Inference is **in the browser**. That is documented, tested (`tests/engine.test.ts`) and not migrated. There is no secrecy or integrity reason to move
  it: the model is a public 100-tree file, results are advisory, and users can inspect the numbers. Reason to move it later would be, for example, to
  record server-verified predictions; the server today stores what the client reports and stamps the model metadata itself.
- Saved analyses record the inputs, which inputs the user marked known, SoH point and bands, range and band, SHAP, narrative source, model metadata.
  The server cannot prove the client numbers came from the model; the record says `inference: browser`.
- Nothing synthetic or fallback is labelled as a model prediction. Template summaries are stored as `narrative_source = template`.

## 7. Python pipeline audit

Present: `config`, `baseline_model`, `train_soh_model`, `uncertainty`, `shrinking_uncertainty`, `web_bundle`, `report_metrics`, `genai_layer`,
`run_pipeline.py`, `check_outputs.py`, `scripts/build_real_web_bundle.py`, `tests/test_genai_guard.py`.

Missing (imported but absent, so nothing could run): `src/__init__.py`, `data_download`, `data_loader`, `features`, `range_model`, `explain`, `predictor`.
All seven were **re-implemented** from their documented interfaces, the Methodology page and the callers. They are reconstructions:
- `features.py` assumes `DC_FULL_SCALE_C_RATE = 1.0` for mapping charge C-rate to [0, 1]; the original constant is unknown.
- The test-battery list comes from the Methodology page (B0007, B0026, B0028, B0029, B0040, B0046, B0047, B0053).
- Therefore **re-training will not reproduce the shipped bundle bit for bit**, and no claim is made that it does. The shipped bundle is unchanged.
- `range_model.py` is checked against the TypeScript formulas (`tests/test_pipeline.py`).
- `config.py` gained a `BATTERYLENS_ROOT` override so tests run in a scratch directory.
- `web_bundle.py` hardcodes `raw_discharges = max(clean_rows, 2408)` (the real NASA count). On non-NASA data the dataset statistics in the exported bundle would be wrong. It was left as is because it only matters for real NASA data; do not export a bundle from synthetic data.

Dataset: **not included and not fabricated.** The mirror in `config.py` could not be reached from the build sandbox. To train for real you need the 29 NASA PCoE
`B*.mat` files in `data/raw/nasa_pcoe/` (see README), then `python run_pipeline.py --skip-download`. Metrics were not reproduced because the data was unavailable.
What was verified instead, on a clearly labelled synthetic fixture: every stage runs, outputs chain, the exported trees match XGBoost to under 1e-3, SHAP additivity holds,
same seed gives an identical bundle, and the real bundle stays untouched. Those tests prove the code paths, not model quality.


### 7a. Every assumption in the reconstructed Python modules that can affect retraining

None of these can be checked without the real NASA files and the original code. Treat a retrained model as a **new model**, not a reproduction.

| # | Module | Assumption | Effect if wrong |
|---|---|---|---|
| 1 | `data_loader` | NASA field names: `cycle[].type/ambient_temperature/time/data`, `Capacity`, `Voltage_measured`, `Current_measured`, `Time` (seconds). **The synthetic test files were written by me from the same assumption, so the tests cannot catch a mismatch with the real files.** | Loader fails or reads wrong columns on the real files |
| 2 | `data_loader` | `cycle_idx` counts discharge cycles only, starting at 1 | Odometer shifts by a constant or scales differently |
| 3 | `data_loader` | `elapsed_days` is measured from the battery's first cycle of any type | Vehicle age shifts |
| 4 | `data_loader` | Capacity is the first element of `Capacity`; SoH = Ah / 2.0 x 100; only missing or non-positive capacity is dropped; no outlier removal and no clipping at 100% | Row counts and the SoH range differ from the shipped bundle (it reports 15 dropped, 0 outliers) |
| 5 | `data_loader` | Charge stats come from the most recent charge before each discharge; CV share = fraction of that charge's time at >= 4.18 V (CC and CV time together) | `pct_charges_to_100` differs |
| 6 | `features` | **`DC_FULL_SCALE_C_RATE = 1.0`**: DC share = clip(max charge current / 2.0 Ah / 1.0, 0, 1). NASA charges at 1.5 A, so this is about 0.75 for most cells | `dc_fast_charge_share` has a different scale and spread, and the model's use of it changes |
| 7 | `features` | The "causal expanding mean" includes the charge immediately before the discharge; the first rows with no prior charge stay NaN and are filled by the model's median imputer | Early-life rows differ |
| 8 | `features` | Age = clip(elapsed_days x 18 / 365.25, 0.05, 15); odometer = cycle_idx x 600 (from the Methodology page) | Matches the documented formulas, not verifiable against the original |
| 9 | `features` | Test batteries are the fixed list B0007, B0026, B0028, B0029, B0040, B0046, B0047, B0053 (from the Methodology page), not a seeded random split | Split could differ from the original |
| 10 | `range_model` | Same formulas as the TypeScript engine (verified numerically against it) | None, TS is the reference |
| 11 | `range_model` CLI | Scenarios use the median training row and a 60 kWh reference pack | Only affects `reports/range_scenarios.json` |
| 12 | `explain` | Python SHAP = interventional TreeExplainer over all training rows. The website uses a 60-row permutation estimate, so numbers agree in sign and size, not exactly | Python and web SHAP values differ slightly |
| 13 | `predictor` | Band = conformal interval around the point prediction, widened to include it; clipped to 0-100 | None expected |
| 14 | `data_download` | The mirror serves files at `<base>/<name>.mat`. Could not be tested (network blocked) | Download fails with manual instructions (never fake data) |
| 15 | all | Results depend on the installed XGBoost (3.5.0 here), scikit-learn and numpy versions. Same seed gives identical output only with the same versions | Small numeric drift between machines |
| 16 | `web_bundle` | Pre-existing: `raw_discharges = max(clean_rows, 2408)` is hardcoded for NASA | Wrong dataset statistics if exported from non-NASA data |

**No accuracy or NASA validation is claimed anywhere in this release.** The only metrics in the app are the ones recorded in the shipped `modelBundle.json`; they were not reproduced here.

### 7b. Final-phase review of the reconstructed modules (v13)

- Checked against NASA's published dataset description: field names, discharge `Capacity` (Ah), 2 Ah nominal capacity, MATLAB date-vector time. Assumptions 1 and 4 are now supported by documentation; the files themselves were still not available.
- Defect fixed: `web_bundle` hardcoded `raw_discharges = max(clean_rows, 2408)`. The loader now records measured counts and the exporter reads them (test added).
- `scripts/check_dataset.py` added so the real files can be validated before training.
- Still unverifiable without the data: assumptions 2, 3, 5, 6, 7, 9, 14, 15 of the table above. Assumption 6 (`DC_FULL_SCALE_C_RATE = 1.0`) is the one most likely to change the trained model.

## 8. Tests that were actually run

See README, "Tests", for the exact commands and counts.

## 9. Not done / needs you

Real Gemini calls, real SMTP delivery, the NASA dataset, a persistent disk and HTTPS in your hosting, and a decision on Postgres only if you need multi-instance.
