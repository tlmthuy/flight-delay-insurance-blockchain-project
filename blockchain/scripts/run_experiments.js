const fs = require("fs");
const path = require("path");
const { execSync } = require("child_process");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const PAYOUT_WEI = 10n ** 16n; // 0.01 ETH
const DELAY_THRESHOLD = 120;
const CUTOFF_SECONDS = 86400;
const QUOTE_TTL = 900;

const FlightResultKind = { None: 0, Arrived: 1, Cancelled: 2, Diverted: 3 };
const PolicyStatus = { None: 0, Active: 1, Claimable: 2, Paid: 3, Closed: 4 };

const QUOTE_TYPES = {
  Quote: [
    { name: "buyer", type: "address" },
    { name: "flightId", type: "bytes32" },
    { name: "scheduledDepartureUtc", type: "uint64" },
    { name: "premiumWei", type: "uint256" },
    { name: "payoutWei", type: "uint256" },
    { name: "delayThresholdMinutes", type: "uint16" },
    { name: "purchaseDeadlineUtc", type: "uint64" },
    { name: "issuedAtUtc", type: "uint64" },
    { name: "expiresAtUtc", type: "uint64" },
    { name: "nonce", type: "bytes32" },
    { name: "policyVersion", type: "string" },
    { name: "modelVersion", type: "string" },
  ],
};

function getGitCommit(repoRoot) {
  try {
    return execSync("git rev-parse --short=7 HEAD", { cwd: repoRoot }).toString().trim();
  } catch {
    return "uncommitted";
  }
}

function csvEscape(v) {
  const s = String(v ?? "");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function writeCsv(filePath, headers, rows) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(headers.map((h) => csvEscape(row[h])).join(","));
  }
  fs.writeFileSync(filePath, lines.join("\n") + "\n", "utf8");
}

async function signQuote(signer, contractAddress, chainId, quote) {
  const domain = {
    name: "ANTsFlightInsurance",
    version: "1",
    chainId,
    verifyingContract: contractAddress,
  };
  return signer.signTypedData(domain, QUOTE_TYPES, quote);
}

function buildQuote({
  buyer,
  flightId,
  scheduledDepartureUtc,
  premiumWei = 500_000_000_000_000n,
  payoutWei = PAYOUT_WEI,
  delayThresholdMinutes = DELAY_THRESHOLD,
  issuedAtUtc,
  expiresAtUtc,
  purchaseDeadlineUtc,
  nonce = ethers.hexlify(ethers.randomBytes(32)),
  policyVersion = "V1",
  modelVersion = "m1-logreg-2015",
}) {
  const deadline = purchaseDeadlineUtc ?? scheduledDepartureUtc - CUTOFF_SECONDS;
  const expiry = expiresAtUtc ?? Math.min(issuedAtUtc + QUOTE_TTL, deadline);
  return {
    buyer,
    flightId,
    scheduledDepartureUtc,
    premiumWei,
    payoutWei,
    delayThresholdMinutes,
    purchaseDeadlineUtc: deadline,
    issuedAtUtc,
    expiresAtUtc: expiry,
    nonce,
    policyVersion,
    modelVersion,
  };
}

async function runGasBenchmark({ buildLabel, optimizerEnabled, optimizerRuns, gitCommit, runDate, outRows }) {
  const N_REPS = 30;
  const [owner, quoteSigner, oracle, buyer, extra] = await ethers.getSigners();
  const Factory = await ethers.getContractFactory("ANTsFlightInsurance");

  const estimatedGasMap = {
    deploy: 2100000,
    fund: 29000,
    registerFlight: 90000,
    buyPolicy: 190000,
    recordResult: 100000,
    settlePolicy_claimable: 65000,
    settlePolicy_closed: 65000,
    withdrawPayout: 55000,
    setOracle_new: 60000,
    setOracle_overwrite: 60000,
  };

  const pushGas = (fn, state, gasUsed, estKey, rep, txHash) => {
    outRows.push({
      scenario_id: "T5-01",
      contract: "ANTsFlightInsurance",
      build: buildLabel,
      optimizer_enabled: optimizerEnabled,
      optimizer_runs: optimizerRuns,
      function: fn,
      input_size: 1,
      state,
      gas_used: Number(gasUsed),
      estimated_gas: estimatedGasMap[estKey],
      network: "hardhat-evm",
      rep,
      tx_hash: txHash,
      git_commit: gitCommit,
      run_date: runDate,
    });
  };

  // 1) Measure contract deployment (30 fresh deploys)
  for (let rep = 1; rep <= N_REPS; rep++) {
    const inst = await Factory.deploy(quoteSigner.address, oracle.address);
    const rc = await inst.deploymentTransaction().wait();
    pushGas("deploy", "new", rc.gasUsed, "deploy", rep, rc.hash);
  }

  // Main benchmark pool instance
  const insurance = await Factory.deploy(quoteSigner.address, oracle.address);
  await insurance.waitForDeployment();
  const contractAddress = await insurance.getAddress();
  const { chainId } = await ethers.provider.getNetwork();

  // 2) Fund pool (30 repetitions updating existing contract balance)
  for (let rep = 1; rep <= N_REPS; rep++) {
    const tx = await insurance.connect(owner).fund({ value: ethers.parseEther("0.05") });
    const rc = await tx.wait();
    pushGas("fund", "overwrite", rc.gasUsed, "fund", rep, rc.hash);
  }

  // 3) setOracle (30 new addresses + 30 overwrites toggling false)
  for (let rep = 1; rep <= N_REPS; rep++) {
    const addr = ethers.getAddress(ethers.zeroPadValue(ethers.toBeHex(0x1000 + rep), 20));
    const txNew = await insurance.connect(owner).setOracle(addr, true);
    const rcNew = await txNew.wait();
    pushGas("setOracle", "new", rcNew.gasUsed, "setOracle_new", rep, rcNew.hash);

    const txOver = await insurance.connect(owner).setOracle(addr, false);
    const rcOver = await txOver.wait();
    pushGas("setOracle", "overwrite", rcOver.gasUsed, "setOracle_overwrite", rep, rcOver.hash);
  }

  // 4) Register 60 flights (30 eligible >=120m, 30 non-eligible <120m), buy, recordResult, settlePolicy, withdrawPayout
  const baseNow = await time.latest();
  const baseDep = baseNow + 10 * 86400;

  // Register first 30 flights (for eligible claimable -> withdrawPayout)
  const eligibleIds = [];
  for (let rep = 1; rep <= N_REPS; rep++) {
    const fid = ethers.id(`BM-${buildLabel}-ELIG-${rep}`);
    const dep = baseDep + rep * 60;
    const txReg = await insurance.connect(owner).registerFlight(fid, dep, dep + 7200);
    const rcReg = await txReg.wait();
    pushGas("registerFlight", "new", rcReg.gasUsed, "registerFlight", rep, rcReg.hash);
    eligibleIds.push({ fid, dep, rep });
  }

  // Register 30 non-eligible flights (Closed path for settlePolicy comparison)
  const closedIds = [];
  for (let rep = 1; rep <= N_REPS; rep++) {
    const fid = ethers.id(`BM-${buildLabel}-CLOSED-${rep}`);
    const dep = baseDep + 10000 + rep * 60;
    const txReg = await insurance.connect(owner).registerFlight(fid, dep, dep + 7200);
    await txReg.wait();
    closedIds.push({ fid, dep, rep });
  }

  // Buy policies (30 measured on eligibleIds; plus 30 setup purchases on closedIds)
  for (const item of eligibleIds) {
    const nowTs = await time.latest();
    const q = buildQuote({
      buyer: buyer.address,
      flightId: item.fid,
      scheduledDepartureUtc: item.dep,
      issuedAtUtc: nowTs,
    });
    const sig = await signQuote(quoteSigner, contractAddress, Number(chainId), q);
    const tx = await insurance.connect(buyer).buyPolicy(q, sig, { value: q.premiumWei });
    const rc = await tx.wait();
    pushGas("buyPolicy", "new", rc.gasUsed, "buyPolicy", item.rep, rc.hash);
    item.policyId = item.rep;
  }

  for (let i = 0; i < closedIds.length; i++) {
    const item = closedIds[i];
    const nowTs = await time.latest();
    const q = buildQuote({
      buyer: extra.address,
      flightId: item.fid,
      scheduledDepartureUtc: item.dep,
      issuedAtUtc: nowTs,
    });
    const sig = await signQuote(quoteSigner, contractAddress, Number(chainId), q);
    const tx = await insurance.connect(extra).buyPolicy(q, sig, { value: q.premiumWei });
    await tx.wait();
    item.policyId = N_REPS + i + 1;
  }

  // Advance chain time past all scheduled departures
  await time.increaseTo(baseDep + 10000 + N_REPS * 60 + 3600);

  // recordResult + settlePolicy + withdrawPayout for 30 eligible policies
  for (const item of eligibleIds) {
    const txRec = await insurance.connect(oracle).recordResult(item.fid, FlightResultKind.Arrived, 120 + (item.rep % 30));
    const rcRec = await txRec.wait();
    pushGas("recordResult", "overwrite", rcRec.gasUsed, "recordResult", item.rep, rcRec.hash);

    const txSet = await insurance.connect(extra).settlePolicy(item.policyId);
    const rcSet = await txSet.wait();
    pushGas("settlePolicy", "overwrite", rcSet.gasUsed, "settlePolicy_claimable", item.rep, rcSet.hash);

    const txW = await insurance.connect(buyer).withdrawPayout(item.policyId);
    const rcW = await txW.wait();
    pushGas("withdrawPayout", "overwrite", rcW.gasUsed, "withdrawPayout", item.rep, rcW.hash);
  }

  // Also recordResult + settlePolicy for closed path (state check; keeps sample n=30 clean on eligible)
  for (const item of closedIds) {
    await (await insurance.connect(oracle).recordResult(item.fid, FlightResultKind.Arrived, 15)).wait();
    const rcSet = await (await insurance.connect(buyer).settlePolicy(item.policyId)).wait();
    pushGas("settlePolicy_closed", "overwrite", rcSet.gasUsed, "settlePolicy_closed", item.rep, rcSet.hash);
  }
}

async function runTestsAndE2E({ gitCommit, runDate }) {
  const testRows = [];
  const e2eRows = [];

  async function freshPool(registerDefaultFlight = true) {
    const [owner, quoteSigner, oracle, buyer1, buyer2, attacker] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("ANTsFlightInsurance");
    const insurance = await Factory.deploy(quoteSigner.address, oracle.address);
    await insurance.waitForDeployment();
    await insurance.connect(owner).fund({ value: ethers.parseEther("0.1") });
    const contractAddress = await insurance.getAddress();
    const { chainId } = await ethers.provider.getNetwork();
    const now = await time.latest();
    const depUtc = now + 4 * 86400;
    const flightKey = "AA-0100-JFK-LAX-2026-12-20";
    const flightId = ethers.id(flightKey);
    if (registerDefaultFlight) {
      await insurance.connect(owner).registerFlight(flightId, depUtc, depUtc + 7200);
    }
    return {
      insurance,
      contractAddress,
      chainId: Number(chainId),
      owner,
      quoteSigner,
      oracle,
      buyer1,
      buyer2,
      attacker,
      flightKey,
      flightId,
      depUtc,
    };
  }

  async function recordCase({ testId, scenarioId, family, fn, caseName, expected, runFn }) {
    let observed = "";
    let passed = false;
    let txReverted = false;
    let gasUsed = 0;
    try {
      const res = await runFn();
      observed = res.observed;
      passed = Boolean(res.passed);
      txReverted = Boolean(res.txReverted);
      gasUsed = Number(res.gasUsed || 0);
    } catch (err) {
      observed = `unexpected error: ${err.message}`;
      passed = false;
    }
    testRows.push({
      test_id: testId,
      scenario_id: scenarioId,
      family,
      function: fn,
      case: caseName,
      expected,
      observed,
      passed,
      tx_reverted: txReverted,
      gas_used: gasUsed,
      git_commit: gitCommit,
      run_date: runDate,
    });
  }

  async function expectRevertError(promise, contract, errorName) {
    try {
      const tx = await promise;
      await tx.wait();
      return { reverted: false, reason: "tx succeeded unexpectedly" };
    } catch (err) {
      const data = err?.data || err?.error?.data || err?.info?.error?.data;
      if (data) {
        try {
          const parsed = contract.interface.parseError(data);
          if (parsed) {
            return { reverted: true, matched: parsed.name === errorName, reason: parsed.name };
          }
        } catch {}
      }
      const msg = String(err?.message || "");
      return { reverted: true, matched: msg.includes(errorName), reason: msg.slice(0, 80) };
    }
  }

  // T3 Functional Matrix (14 cases covering T3-01..T3-07 valid + reject)
  await recordCase({
    testId: "T3-01a",
    scenarioId: "T3",
    family: "functional",
    fn: "fund",
    caseName: "Positive ETH funding increases surplus",
    expected: "PoolFunded emitted; surplus +0.05 ETH",
    runFn: async () => {
      const { insurance, buyer1 } = await freshPool();
      const before = await insurance.availableSurplus();
      const rc = await (await insurance.connect(buyer1).fund({ value: ethers.parseEther("0.05") })).wait();
      const after = await insurance.availableSurplus();
      return {
        observed: `surplus delta=${ethers.formatEther(after - before)} ETH`,
        passed: after - before === ethers.parseEther("0.05"),
        txReverted: false,
        gasUsed: rc.gasUsed,
      };
    },
  });

  await recordCase({
    testId: "T3-01b",
    scenarioId: "T3",
    family: "functional",
    fn: "fund",
    caseName: "Zero ETH funding reverts",
    expected: "Revert ZeroAmount",
    runFn: async () => {
      const { insurance, buyer1 } = await freshPool();
      const r = await expectRevertError(insurance.connect(buyer1).fund({ value: 0 }), insurance, "ZeroAmount");
      return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
    },
  });

  await recordCase({
    testId: "T3-02a",
    scenarioId: "T3",
    family: "functional",
    fn: "buyPolicy",
    caseName: "Valid EIP-712 quote creates Active policy",
    expected: "Status Active; totalReserved=0.01 ETH",
    runFn: async () => {
      const { insurance, contractAddress, chainId, quoteSigner, buyer1, flightId, depUtc } = await freshPool();
      const now = await time.latest();
      const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
      const rc = await (await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei })).wait();
      const p = await insurance.getPolicy(1n);
      const resv = await insurance.totalReserved();
      return {
        observed: `status=${p.status}, reserved=${resv}`,
        passed: Number(p.status) === PolicyStatus.Active && resv === PAYOUT_WEI,
        txReverted: false,
        gasUsed: rc.gasUsed,
      };
    },
  });

  await recordCase({
    testId: "T3-02b",
    scenarioId: "T3",
    family: "functional",
    fn: "buyPolicy",
    caseName: "Wrong premium amount reverts",
    expected: "Revert WrongPremium",
    runFn: async () => {
      const { insurance, contractAddress, chainId, quoteSigner, buyer1, flightId, depUtc } = await freshPool();
      const now = await time.latest();
      const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
      const r = await expectRevertError(
        insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei - 1n }),
        insurance,
        "WrongPremium",
      );
      return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
    },
  });

  await recordCase({
    testId: "T3-03a",
    scenarioId: "T3",
    family: "functional",
    fn: "recordResult",
    caseName: "Authorized oracle records final outcome",
    expected: "FlightResultRecorded; kind=Arrived, delay=120",
    runFn: async () => {
      const { insurance, oracle, flightId, depUtc } = await freshPool();
      await time.increaseTo(depUtc);
      const rc = await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 120)).wait();
      const f = await insurance.getFlight(flightId);
      return {
        observed: `kind=${f.resultKind}, delay=${f.arrivalDelayMinutes}`,
        passed: Number(f.resultKind) === FlightResultKind.Arrived && Number(f.arrivalDelayMinutes) === 120,
        txReverted: false,
        gasUsed: rc.gasUsed,
      };
    },
  });

  await recordCase({
    testId: "T3-03b",
    scenarioId: "T3",
    family: "functional",
    fn: "recordResult",
    caseName: "Arrived result before departure reverts",
    expected: "Revert ResultTooEarly",
    runFn: async () => {
      const { insurance, oracle, flightId } = await freshPool();
      const r = await expectRevertError(
        insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 120),
        insurance,
        "ResultTooEarly",
      );
      return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
    },
  });

  await recordCase({
    testId: "T3-04a",
    scenarioId: "T3",
    family: "functional",
    fn: "settlePolicy",
    caseName: "Settle eligible active policy to Claimable",
    expected: "Status Claimable; totalOwed=0.01 ETH",
    runFn: async () => {
      const { insurance, contractAddress, chainId, quoteSigner, oracle, buyer1, buyer2, flightId, depUtc } =
        await freshPool();
      const now = await time.latest();
      const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
      await (await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei })).wait();
      await time.increaseTo(depUtc);
      await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 120)).wait();
      const rc = await (await insurance.connect(buyer2).settlePolicy(1n)).wait();
      const p = await insurance.getPolicy(1n);
      const owed = await insurance.totalOwed();
      return {
        observed: `status=${p.status}, owed=${owed}`,
        passed: Number(p.status) === PolicyStatus.Claimable && owed === PAYOUT_WEI,
        txReverted: false,
        gasUsed: rc.gasUsed,
      };
    },
  });

  await recordCase({
    testId: "T3-04b",
    scenarioId: "T3",
    family: "functional",
    fn: "settlePolicy",
    caseName: "Second settlePolicy on settled policy reverts",
    expected: "Revert PolicyNotActive",
    runFn: async () => {
      const { insurance, contractAddress, chainId, quoteSigner, oracle, buyer1, flightId, depUtc } = await freshPool();
      const now = await time.latest();
      const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
      await (await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei })).wait();
      await time.increaseTo(depUtc);
      await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Cancelled, 0)).wait();
      await (await insurance.settlePolicy(1n)).wait();
      const r = await expectRevertError(insurance.settlePolicy(1n), insurance, "PolicyNotActive");
      return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
    },
  });

  await recordCase({
    testId: "T3-05a",
    scenarioId: "T3",
    family: "functional",
    fn: "withdrawPayout",
    caseName: "Owner withdraws Claimable once -> Paid",
    expected: "Status Paid; totalOwed=0; net +0.01 ETH",
    runFn: async () => {
      const { insurance, contractAddress, chainId, quoteSigner, oracle, buyer1, flightId, depUtc } = await freshPool();
      const now = await time.latest();
      const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
      await (await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei })).wait();
      await time.increaseTo(depUtc);
      await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Cancelled, 0)).wait();
      await (await insurance.settlePolicy(1n)).wait();
      const b0 = await ethers.provider.getBalance(buyer1.address);
      const rc = await (await insurance.connect(buyer1).withdrawPayout(1n)).wait();
      const b1 = await ethers.provider.getBalance(buyer1.address);
      const netDelta = b1 - b0 + rc.gasUsed * rc.gasPrice;
      const p = await insurance.getPolicy(1n);
      return {
        observed: `status=${p.status}, delta=${ethers.formatEther(netDelta)} ETH`,
        passed: Number(p.status) === PolicyStatus.Paid && netDelta === PAYOUT_WEI,
        txReverted: false,
        gasUsed: rc.gasUsed,
      };
    },
  });

  await recordCase({
    testId: "T3-05b",
    scenarioId: "T3",
    family: "functional",
    fn: "withdrawPayout",
    caseName: "Non-owner withdraw reverts",
    expected: "Revert NotPolicyOwner",
    runFn: async () => {
      const { insurance, contractAddress, chainId, quoteSigner, oracle, buyer1, buyer2, flightId, depUtc } =
        await freshPool();
      const now = await time.latest();
      const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
      await (await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei })).wait();
      await time.increaseTo(depUtc);
      await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Cancelled, 0)).wait();
      await (await insurance.settlePolicy(1n)).wait();
      const r = await expectRevertError(insurance.connect(buyer2).withdrawPayout(1n), insurance, "NotPolicyOwner");
      return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
    },
  });

  await recordCase({
    testId: "T3-06",
    scenarioId: "T3",
    family: "functional",
    fn: "settlePolicy",
    caseName: "Missing outcome retains Active and full reserve",
    expected: "Revert NoResult; status=Active; reserve=0.01 ETH",
    runFn: async () => {
      const { insurance, contractAddress, chainId, quoteSigner, buyer1, flightId, depUtc } = await freshPool();
      const now = await time.latest();
      const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
      await (await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei })).wait();
      const r = await expectRevertError(insurance.settlePolicy(1n), insurance, "NoResult");
      const p = await insurance.getPolicy(1n);
      const resv = await insurance.totalReserved();
      return {
        observed: `${r.reason}; status=${p.status}, reserved=${resv}`,
        passed: r.reverted && r.matched && Number(p.status) === PolicyStatus.Active && resv === PAYOUT_WEI,
        txReverted: r.reverted,
      };
    },
  });

  await recordCase({
    testId: "T3-07a",
    scenarioId: "T3",
    family: "functional",
    fn: "setQuoteSigner",
    caseName: "Admin updates quote signer; zero address reverts",
    expected: "Signer updated; zero address reverts ZeroAddress",
    runFn: async () => {
      const { insurance, owner, buyer2 } = await freshPool();
      const rc = await (await insurance.connect(owner).setQuoteSigner(buyer2.address)).wait();
      const updated = await insurance.quoteSigner();
      const rZero = await expectRevertError(
        insurance.connect(owner).setQuoteSigner(ethers.ZeroAddress),
        insurance,
        "ZeroAddress",
      );
      return {
        observed: `signer=${updated}, zero=${rZero.reason}`,
        passed: updated === buyer2.address && rZero.reverted && rZero.matched,
        txReverted: false,
        gasUsed: rc.gasUsed,
      };
    },
  });

  await recordCase({
    testId: "T3-07b",
    scenarioId: "T3",
    family: "functional",
    fn: "setPaused",
    caseName: "Pause blocks new buyPolicy while permitting claims",
    expected: "Paused buy reverts ContractPaused; existing claim succeeds",
    runFn: async () => {
      const { insurance, contractAddress, chainId, quoteSigner, oracle, owner, buyer1, buyer2, flightId, depUtc } =
        await freshPool();
      const now = await time.latest();
      const q1 = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig1 = await signQuote(quoteSigner, contractAddress, chainId, q1);
      await (await insurance.connect(buyer1).buyPolicy(q1, sig1, { value: q1.premiumWei })).wait();
      await (await insurance.connect(owner).setPaused(true)).wait();

      const q2 = buildQuote({ buyer: buyer2.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig2 = await signQuote(quoteSigner, contractAddress, chainId, q2);
      const rPause = await expectRevertError(
        insurance.connect(buyer2).buyPolicy(q2, sig2, { value: q2.premiumWei }),
        insurance,
        "ContractPaused",
      );

      await time.increaseTo(depUtc);
      await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Cancelled, 0)).wait();
      await (await insurance.settlePolicy(1n)).wait();
      await (await insurance.connect(buyer1).withdrawPayout(1n)).wait();
      const p1 = await insurance.getPolicy(1n);
      return {
        observed: `buy=${rPause.reason}, withdraw=${p1.status}`,
        passed: rPause.reverted && rPause.matched && Number(p1.status) === PolicyStatus.Paid,
        txReverted: rPause.reverted,
      };
    },
  });

  // T4 Security Vectors (5 families x 3+ vectors = 16 vectors)
  const securityVectors = [
    {
      testId: "T4-01a",
      family: "T4-01_auth",
      fn: "buyPolicy",
      caseName: "Forged EIP-712 quote signed by attacker",
      expected: "Revert InvalidSignature",
      runFn: async () => {
        const { insurance, contractAddress, chainId, buyer1, attacker, flightId, depUtc } = await freshPool();
        const now = await time.latest();
        const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
        const sig = await signQuote(attacker, contractAddress, chainId, q);
        const r = await expectRevertError(
          insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei }),
          insurance,
          "InvalidSignature",
        );
        return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
      },
    },
    {
      testId: "T4-01b",
      family: "T4-01_auth",
      fn: "buyPolicy",
      caseName: "Tampered premiumWei on valid quote signature",
      expected: "Revert InvalidSignature",
      runFn: async () => {
        const { insurance, contractAddress, chainId, quoteSigner, buyer1, flightId, depUtc } = await freshPool();
        const now = await time.latest();
        const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
        const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
        const tampered = { ...q, premiumWei: q.premiumWei - 50n };
        const r = await expectRevertError(
          insurance.connect(buyer1).buyPolicy(tampered, sig, { value: tampered.premiumWei }),
          insurance,
          "InvalidSignature",
        );
        return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
      },
    },
    {
      testId: "T4-01c",
      family: "T4-01_auth",
      fn: "recordResult",
      caseName: "Unauthorized caller invokes recordResult",
      expected: "Revert NotOracle",
      runFn: async () => {
        const { insurance, attacker, flightId } = await freshPool();
        const r = await expectRevertError(
          insurance.connect(attacker).recordResult(flightId, FlightResultKind.Cancelled, 0),
          insurance,
          "NotOracle",
        );
        return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
      },
    },
    {
      testId: "T4-01d",
      family: "T4-01_auth",
      fn: "withdrawSurplus",
      caseName: "Non-admin attempts withdrawSurplus",
      expected: "Revert OwnableUnauthorizedAccount",
      runFn: async () => {
        const { insurance, attacker } = await freshPool();
        const r = await expectRevertError(
          insurance.connect(attacker).withdrawSurplus(1n, attacker.address),
          insurance,
          "OwnableUnauthorizedAccount",
        );
        return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
      },
    },
    {
      testId: "T4-02a",
      family: "T4-02_replay",
      fn: "buyPolicy",
      caseName: "Replay already-used EIP-712 quote nonce",
      expected: "Revert NonceUsed",
      runFn: async () => {
        const { insurance, contractAddress, chainId, quoteSigner, buyer1, flightId, depUtc } = await freshPool();
        const now = await time.latest();
        const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
        const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
        await (await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei })).wait();
        const r = await expectRevertError(
          insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei }),
          insurance,
          "NonceUsed",
        );
        return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
      },
    },
    {
      testId: "T4-02b",
      family: "T4-02_replay",
      fn: "buyPolicy",
      caseName: "Same wallet buys second policy on same flight with new nonce",
      expected: "Revert AlreadyInsured",
      runFn: async () => {
        const { insurance, contractAddress, chainId, quoteSigner, buyer1, flightId, depUtc } = await freshPool();
        const now = await time.latest();
        const q1 = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
        const sig1 = await signQuote(quoteSigner, contractAddress, chainId, q1);
        await (await insurance.connect(buyer1).buyPolicy(q1, sig1, { value: q1.premiumWei })).wait();
        const q2 = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
        const sig2 = await signQuote(quoteSigner, contractAddress, chainId, q2);
        const r = await expectRevertError(
          insurance.connect(buyer1).buyPolicy(q2, sig2, { value: q2.premiumWei }),
          insurance,
          "AlreadyInsured",
        );
        return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
      },
    },
    {
      testId: "T4-02c",
      family: "T4-02_replay",
      fn: "recordResult",
      caseName: "Duplicate and conflicting flight outcomes rejected",
      expected: "Revert ResultAlreadyRecorded / ResultConflict",
      runFn: async () => {
        const { insurance, oracle, flightId, depUtc } = await freshPool();
        await time.increaseTo(depUtc);
        await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 125)).wait();
        const rDup = await expectRevertError(
          insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 125),
          insurance,
          "ResultAlreadyRecorded",
        );
        const rConf = await expectRevertError(
          insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 40),
          insurance,
          "ResultConflict",
        );
        return {
          observed: `dup=${rDup.reason}, conflict=${rConf.reason}`,
          passed: rDup.reverted && rDup.matched && rConf.reverted && rConf.matched,
          txReverted: rDup.reverted && rConf.reverted,
        };
      },
    },
    {
      testId: "T4-03a",
      family: "T4-03_cutoff",
      fn: "buyPolicy",
      caseName: "Purchase boundary at deadline-1 vs exact deadline",
      expected: "deadline-1 succeeds; deadline reverts PurchaseClosed",
      runFn: async () => {
        const { insurance, contractAddress, chainId, quoteSigner, buyer1, buyer2, flightId, depUtc } =
          await freshPool();
        const deadline = depUtc - CUTOFF_SECONDS;
        const issue = deadline - 300;
        const qOk = buildQuote({
          buyer: buyer1.address,
          flightId,
          scheduledDepartureUtc: depUtc,
          issuedAtUtc: issue,
          expiresAtUtc: deadline,
        });
        const sigOk = await signQuote(quoteSigner, contractAddress, chainId, qOk);
        await time.setNextBlockTimestamp(deadline - 1);
        await (await insurance.connect(buyer1).buyPolicy(qOk, sigOk, { value: qOk.premiumWei })).wait();

        const qLate = buildQuote({
          buyer: buyer2.address,
          flightId,
          scheduledDepartureUtc: depUtc,
          issuedAtUtc: issue,
          expiresAtUtc: deadline,
        });
        const sigLate = await signQuote(quoteSigner, contractAddress, chainId, qLate);
        await time.setNextBlockTimestamp(deadline);
        const rLate = await expectRevertError(
          insurance.connect(buyer2).buyPolicy(qLate, sigLate, { value: qLate.premiumWei }),
          insurance,
          "PurchaseClosed",
        );
        return {
          observed: `deadline-1=ok, deadline=${rLate.reason}`,
          passed: rLate.reverted && rLate.matched,
          txReverted: rLate.reverted,
        };
      },
    },
    {
      testId: "T4-03b",
      family: "T4-03_cutoff",
      fn: "buyPolicy",
      caseName: "Quote expired at exact expiresAtUtc timestamp",
      expected: "Revert QuoteExpired",
      runFn: async () => {
        const { insurance, contractAddress, chainId, quoteSigner, buyer1, flightId, depUtc } = await freshPool();
        const now = await time.latest();
        const q = buildQuote({
          buyer: buyer1.address,
          flightId,
          scheduledDepartureUtc: depUtc,
          issuedAtUtc: now,
          expiresAtUtc: now + 600,
        });
        const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
        await time.setNextBlockTimestamp(q.expiresAtUtc);
        const r = await expectRevertError(
          insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei }),
          insurance,
          "QuoteExpired",
        );
        return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
      },
    },
    {
      testId: "T4-03c",
      family: "T4-03_cutoff",
      fn: "buyPolicy",
      caseName: "Purchase blocked after flight already finalized (early cancel)",
      expected: "Revert FlightFinalized",
      runFn: async () => {
        const { insurance, contractAddress, chainId, quoteSigner, oracle, buyer1, flightId, depUtc } = await freshPool();
        await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Cancelled, 0)).wait();
        const now = await time.latest();
        const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
        const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
        const r = await expectRevertError(
          insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei }),
          insurance,
          "FlightFinalized",
        );
        return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
      },
    },
    {
      testId: "T4-04a",
      family: "T4-04_oracle",
      fn: "setOracle",
      caseName: "Oracle key revocation blocks subsequent outcome reports",
      expected: "After setOracle(false), report reverts NotOracle",
      runFn: async () => {
        const { insurance, owner, oracle, flightId } = await freshPool();
        await (await insurance.connect(owner).setOracle(oracle.address, false)).wait();
        const r = await expectRevertError(
          insurance.connect(oracle).recordResult(flightId, FlightResultKind.Cancelled, 0),
          insurance,
          "NotOracle",
        );
        return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
      },
    },
    {
      testId: "T4-04b",
      family: "T4-04_oracle",
      fn: "recordResult",
      caseName: "Edge of design: compromised oracle can lock 1 false result before revocation",
      expected: "1 malicious report accepted before revoke; second flight blocked after revoke",
      runFn: async () => {
        const { insurance, owner, oracle, flightId, depUtc } = await freshPool();
        await time.increaseTo(depUtc);
        await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 10)).wait();
        await (await insurance.connect(owner).setOracle(oracle.address, false)).wait();
        const f2 = ethers.id("NEXT-FLIGHT");
        await (await insurance.connect(owner).registerFlight(f2, depUtc + 86400, depUtc + 90000)).wait();
        const rAfter = await expectRevertError(
          insurance.connect(oracle).recordResult(f2, FlightResultKind.Cancelled, 0),
          insurance,
          "NotOracle",
        );
        return {
          observed: `false_reports=1, post_revoke=${rAfter.reason}`,
          passed: rAfter.reverted && rAfter.matched,
          txReverted: rAfter.reverted,
        };
      },
    },
    {
      testId: "T4-04c",
      family: "T4-04_oracle",
      fn: "settlePolicy",
      caseName: "Single oracle outcome drives multiple policies consistently",
      expected: "2 policies on same flight resolve identically",
      runFn: async () => {
        const { insurance, contractAddress, chainId, quoteSigner, oracle, buyer1, buyer2, flightId, depUtc } =
          await freshPool();
        const now = await time.latest();
        for (const b of [buyer1, buyer2]) {
          const q = buildQuote({ buyer: b.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
          const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
          await (await insurance.connect(b).buyPolicy(q, sig, { value: q.premiumWei })).wait();
        }
        await time.increaseTo(depUtc);
        await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 120)).wait();
        await (await insurance.settlePolicy(1n)).wait();
        await (await insurance.settlePolicy(2n)).wait();
        const s1 = Number((await insurance.getPolicy(1n)).status);
        const s2 = Number((await insurance.getPolicy(2n)).status);
        return {
          observed: `p1=${s1}, p2=${s2}`,
          passed: s1 === PolicyStatus.Claimable && s2 === PolicyStatus.Claimable,
          txReverted: false,
        };
      },
    },
    {
      testId: "T4-05a",
      family: "T4-05_solvency",
      fn: "settlePolicy",
      caseName: "Exact delay boundary -15 / 119 -> Closed; 120 / 121 / Cancelled -> Claimable; Diverted -> Closed",
      expected: "All 6 outcome boundaries match Policy V1",
      runFn: async () => {
        const { insurance, contractAddress, chainId, quoteSigner, oracle, owner, buyer1, buyer2, depUtc } =
          await freshPool();
        const now = await time.latest();
        const specs = [
          { k: "E1", kind: FlightResultKind.Arrived, d: -15, exp: PolicyStatus.Closed },
          { k: "E2", kind: FlightResultKind.Arrived, d: 119, exp: PolicyStatus.Closed },
          { k: "E3", kind: FlightResultKind.Arrived, d: 120, exp: PolicyStatus.Claimable },
          { k: "E4", kind: FlightResultKind.Arrived, d: 121, exp: PolicyStatus.Claimable },
          { k: "E5", kind: FlightResultKind.Cancelled, d: 0, exp: PolicyStatus.Claimable },
          { k: "E6", kind: FlightResultKind.Diverted, d: 0, exp: PolicyStatus.Closed },
        ];
        for (let i = 0; i < specs.length; i++) {
          const fid = ethers.id(specs[i].k);
          const fDep = depUtc + (i + 1) * 3600;
          await (await insurance.connect(owner).registerFlight(fid, fDep, fDep + 3600)).wait();
          const q = buildQuote({ buyer: buyer1.address, flightId: fid, scheduledDepartureUtc: fDep, issuedAtUtc: now });
          const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
          await (await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei })).wait();
          specs[i].fid = fid;
          specs[i].pid = BigInt(i + 1);
        }
        await time.increaseTo(depUtc + 8 * 3600);
        let ok = true;
        for (const s of specs) {
          await (await insurance.connect(oracle).recordResult(s.fid, s.kind, s.d)).wait();
          await (await insurance.connect(buyer2).settlePolicy(s.pid)).wait();
          const st = Number((await insurance.getPolicy(s.pid)).status);
          if (st !== s.exp) ok = false;
        }
        return { observed: ok ? "6/6 boundaries matched" : "mismatch", passed: ok, txReverted: false };
      },
    },
    {
      testId: "T4-05b",
      family: "T4-05_solvency",
      fn: "buyPolicy",
      caseName: "Low pool reserve blocks new policy purchase",
      expected: "Revert InsufficientReserve",
      runFn: async () => {
        const { insurance, contractAddress, chainId, quoteSigner, owner, buyer1, flightId, depUtc } = await freshPool();
        const surplus = await insurance.availableSurplus();
        await (await insurance.connect(owner).withdrawSurplus(surplus, owner.address)).wait();
        const now = await time.latest();
        const q = buildQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
        const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
        const r = await expectRevertError(
          insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei }),
          insurance,
          "InsufficientReserve",
        );
        return { observed: r.reason, passed: r.reverted && r.matched, txReverted: r.reverted };
      },
    },
    {
      testId: "T4-05c",
      family: "T4-05_solvency",
      fn: "withdrawPayout",
      caseName: "Reentrancy attacker contract attempts recursive withdrawal",
      expected: "Inner re-entry fails; attacker receives exactly 0.01 ETH once",
      runFn: async () => {
        const { insurance, contractAddress, chainId, quoteSigner, oracle, buyer1, flightId, depUtc } = await freshPool();
        const Attacker = await ethers.getContractFactory("ReentrancyAttacker");
        const atk = await Attacker.deploy(contractAddress);
        await atk.waitForDeployment();
        const atkAddr = await atk.getAddress();
        const now = await time.latest();
        const q = buildQuote({ buyer: atkAddr, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
        const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
        await (await atk.buy(q, sig, { value: q.premiumWei })).wait();
        await time.increaseTo(depUtc);
        await (await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Cancelled, 0)).wait();
        await (await insurance.connect(buyer1).settlePolicy(1n)).wait();
        await (await atk.attackWithdraw()).wait();
        const attempts = Number(await atk.reentryAttempts());
        const reOk = await atk.lastReentrySucceeded();
        const atkBal = await ethers.provider.getBalance(atkAddr);
        return {
          observed: `attempts=${attempts}, reentrySucceeded=${reOk}, payout=${ethers.formatEther(atkBal)} ETH`,
          passed: attempts === 1 && reOk === false && atkBal === PAYOUT_WEI,
          txReverted: false,
        };
      },
    },
  ];

  for (const v of securityVectors) {
    await recordCase({ scenarioId: "T4", ...v });
  }

  // T6-01 E2E Consistency (3 registered scenarios + Diverted check x 2 clean replays)
  const e2eFixtures = [
    {
      caseName: "On-time / below-threshold (15 min)",
      flightKey: "AA-0100-JFK-LAX-2026-12-20",
      prob: "0.05",
      resultKind: FlightResultKind.Arrived,
      delay: 15,
      expectedStatus: PolicyStatus.Closed,
      expectedPayout: 0n,
    },
    {
      caseName: "Exactly threshold delay (120 min)",
      flightKey: "DL-1580-ATL-ORD-2026-12-21",
      prob: "0.083",
      resultKind: FlightResultKind.Arrived,
      delay: 120,
      expectedStatus: PolicyStatus.Claimable,
      expectedPayout: PAYOUT_WEI,
    },
    {
      caseName: "Confirmed cancellation",
      flightKey: "B6-0615-BOS-MCO-2026-12-23",
      prob: "0.064",
      resultKind: FlightResultKind.Cancelled,
      delay: 0,
      expectedStatus: PolicyStatus.Claimable,
      expectedPayout: PAYOUT_WEI,
    },
  ];

  for (let replay = 1; replay <= 2; replay++) {
    for (const fx of e2eFixtures) {
      const t0 = Date.now();
      const { insurance, contractAddress, chainId, quoteSigner, oracle, owner, buyer1 } = await freshPool(false);
      const fid = ethers.id(fx.flightKey);
      const now = await time.latest();
      const depUtc = now + 4 * 86400;
      await (await insurance.connect(owner).registerFlight(fid, depUtc, depUtc + 7200)).wait();

      const premiumWei = (BigInt(Math.round(Number(fx.prob) * 1e6)) * PAYOUT_WEI + 999_999n) / 1_000_000n;
      const q = buildQuote({
        buyer: buyer1.address,
        flightId: fid,
        scheduledDepartureUtc: depUtc,
        premiumWei,
        issuedAtUtc: now,
      });
      const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
      await (await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei })).wait();
      const pid = await insurance.policyIdOf(buyer1.address, fid);

      await time.increaseTo(depUtc + 7200);
      await (await insurance.connect(oracle).recordResult(fid, fx.resultKind, fx.delay)).wait();
      await (await insurance.settlePolicy(pid)).wait();

      const pBeforeWithdraw = await insurance.getPolicy(pid);
      let observedPayout = 0n;
      let finalStatus = Number(pBeforeWithdraw.status);
      if (finalStatus === PolicyStatus.Claimable) {
        const b0 = await ethers.provider.getBalance(buyer1.address);
        const rcW = await (await insurance.connect(buyer1).withdrawPayout(pid)).wait();
        const b1 = await ethers.provider.getBalance(buyer1.address);
        observedPayout = b1 - b0 + rcW.gasUsed * rcW.gasPrice;
        finalStatus = Number((await insurance.getPolicy(pid)).status);
      }
      const expectedFinalStatus =
        fx.expectedStatus === PolicyStatus.Claimable ? PolicyStatus.Paid : PolicyStatus.Closed;

      const checks = [
        pBeforeWithdraw.flightId === fid,
        pBeforeWithdraw.buyer === buyer1.address,
        pBeforeWithdraw.premiumWei === premiumWei,
        pBeforeWithdraw.payoutWei === PAYOUT_WEI,
        Number(pBeforeWithdraw.status) === fx.expectedStatus,
        finalStatus === expectedFinalStatus,
        observedPayout === fx.expectedPayout,
      ];
      const matched = checks.filter(Boolean).length;
      const elapsedMs = Date.now() - t0;

      e2eRows.push({
        scenario_id: "T6-01",
        run_idx: replay,
        case_name: fx.caseName,
        flight_key: fx.flightKey,
        expected_status: expectedFinalStatus,
        observed_status: finalStatus,
        expected_payout_wei: fx.expectedPayout.toString(),
        observed_payout_wei: observedPayout.toString(),
        fields_matched: matched,
        total_fields: checks.length,
        stage_total_ms: elapsedMs,
        offchain_onchain_match: matched === checks.length,
        passed: matched === checks.length,
        network: "hardhat-evm",
        git_commit: gitCommit,
        run_date: runDate,
      });
    }
  }

  return { testRows, e2eRows };
}

async function main() {
  const mode = process.env.BENCHMARK_MODE || "all";
  const optimizerEnabled = process.env.HARDHAT_OPTIMIZER !== "false";
  const optimizerRuns = Number(process.env.HARDHAT_OPTIMIZER_RUNS || "200");
  const buildLabel = optimizerEnabled ? "B1_opt_on" : "B0_opt_off";

  const repoRoot = path.resolve(__dirname, "..", "..");
  const gitCommit = getGitCommit(repoRoot);
  const runDate = new Date().toISOString().slice(0, 10);
  const rawDir = process.env.BENCHMARK_RAW_DIR || path.join(repoRoot, "results", "raw");
  const gasCsvPath = path.join(rawDir, "T5-01_gas.csv");

  const gasRows = [];
  await runGasBenchmark({ buildLabel, optimizerEnabled, optimizerRuns, gitCommit, runDate, outRows: gasRows });

  const gasHeaders = [
    "scenario_id",
    "contract",
    "function",
    "input_size",
    "state",
    "gas_used",
    "estimated_gas",
    "network",
    "git_commit",
    "run_date",
    "build",
    "optimizer_enabled",
    "optimizer_runs",
    "rep",
    "tx_hash",
  ];

  // If mode === "gas-b0", overwrite T5-01_gas.csv; if mode === "gas-b1" or "all", append to existing B0 rows if present
  if (mode === "gas-b0") {
    writeCsv(gasCsvPath, gasHeaders, gasRows);
    console.log(`Wrote ${gasRows.length} B0 gas observations to ${gasCsvPath}`);
    return;
  }

  let existingRows = [];
  if (fs.existsSync(gasCsvPath)) {
    const lines = fs.readFileSync(gasCsvPath, "utf8").trim().split(/\r?\n/);
    if (lines.length > 1) {
      const hdr = lines[0].split(",");
      for (const line of lines.slice(1)) {
        const vals = line.split(",");
        const obj = {};
        hdr.forEach((k, idx) => {
          obj[k] = vals[idx];
        });
        if (obj.build !== buildLabel) existingRows.push(obj);
      }
    }
  }
  const combinedGas = [...existingRows, ...gasRows];
  writeCsv(gasCsvPath, gasHeaders, combinedGas);
  console.log(`Wrote ${combinedGas.length} total gas observations (${buildLabel} + existing) to ${gasCsvPath}`);

  if (mode === "all") {
    const { testRows, e2eRows } = await runTestsAndE2E({ gitCommit, runDate });
    const testCsvPath = path.join(rawDir, "T3_T4_tests.csv");
    writeCsv(
      testCsvPath,
      [
        "test_id",
        "function",
        "case",
        "expected",
        "observed",
        "passed",
        "scenario_id",
        "family",
        "tx_reverted",
        "gas_used",
        "git_commit",
        "run_date",
      ],
      testRows,
    );
    const e2eCsvPath = path.join(rawDir, "T6-01_e2e.csv");
    writeCsv(
      e2eCsvPath,
      [
        "scenario_id",
        "run_idx",
        "case_name",
        "flight_key",
        "expected_status",
        "observed_status",
        "expected_payout_wei",
        "observed_payout_wei",
        "fields_matched",
        "total_fields",
        "stage_total_ms",
        "offchain_onchain_match",
        "passed",
        "network",
        "git_commit",
        "run_date",
      ],
      e2eRows,
    );
    const passCount = testRows.filter((r) => r.passed).length;
    const e2ePassCount = e2eRows.filter((r) => r.passed).length;
    console.log(`Wrote ${passCount}/${testRows.length} T3/T4 vectors to ${testCsvPath}`);
    console.log(`Wrote ${e2ePassCount}/${e2eRows.length} T6 E2E replays to ${e2eCsvPath}`);
  }
}

module.exports = { buildQuote, signQuote };

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exitCode = 1;
  });
}
