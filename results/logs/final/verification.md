# Final verification · 2026-12-16

- Hardhat in-process, offline config, precompiled local Solidity 0.8.26 artifacts. Command from blockchain: set HARDHAT_CONFIG to hardhat.b3-offline.config.cjs and run node node_modules/hardhat/internal/cli/cli.js test --no-compile. Result: 64 passing. This run is separate from the Solidity 0.8.28 Sepolia deployment evidence.
- Frontend: npm --prefix frontend test yielded 34 passing tests across six files. npm --prefix frontend run build passed. Vite emitted a chunk size advisory.
- Python: python -m pytest risk/tests/test_risk_pipeline.py -q yielded 9 passing tests with 8 NumPy/joblib deprecation warnings. Ran with the existing local dependency directories.
- Packaging checks include ZIP integrity, model artifacts, result references, PDF/LaTeX alignment, and the 12-slide PPTX. The browser/MetaMask demonstration video is still a separate submission deliverable.
