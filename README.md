# Flight Delay Insurance — Blockchain Project (IS355 · Group Q4H648 · ANTs)

**Registered Title:** *Blockchain-Based Parametric Flight Delay Insurance Supported by Historical Aviation Data Analysis*  
**Course:** IS355 – Blockchain Technology (Faculty of Information Systems, UIT – VNU-HCM)  
**Members:** Phạm Quốc Anh (20521077, Leader), Trương Mạnh Nguyên (23521065), Trần Lê Minh Thùy (23521560)  
**Repository:** https://github.com/AdeptCodee/LAB5-BlockChain  
**Archived Week 5 tag:** `v1.0-report`

---

## 1. Repository Structure

```text
.
├── blockchain/                 # Solidity 0.8.28 contract (ANTsFlightInsurance.sol), Hardhat tests (T3/T4), B0/B1 benchmarks (T5/T6)
├── risk/                       # Python Policy V1 labeling, chunked audit, M0/M1/Graph ablation, pool solvency backtest, EIP-712 signer
├── frontend/                   # React 19 + TypeScript + Vite 8 + ethers v6 DApp shell & Vitest suite
├── shared/                     # Shared Policy V1 & EIP-712 integration spec (integration-v1.md) and JSON schemas
├── configs/                    # M2-frozen YAML scenario configs (T1-01 .. T7-01)
├── results/
│   ├── raw/                    # Unedited raw CSV outputs (T3_T4_tests.csv, T5-01_gas.csv, T6-01_e2e.csv)
│   ├── tables/                 # Generated CSV + booktabs LaTeX (.tex) tables
│   ├── figures/                # Generated vector PDF + 300 dpi PNG figures
│   ├── logs/                   # Hardware/software environment metadata
│   ├── RESULTS_MANIFEST.csv    # Traceability map R1 onwards -> raw CSV -> command -> report/slide
│   └── DEVIATIONS.md           # Recorded deviations from the Week 4 registered test plan
├── scripts/                    # Paper-ready table/figure generators (aggregate.py, make_figures.py, make_all_results.py)
├── docs/                       # Policy V1, architecture, decision log, lecturer feedback
├── Makefile                    # One-command result regeneration (`make results`)
└── requirements-results.txt    # Python dependencies
```

---

## 2. Environment & Versions

Verified execution environment (see `results/logs/machine_info.txt`):
- **OS / Hardware:** Windows 10/11 AMD64, 16-core Intel x64
- **Python:** 3.11.9 (`numpy`, `pandas`, `scipy`, `matplotlib`, `scikit-learn`, `networkx`, `eth-account`, `pytest`, `pyyaml`, `jinja2`)
- **Node.js / npm:** Node `v24.19.0`, npm `11.17.0`
- **Blockchain toolchain:** Hardhat `2.22.18`, Solidity `0.8.28` (`evmVersion: cancun`), OpenZeppelin Contracts `v5.x`, `@nomicfoundation/hardhat-toolbox` `5.0.0`, `ethers` `v6`
- **Frontend:** React `19.3.1`, TypeScript, Vite `8.4.0`, Vitest `5.1.2`

---

## 3. Installation

### Python (Results Kit & Risk Pipeline)
```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-results.txt
```

### Blockchain (Hardhat & Solidity)
```powershell
npm --prefix blockchain install
```

### Frontend (DApp)
```powershell
npm --prefix frontend ci
```

---

## 4. Running Tests & Experiments

### 4.1 Smart Contract Tests & Benchmarks (T3, T4, T5-01 B0/B1, T6-01)
```powershell
# Run Hardhat unit & security tests (T3 & T4)
npm --prefix blockchain test

# Run full controlled B0 (optimizer off) vs B1 (optimizer on, 200 runs) benchmark + T3/T4 + T6 E2E raw export
npm --prefix blockchain run benchmark:gas
```
Outputs written to `results/raw/T5-01_gas.csv`, `results/raw/T3_T4_tests.csv`, and `results/raw/T6-01_e2e.csv`.

### 4.2 Policy V1 local demo

Follow the [Hardhat runbook](docs/local-policy-demo.md) to start chain `31337`, deploy, sign a demo quote, buy with MetaMask and withdraw from the buying account. The deployment and payout scripts operate on the local demonstration chain.

### 4.3 Frontend DApp Tests & Build
```powershell
npm --prefix frontend test
npm --prefix frontend run build
```

### 4.4 Risk, ML, Graph & Pool Solvency Pipeline (T1-01, T2-01, T7-01)
Run unit tests (Policy V1 boundary labels, leakage guard, Decimal wei rounding, EIP-712 signatures, in-memory pipeline):
```powershell
.\.venv\Scripts\python.exe -m pytest risk/tests/test_risk_pipeline.py -v
```

Full historical evaluation on the registered **Kaggle / US DOT BTS 2015 Flight Delays and Cancellations** dataset (`flights.csv` is ~592 MB and excluded from Git per data size/terms):
- **Dataset URL:** https://www.kaggle.com/datasets/usdot/flight-delays (derived from U.S. DOT BTS Airline On-Time Statistics)
- **Expected local placement:** `risk/data/raw/flights.csv` (`5,819,079 rows`, `592,406,591 bytes`; SHA-256 recorded at runtime into `risk/data/processed/AuditReport.json`)
- Download the [BTS October 2015 reporting carrier ZIP](https://transtats.bts.gov/PREZIP/On_Time_Reporting_Carrier_On_Time_Performance_1987_present_2015_10.zip) as `risk/data/raw/bts_oct.zip`. The script reads airport ID and IATA pairs directly from this month. A Code/Description lookup is insufficient.
- Run from the repository root after installing Python dependencies.

```powershell
$py = ".\.venv\Scripts\python.exe"
& $py scripts/october_crosswalk.py risk/data/raw/bts_oct.zip risk/data/raw/L_AIRPORT_ID.csv
& $py -m risk.src.run_ml_experiments --flights-csv risk/data/raw/flights.csv --crosswalk-csv risk/data/raw/L_AIRPORT_ID.csv
& $py -m scripts.q4_sensitivity
& $py scripts/make_all_results.py --risk-only
```

See the [data audit](risk/data/audit.md) and [Final results and demo handoff](docs/final-risk.md). The main comparison uses five paired training subsamples. The calibration curve, quote and reserve replay use M1 fitted on all January–August rows. The supplementary Platt and daily stress analyses are exploratory. Positive ΔBrier means a lower model Brier score than the reference.

---

## 5. Regenerating All Tables and Figures (One Command)

To regenerate every table (`.csv` and booktabs `.tex`) in `results/tables/` and every figure (vector `.pdf` and 300 dpi `.png`) in `results/figures/` directly from `results/raw/`:

```powershell
make results
# Or cross-platform without GNU make:
.\.venv\Scripts\python.exe scripts/make_all_results.py
```

---

## 6. Report & Reproducibility

- **Report format:** Springer LNCS (`main.tex` + `references.bib`, compiled on Overleaf with `pdfLaTeX`, max 15 pages including references).
- **Traceability:** Every table, figure, and headline number in the paper and presentation slides maps to an entry `R1 onwards` in [`results/RESULTS_MANIFEST.csv`](results/RESULTS_MANIFEST.csv), a raw file in `results/raw/`, and a documented deviation (if any) in [`results/DEVIATIONS.md`](results/DEVIATIONS.md).
- **Attribution:** Smart contract design follows our Policy V1 specification ([`docs/insurance-policy-v1.md`](docs/insurance-policy-v1.md)) and shared DApp interface ([`shared/integration-v1.md`](shared/integration-v1.md)), with architectural inspiration from `y4hyya/FlySure` (MIT) and OpenZeppelin Contracts v5.
