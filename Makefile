# Regenerate every table and figure from results/raw/ with one command: make results
PY ?= .venv/Scripts/python

results:
	$(PY) scripts/make_all_results.py

test-risk:
	$(PY) -m pytest risk/tests/test_risk_pipeline.py -v

test-chain:
	npm --prefix blockchain test

benchmark-chain:
	npm --prefix blockchain run benchmark:gas

test-frontend:
	npm --prefix frontend test

.PHONY: results test-risk test-chain benchmark-chain test-frontend
