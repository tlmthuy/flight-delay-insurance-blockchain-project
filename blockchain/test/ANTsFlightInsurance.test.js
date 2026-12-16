const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

const PAYOUT_WEI = 10n ** 16n; // 0.01 ETH
const DELAY_THRESHOLD = 120;
const CUTOFF_SECONDS = 86400;
const QUOTE_TTL = 900;

const FlightResultKind = {
  None: 0,
  Arrived: 1,
  Cancelled: 2,
  Diverted: 3,
};

const PolicyStatus = {
  None: 0,
  Active: 1,
  Claimable: 2,
  Paid: 3,
  Closed: 4,
};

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

async function signQuote(signer, contractAddress, chainId, quote) {
  const domain = {
    name: "ANTsFlightInsurance",
    version: "1",
    chainId,
    verifyingContract: contractAddress,
  };
  return signer.signTypedData(domain, QUOTE_TYPES, quote);
}

function makeQuote({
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

describe("ANTsFlightInsurance — Policy V1 Functional (T3) & Security (T4)", function () {
  async function deployFixture() {
    const [owner, quoteSigner, oracle, buyer1, buyer2, attacker] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("ANTsFlightInsurance");
    const insurance = await Factory.deploy(quoteSigner.address, oracle.address);
    await insurance.waitForDeployment();
    const contractAddress = await insurance.getAddress();
    const { chainId } = await ethers.provider.getNetwork();

    // Fund pool with 0.1 ETH (10 policies of 0.01 ETH reserve capacity)
    await insurance.connect(owner).fund({ value: ethers.parseEther("0.1") });

    const now = await time.latest();
    const depUtc = now + 4 * 86400; // 4 days ahead
    const arrUtc = depUtc + 7200;
    const flightKey = "AA-0100-JFK-LAX-2026-12-20";
    const flightId = ethers.id(flightKey);
    await insurance.connect(owner).registerFlight(flightId, depUtc, arrUtc);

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
      arrUtc,
    };
  }

  async function assertSolvencyInvariant(insurance) {
    const bal = await ethers.provider.getBalance(await insurance.getAddress());
    const reserved = await insurance.totalReserved();
    const owed = await insurance.totalOwed();
    expect(bal).to.be.gte(reserved + owed);
    expect(await insurance.availableSurplus()).to.equal(bal - reserved - owed);
  }

  describe("B2 · Same-flight settlement", function () {
    async function batchFixture() {
      const fixture = await deployFixture();
      const { insurance, owner, quoteSigner, contractAddress, chainId, buyer1, buyer2, flightId, depUtc } = fixture;
      const otherFlight = ethers.id("other-flight");
      await insurance.connect(owner).registerFlight(otherFlight, depUtc, depUtc + 7200);
      for (const [buyer, id] of [[buyer1, flightId], [buyer2, flightId], [buyer1, otherFlight]]) {
        const quote = makeQuote({ buyer: buyer.address, flightId: id, scheduledDepartureUtc: depUtc, issuedAtUtc: await time.latest() });
        const signature = await signQuote(quoteSigner, contractAddress, chainId, quote);
        await insurance.connect(buyer).buyPolicy(quote, signature, { value: quote.premiumWei });
      }
      return { ...fixture, otherFlight };
    }

    for (const [kind, delay, status] of [[FlightResultKind.Arrived, 119, PolicyStatus.Closed],
      [FlightResultKind.Arrived, 120, PolicyStatus.Claimable], [FlightResultKind.Cancelled, 0, PolicyStatus.Claimable]]) {
      it(`settles the group for result ${kind}/${delay} with per-policy events and reserves`, async function () {
        const { insurance, oracle, buyer1, buyer2, attacker, flightId, depUtc } = await batchFixture();
        await time.increaseTo(depUtc);
        await insurance.connect(oracle).recordResult(flightId, kind, delay);
        const owed = status === PolicyStatus.Claimable ? PAYOUT_WEI : 0n;
        await expect(insurance.connect(attacker).settlePolicies(flightId, [1, 2]))
          .to.emit(insurance, "PolicySettled").withArgs(1, status, owed)
          .and.to.emit(insurance, "PolicySettled").withArgs(2, status, owed);
        expect((await insurance.getPolicy(3)).status).to.equal(PolicyStatus.Active);
        expect(await insurance.totalReserved()).to.equal(PAYOUT_WEI);
        expect(await insurance.totalOwed()).to.equal(2n * owed);
        await assertSolvencyInvariant(insurance);
        if (owed) {
          await expect(insurance.connect(attacker).withdrawPayout(1)).to.be.revertedWithCustomError(insurance, "NotPolicyOwner");
          await expect(insurance.connect(buyer1).withdrawPayout(1)).to.emit(insurance, "PayoutWithdrawn").withArgs(1, buyer1.address, owed);
          await expect(insurance.connect(buyer2).withdrawPayout(2)).to.emit(insurance, "PayoutWithdrawn").withArgs(2, buyer2.address, owed);
          await expect(insurance.connect(buyer1).withdrawPayout(1)).to.be.revertedWithCustomError(insurance, "NotClaimable");
          expect(await insurance.totalOwed()).to.equal(0n);
        }
      });
    }

    it("rejects invalid batches atomically and preserves individual settlement", async function () {
      const { insurance, oracle, flightId, depUtc } = await batchFixture();
      for (const ids of [[], Array(11).fill(1)]) {
        await expect(insurance.settlePolicies(flightId, ids)).to.be.revertedWithCustomError(insurance, "InvalidSettlementBatchSize");
      }
      await expect(insurance.settlePolicies(flightId, [1])).to.be.revertedWithCustomError(insurance, "NoResult");
      await time.increaseTo(depUtc);
      await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 120);
      for (const [id, error] of [[1, "PolicyNotActive"], [3, "SettlementFlightMismatch"], [99, "PolicyNotFound"]]) {
        await expect(insurance.settlePolicies(flightId, [1, id])).to.be.revertedWithCustomError(insurance, error);
        expect((await insurance.getPolicy(1)).status).to.equal(PolicyStatus.Active);
        expect(await insurance.totalReserved()).to.equal(3n * PAYOUT_WEI);
        expect(await insurance.totalOwed()).to.equal(0n);
      }
      await insurance.settlePolicy(2);
      await expect(insurance.settlePolicies(flightId, [1, 2])).to.be.revertedWithCustomError(insurance, "PolicyNotActive");
      await expect(insurance.settlePolicy(1)).to.emit(insurance, "PolicySettled").withArgs(1, PolicyStatus.Claimable, PAYOUT_WEI);
    });
  });

  describe("T3 · Functional matrix", function () {
    it("T3-01: fund positive value increases balance and surplus; zero value reverts", async function () {
      const { insurance, buyer1 } = await deployFixture();
      await expect(insurance.connect(buyer1).fund({ value: ethers.parseEther("0.05") }))
        .to.emit(insurance, "PoolFunded")
        .withArgs(buyer1.address, ethers.parseEther("0.05"));
      expect(await insurance.availableSurplus()).to.equal(ethers.parseEther("0.15"));
      await expect(insurance.connect(buyer1).fund({ value: 0 })).to.be.revertedWithCustomError(
        insurance,
        "ZeroAmount",
      );
      await assertSolvencyInvariant(insurance);
    });

    it("T3-02: buyPolicy succeeds with valid EIP-712 quote and exact premium; rejects wrong buyer/value/flight/terms", async function () {
      const { insurance, contractAddress, chainId, quoteSigner, buyer1, buyer2, flightId, depUtc } =
        await deployFixture();
      const now = await time.latest();
      const q = makeQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig = await signQuote(quoteSigner, contractAddress, chainId, q);

      const future = makeQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now + 60 });
      const futureSignature = await signQuote(quoteSigner, contractAddress, chainId, future);
      await expect(insurance.connect(buyer1).buyPolicy(future, futureSignature, { value: future.premiumWei }))
        .to.be.revertedWithCustomError(insurance, "InvalidTerms");

      await expect(insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei }))
        .to.emit(insurance, "PolicyPurchased")
        .withArgs(1n, buyer1.address, flightId, q.premiumWei, q.payoutWei, q.nonce);

      const p = await insurance.getPolicy(1n);
      expect(p.buyer).to.equal(buyer1.address);
      expect(p.status).to.equal(PolicyStatus.Active);
      expect(await insurance.totalReserved()).to.equal(PAYOUT_WEI);

      const q2 = makeQuote({ buyer: buyer2.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig2 = await signQuote(quoteSigner, contractAddress, chainId, q2);
      await expect(
        insurance.connect(buyer1).buyPolicy(q2, sig2, { value: q2.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "WrongBuyer");

      await expect(
        insurance.connect(buyer2).buyPolicy(q2, sig2, { value: q2.premiumWei - 1n }),
      ).to.be.revertedWithCustomError(insurance, "WrongPremium");

      const qBadTerms = makeQuote({
        buyer: buyer2.address,
        flightId,
        scheduledDepartureUtc: depUtc,
        payoutWei: PAYOUT_WEI * 2n,
        issuedAtUtc: now,
      });
      const sigBadTerms = await signQuote(quoteSigner, contractAddress, chainId, qBadTerms);
      await expect(
        insurance.connect(buyer2).buyPolicy(qBadTerms, sigBadTerms, { value: qBadTerms.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "InvalidTerms");

      const qUnreg = makeQuote({
        buyer: buyer2.address,
        flightId: ethers.id("UA-9999-ORD-SFO-2026-12-25"),
        scheduledDepartureUtc: depUtc,
        issuedAtUtc: now,
      });
      const sigUnreg = await signQuote(quoteSigner, contractAddress, chainId, qUnreg);
      await expect(
        insurance.connect(buyer2).buyPolicy(qUnreg, sigUnreg, { value: qUnreg.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "FlightNotRegistered");

      await assertSolvencyInvariant(insurance);
    });

    it("T3-03: recordResult accepts Arrived after departure and Cancelled anytime; rejects None and too-early arrival", async function () {
      const { insurance, oracle, owner, flightId, depUtc } = await deployFixture();
      await expect(
        insurance.connect(oracle).recordResult(flightId, FlightResultKind.None, 0),
      ).to.be.revertedWithCustomError(insurance, "InvalidResultKind");

      await expect(
        insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 120),
      ).to.be.revertedWithCustomError(insurance, "ResultTooEarly");

      await time.increaseTo(depUtc);
      await expect(insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 120))
        .to.emit(insurance, "FlightResultRecorded")
        .withArgs(flightId, FlightResultKind.Arrived, 120, oracle.address);

      // Cancelled can be recorded even before scheduled departure on another flight
      const flight2 = ethers.id("DL-1580-ATL-ORD-2026-12-21");
      const dep2 = depUtc + 86400;
      await insurance.connect(owner).registerFlight(flight2, dep2, dep2 + 3600);
      await expect(insurance.connect(oracle).recordResult(flight2, FlightResultKind.Cancelled, 0))
        .to.emit(insurance, "FlightResultRecorded")
        .withArgs(flight2, FlightResultKind.Cancelled, 0, oracle.address);
    });

    it("T3-04 & T3-05 & T3-06: settlePolicy, withdrawPayout, and missing-outcome reserve preservation", async function () {
      const { insurance, contractAddress, chainId, quoteSigner, oracle, buyer1, buyer2, owner, flightId, depUtc } =
        await deployFixture();
      const now = await time.latest();
      const q1 = makeQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig1 = await signQuote(quoteSigner, contractAddress, chainId, q1);
      await insurance.connect(buyer1).buyPolicy(q1, sig1, { value: q1.premiumWei });

      // T3-06: Missing outcome rejects premature settlement and holds full reserve
      await expect(insurance.connect(buyer2).settlePolicy(1n)).to.be.revertedWithCustomError(insurance, "NoResult");
      const pActive = await insurance.getPolicy(1n);
      expect(pActive.status).to.equal(PolicyStatus.Active);
      expect(await insurance.totalReserved()).to.equal(PAYOUT_WEI);

      const surplusBefore = await insurance.availableSurplus();
      await expect(
        insurance.connect(owner).withdrawSurplus(surplusBefore + 1n, owner.address),
      ).to.be.revertedWithCustomError(insurance, "ExceedsSurplus");

      // Record eligible delay and settle by third party (buyer2)
      await time.increaseTo(depUtc + 7200);
      await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 125);
      await expect(insurance.connect(buyer2).settlePolicy(1n))
        .to.emit(insurance, "PolicySettled")
        .withArgs(1n, PolicyStatus.Claimable, PAYOUT_WEI);

      expect(await insurance.totalReserved()).to.equal(0n);
      expect(await insurance.totalOwed()).to.equal(PAYOUT_WEI);

      // Re-settling reverts
      await expect(insurance.connect(buyer2).settlePolicy(1n)).to.be.revertedWithCustomError(
        insurance,
        "PolicyNotActive",
      );

      // Non-owner cannot withdraw
      await expect(insurance.connect(buyer2).withdrawPayout(1n)).to.be.revertedWithCustomError(
        insurance,
        "NotPolicyOwner",
      );

      // Owner withdraws once
      const beforeBal = await ethers.provider.getBalance(buyer1.address);
      const tx = await insurance.connect(buyer1).withdrawPayout(1n);
      const rc = await tx.wait();
      const gasCost = rc.gasUsed * rc.gasPrice;
      const afterBal = await ethers.provider.getBalance(buyer1.address);
      expect(afterBal - beforeBal + gasCost).to.equal(PAYOUT_WEI);
      expect((await insurance.getPolicy(1n)).status).to.equal(PolicyStatus.Paid);
      expect(await insurance.totalOwed()).to.equal(0n);

      // Second withdrawal reverts
      await expect(insurance.connect(buyer1).withdrawPayout(1n)).to.be.revertedWithCustomError(
        insurance,
        "NotClaimable",
      );
      await assertSolvencyInvariant(insurance);
    });

    it("T3-07: admin role updates, zero-address checks, and pause behavior", async function () {
      const { insurance, contractAddress, chainId, owner, quoteSigner, buyer1, buyer2, attacker, flightId, depUtc } =
        await deployFixture();
      await expect(insurance.connect(attacker).setQuoteSigner(attacker.address)).to.be.revertedWithCustomError(
        insurance,
        "OwnableUnauthorizedAccount",
      );
      await expect(insurance.connect(owner).setQuoteSigner(ethers.ZeroAddress)).to.be.revertedWithCustomError(
        insurance,
        "ZeroAddress",
      );
      await expect(insurance.connect(owner).setOracle(ethers.ZeroAddress, true)).to.be.revertedWithCustomError(
        insurance,
        "ZeroAddress",
      );

      await expect(insurance.connect(owner).setQuoteSigner(buyer2.address))
        .to.emit(insurance, "RoleUpdated")
        .withArgs(buyer2.address, "QUOTE_SIGNER", true);

      await expect(insurance.connect(owner).setPaused(true))
        .to.emit(insurance, "PausedStateChanged")
        .withArgs(true);

      const now = await time.latest();
      const q = makeQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig = await signQuote(buyer2, contractAddress, chainId, q);
      await expect(
        insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "ContractPaused");
      await insurance.connect(owner).setPaused(false);
      await insurance.connect(owner).setQuoteSigner(quoteSigner.address);
      await expect(insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei })).to.be.revertedWithCustomError(
        insurance,
        "InvalidSignature",
      );
    });
  });

  describe("T4 · Security & abuse vectors", function () {
    it("T4-01: unauthorized quote signer, unauthorized oracle, non-owner admin, and quote tampering revert", async function () {
      const { insurance, contractAddress, chainId, quoteSigner, buyer1, attacker, flightId, depUtc } =
        await deployFixture();
      const now = await time.latest();
      const q = makeQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });

      // T4-01a: Forged quote signed by attacker
      const forgedSig = await signQuote(attacker, contractAddress, chainId, q);
      await expect(
        insurance.connect(buyer1).buyPolicy(q, forgedSig, { value: q.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "InvalidSignature");

      // T4-01b: Tampered premium after valid signature
      const validSig = await signQuote(quoteSigner, contractAddress, chainId, q);
      const tampered = { ...q, premiumWei: q.premiumWei - 100n };
      await expect(
        insurance.connect(buyer1).buyPolicy(tampered, validSig, { value: tampered.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "InvalidSignature");

      // T4-01c: Unauthorized oracle
      await expect(
        insurance.connect(attacker).recordResult(flightId, FlightResultKind.Cancelled, 0),
      ).to.be.revertedWithCustomError(insurance, "NotOracle");

      // T4-01d: Non-owner withdrawSurplus
      await expect(
        insurance.connect(attacker).withdrawSurplus(1n, attacker.address),
      ).to.be.revertedWithCustomError(insurance, "OwnableUnauthorizedAccount");
    });

    it("T4-02: nonce replay, duplicate wallet policy, duplicate oracle result, and conflicting result revert", async function () {
      const { insurance, contractAddress, chainId, quoteSigner, oracle, buyer1, buyer2, flightId, depUtc } =
        await deployFixture();
      const now = await time.latest();
      const q1 = makeQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig1 = await signQuote(quoteSigner, contractAddress, chainId, q1);
      await insurance.connect(buyer1).buyPolicy(q1, sig1, { value: q1.premiumWei });

      // T4-02a: Replay same nonce
      await expect(
        insurance.connect(buyer1).buyPolicy(q1, sig1, { value: q1.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "NonceUsed");

      // T4-02b: Same buyer, new nonce, same flight -> AlreadyInsured; different buyer -> succeeds
      const q1Dup = makeQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig1Dup = await signQuote(quoteSigner, contractAddress, chainId, q1Dup);
      await expect(
        insurance.connect(buyer1).buyPolicy(q1Dup, sig1Dup, { value: q1Dup.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "AlreadyInsured");

      const q2 = makeQuote({ buyer: buyer2.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig2 = await signQuote(quoteSigner, contractAddress, chainId, q2);
      await expect(insurance.connect(buyer2).buyPolicy(q2, sig2, { value: q2.premiumWei })).to.emit(
        insurance,
        "PolicyPurchased",
      );

      // T4-02c & T4-02d: Duplicate identical vs conflicting oracle result
      await time.increaseTo(depUtc);
      await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 125);
      await expect(
        insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 125),
      ).to.be.revertedWithCustomError(insurance, "ResultAlreadyRecorded");
      await expect(
        insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 50),
      ).to.be.revertedWithCustomError(insurance, "ResultConflict");
    });

    it("T4-03: strict timestamp boundaries (cutoff-1 vs cutoff, expiry-1 vs expiry, finalized flight)", async function () {
      const { insurance, contractAddress, chainId, quoteSigner, oracle, owner, buyer1, buyer2, flightId, depUtc } =
        await deployFixture();
      const deadline = depUtc - CUTOFF_SECONDS;

      // T4-03a: Quote expires at exact expiresAtUtc
      const now0 = await time.latest();
      const qExp = makeQuote({
        buyer: buyer1.address,
        flightId,
        scheduledDepartureUtc: depUtc,
        issuedAtUtc: now0,
        expiresAtUtc: now0 + 600,
      });
      const sigExp = await signQuote(quoteSigner, contractAddress, chainId, qExp);
      await time.setNextBlockTimestamp(qExp.expiresAtUtc);
      await expect(
        insurance.connect(buyer1).buyPolicy(qExp, sigExp, { value: qExp.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "QuoteExpired");

      // T4-03b: Succeeds at deadline - 1, rejects at exact deadline
      const issue1 = deadline - 300;
      const qValidAtCutoffMinus1 = makeQuote({
        buyer: buyer1.address,
        flightId,
        scheduledDepartureUtc: depUtc,
        issuedAtUtc: issue1,
        expiresAtUtc: deadline,
      });
      const sigValid = await signQuote(quoteSigner, contractAddress, chainId, qValidAtCutoffMinus1);
      await time.setNextBlockTimestamp(deadline - 1);
      await expect(
        insurance.connect(buyer1).buyPolicy(qValidAtCutoffMinus1, sigValid, { value: qValidAtCutoffMinus1.premiumWei }),
      ).to.emit(insurance, "PolicyPurchased");

      const qAtDeadline = makeQuote({
        buyer: buyer2.address,
        flightId,
        scheduledDepartureUtc: depUtc,
        issuedAtUtc: issue1,
        expiresAtUtc: deadline,
      });
      const sigAtDeadline = await signQuote(quoteSigner, contractAddress, chainId, qAtDeadline);
      await time.setNextBlockTimestamp(deadline);
      await expect(
        insurance.connect(buyer2).buyPolicy(qAtDeadline, sigAtDeadline, { value: qAtDeadline.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "PurchaseClosed");

      // T4-03c: Flight already cancelled before cutoff locks new purchases
      const flight2 = ethers.id("UA-0523-ORD-SFO-2026-12-22");
      const dep2 = depUtc + 2 * 86400;
      await insurance.connect(owner).registerFlight(flight2, dep2, dep2 + 3600);
      await insurance.connect(oracle).recordResult(flight2, FlightResultKind.Cancelled, 0);
      const now2 = await time.latest();
      const qCancel = makeQuote({
        buyer: buyer2.address,
        flightId: flight2,
        scheduledDepartureUtc: dep2,
        issuedAtUtc: now2,
      });
      const sigCancel = await signQuote(quoteSigner, contractAddress, chainId, qCancel);
      await expect(
        insurance.connect(buyer2).buyPolicy(qCancel, sigCancel, { value: qCancel.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "FlightFinalized");
    });

    it("T4-04: oracle revocation and quantified single-oracle trust boundary", async function () {
      const { insurance, contractAddress, chainId, quoteSigner, oracle, owner, buyer1, flightId, depUtc } =
        await deployFixture();
      const now = await time.latest();
      const q = makeQuote({ buyer: buyer1.address, flightId, scheduledDepartureUtc: depUtc, issuedAtUtc: now });
      const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
      await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei });

      // Edge-of-design quantified finding: before revocation, a compromised authorized oracle
      // can submit 1 immutable false outcome; afterwards, revoking stops any further flights.
      await time.increaseTo(depUtc);
      await insurance.connect(oracle).recordResult(flightId, FlightResultKind.Arrived, 10); // false on-time vs true delay
      await insurance.connect(owner).setOracle(oracle.address, false);

      const flight2 = ethers.id("B6-0615-BOS-MCO-2026-12-23");
      await insurance.connect(owner).registerFlight(flight2, depUtc + 86400, depUtc + 90000);
      await expect(
        insurance.connect(oracle).recordResult(flight2, FlightResultKind.Cancelled, 0),
      ).to.be.revertedWithCustomError(insurance, "NotOracle");
      expect((await insurance.getFlight(flightId)).arrivalDelayMinutes).to.equal(10);
    });

    it("T4-05: delay boundaries (-15/119/120/121), diverted vs cancelled, reserve exhaustion, and reentrancy attack", async function () {
      const { insurance, contractAddress, chainId, quoteSigner, oracle, owner, buyer1, buyer2, flightId, depUtc } =
        await deployFixture();
      const now = await time.latest();

      // Register 4 flights for boundary testing: -15, 119, 120, Diverted
      const cases = [
        { key: "F-EARLY", kind: FlightResultKind.Arrived, delay: -15, expectedStatus: PolicyStatus.Closed },
        { key: "F-119", kind: FlightResultKind.Arrived, delay: 119, expectedStatus: PolicyStatus.Closed },
        { key: "F-120", kind: FlightResultKind.Arrived, delay: 120, expectedStatus: PolicyStatus.Claimable },
        { key: "F-121", kind: FlightResultKind.Arrived, delay: 121, expectedStatus: PolicyStatus.Claimable },
        { key: "F-DIV", kind: FlightResultKind.Diverted, delay: 0, expectedStatus: PolicyStatus.Closed },
      ];

      for (let i = 0; i < cases.length; i++) {
        const fid = ethers.id(cases[i].key);
        const fDep = depUtc + (i + 1) * 3600;
        await insurance.connect(owner).registerFlight(fid, fDep, fDep + 3600);
        const q = makeQuote({ buyer: buyer1.address, flightId: fid, scheduledDepartureUtc: fDep, issuedAtUtc: now });
        const sig = await signQuote(quoteSigner, contractAddress, chainId, q);
        await insurance.connect(buyer1).buyPolicy(q, sig, { value: q.premiumWei });
        cases[i].fid = fid;
        cases[i].policyId = BigInt(i + 1);
      }

      await time.increaseTo(depUtc + 10 * 3600);
      for (const c of cases) {
        await insurance.connect(oracle).recordResult(c.fid, c.kind, c.delay);
        await insurance.connect(buyer2).settlePolicy(c.policyId);
        expect((await insurance.getPolicy(c.policyId)).status).to.equal(c.expectedStatus);
      }

      // Reentrancy attack contract test
      const Attacker = await ethers.getContractFactory("ReentrancyAttacker");
      const attackerContract = await Attacker.deploy(contractAddress);
      await attackerContract.waitForDeployment();
      const attackerAddr = await attackerContract.getAddress();

      const qAtk = makeQuote({
        buyer: attackerAddr,
        flightId,
        scheduledDepartureUtc: depUtc,
        issuedAtUtc: await time.latest(),
      });
      // Register a fresh open flight for the attacker contract
      const atkFlightId = ethers.id("ATK-0001-JFK-LAX-2026-12-30");
      const atkDep = (await time.latest()) + 3 * 86400;
      await insurance.connect(owner).registerFlight(atkFlightId, atkDep, atkDep + 3600);
      const qAtk2 = makeQuote({
        buyer: attackerAddr,
        flightId: atkFlightId,
        scheduledDepartureUtc: atkDep,
        issuedAtUtc: await time.latest(),
      });
      const sigAtk = await signQuote(quoteSigner, contractAddress, chainId, qAtk2);
      await attackerContract.buy(qAtk2, sigAtk, { value: qAtk2.premiumWei });

      await time.increaseTo(atkDep);
      await insurance.connect(oracle).recordResult(atkFlightId, FlightResultKind.Cancelled, 0);
      await insurance.settlePolicy(6n);
      await attackerContract.attackWithdraw();

      expect(await attackerContract.reentryAttempts()).to.equal(1n);
      expect(await attackerContract.lastReentrySucceeded()).to.equal(false);
      expect(await ethers.provider.getBalance(attackerAddr)).to.equal(PAYOUT_WEI);

      // Reserve exhaustion: withdraw surplus down to 0, then fill remaining capacity
      const surplus = await insurance.availableSurplus();
      await insurance.connect(owner).withdrawSurplus(surplus, owner.address);
      const remDep = (await time.latest()) + 3 * 86400;
      const exhaustFid = ethers.id("EXHAUST-01");
      await insurance.connect(owner).registerFlight(exhaustFid, remDep, remDep + 3600);
      // After withdrawing surplus, totalOwed = 2*0.01 (F-120, F-121), totalReserved = 0, balance = 0.02 ETH.
      // Buying 1 more 0.01 ETH policy with 0.0005 ETH premium leaves balance 0.0205 < 0.03 -> InsufficientReserve!
      const qEx = makeQuote({
        buyer: buyer1.address,
        flightId: exhaustFid,
        scheduledDepartureUtc: remDep,
        issuedAtUtc: await time.latest(),
      });
      const sigEx = await signQuote(quoteSigner, contractAddress, chainId, qEx);
      await expect(
        insurance.connect(buyer1).buyPolicy(qEx, sigEx, { value: qEx.premiumWei }),
      ).to.be.revertedWithCustomError(insurance, "InsufficientReserve");

      await assertSolvencyInvariant(insurance);
    });
  });
});
