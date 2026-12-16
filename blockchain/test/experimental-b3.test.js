const { expect } = require("chai");
const { ethers } = require("hardhat");
const { setBalance, takeSnapshot, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { buildQuote, signQuote } = require("../scripts/run_experiments");
const { compileB4 } = require("./helpers/compile-b4");

const ARRIVED = 1;
const CANCELLED = 2;
const DIVERTED = 3;
const ACTIVE = 1n;
const CLAIMABLE = 2n;
const PAID = 3n;
const CLOSED = 4n;
const PAYOUT = ethers.parseEther("0.01");
const contractNames = {
  B2: "ANTsFlightInsurance",
  B2Fixed: "ANTsFlightInsuranceB2FixedPayout",
  B2Multi: "ANTsFlightInsuranceB2Multi",
  B2MultiFixed: "ANTsFlightInsuranceB2Multi",
  B3: "ANTsFlightInsuranceB3",
  B3Packed: "ANTsFlightInsuranceB3Packed",
  B3PackedFixed: "ANTsFlightInsuranceB3Packed",
};

async function gas(transaction) {
  return (await (await transaction).wait()).gasUsed;
}

let b4Factory;

async function setup(thresholds, build, multipleThresholds = false, start = null, flightSize = thresholds.length) {
  const [owner, signer, oracle, keeper] = await ethers.getSigners();
  let factory;
  const args = [signer.address, oracle.address];
  if (build === "B4") {
    b4Factory ??= await compileB4();
    factory = b4Factory.connect(owner);
    args.push(multipleThresholds, true);
  } else {
    factory = await ethers.getContractFactory(contractNames[build]);
    if (build.startsWith("B3")) args.push(multipleThresholds);
    if (build.startsWith("B3Packed")) args.push(build === "B3PackedFixed");
    if (build.startsWith("B2Multi")) args.push(build === "B2MultiFixed");
  }
  let nextTimestamp = start ?? (await time.latest()) + 30;
  const pinNextBlock = async () => time.setNextBlockTimestamp(nextTimestamp++);
  await pinNextBlock();
  const contract = await factory.deploy(...args);
  const deploy = await gas(contract.deploymentTransaction());
  await pinNextBlock();
  const funding = await gas(contract.fund({ value: ethers.parseEther("1") }));
  const departure = (await time.latest()) + 3 * 86400;
  const flightId = ethers.id("B3-local-AA100-JFK-LAX");
  const flights = [];
  let register = 0n;
  for (let offset = 0; offset < thresholds.length; offset += flightSize) {
    const id = offset === 0 ? flightId : ethers.id(`B3 local flight ${offset}`);
    await pinNextBlock();
    register += await gas(contract.registerFlight(id, departure, departure + 7200));
    flights.push({ id, policyIds: [] });
  }
  const buyers = [];
  let buy = 0n;
  for (const [index, delayThresholdMinutes] of thresholds.entries()) {
    const buyer = new ethers.Wallet(ethers.id(`B3 local fixture buyer ${index}`), ethers.provider);
    await setBalance(buyer.address, ethers.parseEther("1"));
    const flight = flights[Math.floor(index / flightSize)];
    const quote = buildQuote({
      buyer: buyer.address,
      flightId: flight.id,
      scheduledDepartureUtc: departure,
      issuedAtUtc: await time.latest(),
      delayThresholdMinutes,
      policyVersion: multipleThresholds ? "B3-multi-threshold" : "V1",
      nonce: ethers.id(`B3 local fixture quote ${index}`),
    });
    const signature = await signQuote(signer, await contract.getAddress(), 31337, quote);
    await pinNextBlock();
    buy += await gas(contract.connect(buyer).buyPolicy(quote, signature, { value: quote.premiumWei }));
    buyers.push(buyer);
    flight.policyIds.push(index + 1);
  }
  await time.increaseTo(departure + 7200);
  return { contract, oracle, keeper, flightId, flights, buyers, deploy, funding, register, buy };
}

async function runLifecycle(
  build, thresholds, delay, multipleThresholds = false, flightSize = thresholds.length, kind = ARRIVED,
) {
  const fixture = await setup(thresholds, build, multipleThresholds, 2_500_000_000, flightSize);
  const { contract, oracle, keeper, flights, buyers } = fixture;
  let record = 0n;
  let settle = 0n;
  const initialSurplus = await contract.availableSurplus();
  expect(await contract.totalReserved()).to.equal(BigInt(thresholds.length) * PAYOUT);
  for (const { id, policyIds } of flights) {
    record += await gas(contract.connect(oracle).recordResult(id, kind, delay));
    if (build.startsWith("B2")) {
      for (let offset = 0; offset < policyIds.length; offset += 10) {
        const batch = policyIds.slice(offset, offset + 10);
        settle += await gas(batch.length === 1
          ? contract.connect(keeper).settlePolicy(batch[0])
          : contract.connect(keeper).settlePolicies(id, batch));
      }
    }
  }

  expect(await contract.totalReserved()).to.equal(0n);
  const qualifies = (threshold) => kind === CANCELLED || (kind === ARRIVED && delay >= threshold);
  const eligibleCount = thresholds.filter(qualifies).length;
  expect(await contract.totalOwed()).to.equal(BigInt(eligibleCount) * PAYOUT);
  const finalSurplus = initialSurplus + BigInt(thresholds.length - eligibleCount) * PAYOUT;
  expect(await contract.availableSurplus()).to.equal(finalSurplus);
  expect((await contract.getPolicy(0)).payoutWei).to.equal(0n);
  let withdraw = 0n;
  for (const [index, buyer] of buyers.entries()) {
    const id = index + 1;
    const policy = await contract.getPolicy(id);
    const payable = qualifies(thresholds[index]);
    expect(policy.payoutWei).to.equal(PAYOUT);
    expect(policy.status).to.equal(payable ? CLAIMABLE : CLOSED);
    if (payable) {
      withdraw += await gas(contract.connect(buyer).withdrawPayout(id));
      expect((await contract.getPolicy(id)).status).to.equal(PAID);
    }
  }
  expect(await contract.totalOwed()).to.equal(0n);
  expect(await contract.availableSurplus()).to.equal(finalSurplus);

  const { deploy, funding, register, buy } = fixture;
  const lifecycle = buy + record + settle + withdraw;
  return { deploy, funding, register, buy, record, settle, withdraw, lifecycle,
    all: deploy + funding + register + lifecycle };
}

describe("B3 local settlement experiment", function () {
  this.timeout(120_000);

  for (const [kind, delay, eligible] of [
    [ARRIVED, 130, [true, true, false]],
    [ARRIVED, 120, [true, true, false]],
    [CANCELLED, 0, [true, true, true]],
    [DIVERTED, 0, [false, false, false]],
  ]) {
    it(`reconciles thresholds 60/120/180 for result ${kind} and delay ${delay}`, async function () {
      const { contract, oracle, keeper, flightId, buyers } = await setup([60, 120, 180], "B3", true);
      expect(await contract.totalReserved()).to.equal(3n * PAYOUT);
      expect(await contract.totalOwed()).to.equal(0n);
      expect((await contract.getPolicy(1)).status).to.equal(ACTIVE);
      await expect(contract.connect(buyers[0]).withdrawPayout(1)).to.be.revertedWithCustomError(contract, "NotClaimable");
      await expect(contract.connect(keeper).recordResult(flightId, kind, delay)).to.be.revertedWithCustomError(contract, "NotOracle");

      const owed = BigInt(eligible.filter(Boolean).length) * PAYOUT;
      const released = 3n * PAYOUT - owed;
      const originalSurplus = await contract.availableSurplus();
      await expect(contract.connect(oracle).recordResult(flightId, kind, delay))
        .to.emit(contract, "FlightReserveResolved").withArgs(flightId, owed, released);
      expect(await contract.totalReserved()).to.equal(0n);
      expect(await contract.totalOwed()).to.equal(owed);
      expect(await contract.availableSurplus()).to.equal(originalSurplus + released);
      await expect(contract.withdrawSurplus(originalSurplus + released + 1n, keeper.address))
        .to.be.revertedWithCustomError(contract, "ExceedsSurplus");
      await expect(contract.connect(oracle).recordResult(flightId, kind, delay))
        .to.be.revertedWithCustomError(contract, "ResultAlreadyRecorded");

      for (const [index, buyer] of buyers.entries()) {
        const id = index + 1;
        expect((await contract.getPolicy(id)).status).to.equal(eligible[index] ? CLAIMABLE : CLOSED);
        if (eligible[index]) {
          await expect(contract.connect(keeper).withdrawPayout(id)).to.be.revertedWithCustomError(contract, "NotPolicyOwner");
          await expect(contract.connect(buyer).withdrawPayout(id))
            .to.changeEtherBalances([contract, buyer], [-PAYOUT, PAYOUT]);
        }
        await expect(contract.connect(buyer).withdrawPayout(id)).to.be.revertedWithCustomError(contract, "NotClaimable");
      }
      expect(await contract.totalOwed()).to.equal(0n);
      expect(await contract.availableSurplus()).to.equal(originalSurplus + released);
    });
  }

  it("prints gas receipts by phase under the same 120-minute policy", async function () {
    console.log("build,policies,delay,deploy,funding,register,buy,record,settle,withdraw,lifecycle,all");
    for (const count of [1, 2, 10, 30]) {
      for (const delay of [119, 120]) {
        const snapshot = await takeSnapshot();
        for (const build of ["B2", "B3"]) {
          const result = await runLifecycle(build, Array(count).fill(120), delay);
          console.log([build, count, delay, ...Object.values(result)].join(","));
          await snapshot.restore();
        }
      }
    }
  });

  it("keeps resolution work bounded as contracts per threshold grow", async function () {
    console.log("multi_policies,eligible_policies,gas_record");
    const measurements = [];
    for (const repeat of [1, 10]) {
      const thresholds = Array.from({ length: repeat }, () => [60, 120, 180]).flat();
      const { contract, oracle, flightId } = await setup(thresholds, "B3", true);
      const recordGas = await gas(contract.connect(oracle).recordResult(flightId, ARRIVED, 130));
      expect(await contract.totalReserved()).to.equal(0n);
      expect(await contract.totalOwed()).to.equal(BigInt(repeat * 2) * PAYOUT);
      measurements.push(recordGas);
      console.log([thresholds.length, repeat * 2, recordGas].join(","));
    }
    expect(measurements[1]).to.equal(measurements[0]);
  });

  it("measures packed counters and fixed-payout controls under matched workloads", async function () {
    console.log("optimized_build,thresholds,policies,delay,deploy,funding,register,buy,record,settle,withdraw,lifecycle,all");
    for (const [thresholds, delay] of [
      [[120], 119], [[120], 120], [Array(2).fill(120), 120],
      [Array(10).fill(120), 119], [Array(10).fill(120), 120],
      [Array(30).fill(120), 119], [Array(30).fill(120), 120],
      [[60, 120, 180], 130], [Array(10).fill([60, 120, 180]).flat(), 130],
    ]) {
      const multiple = thresholds[0] === 60;
      const builds = multiple ? ["B3", "B3Packed", "B3PackedFixed"]
        : ["B2", "B2Fixed", "B3", "B3Packed", "B3PackedFixed"];
      const snapshot = await takeSnapshot();
      for (const build of builds) {
        const result = await runLifecycle(build, thresholds, delay, multiple);
        console.log([build, multiple ? "60/120/180" : "120", thresholds.length, delay, ...Object.values(result)].join(","));
        await snapshot.restore();
      }
    }
  });

  it("preserves adjacent buckets and payouts when packed counters overflow", async function () {
    const thresholds = [...Array(32).fill(60), 120, ...Array(32).fill(180)];
    const { contract, oracle, flightId, buyers } = await setup(thresholds, "B3PackedFixed", true);
    expect(await contract.totalReserved()).to.equal(65n * PAYOUT);
    await expect(contract.connect(oracle).recordResult(flightId, ARRIVED, 130))
      .to.emit(contract, "FlightReserveResolved").withArgs(flightId, 33n * PAYOUT, 32n * PAYOUT);
    expect(await contract.totalReserved()).to.equal(0n);
    expect(await contract.totalOwed()).to.equal(33n * PAYOUT);
    expect((await contract.getPolicy(32)).status).to.equal(CLAIMABLE);
    expect((await contract.getPolicy(33)).status).to.equal(CLAIMABLE);
    expect((await contract.getPolicy(65)).status).to.equal(CLOSED);
    await expect(contract.connect(buyers[31]).withdrawPayout(32))
      .to.changeEtherBalances([contract, buyers[31]], [-PAYOUT, PAYOUT]);
    expect(await contract.totalOwed()).to.equal(32n * PAYOUT);
  });
});

describe("Matched B2/B3 multi-threshold experiment", function () {
  for (const build of ["B2Multi", "B3", "B2MultiFixed", "B3PackedFixed", "B4"]) {
    for (const [kind, delay, eligibleCount] of [
      [ARRIVED, 59, 0],
      [ARRIVED, 60, 1],
      [ARRIVED, 120, 2],
      [ARRIVED, 130, 2],
      [ARRIVED, 180, 3],
      [CANCELLED, 0, 3],
      [DIVERTED, 0, 0],
    ]) {
      it(`${build} reconciles kind ${kind} at ${delay} minutes`, async function () {
        const { contract, oracle, keeper, flightId, buyers } = await setup([60, 120, 180], build, true);
        const surplus = await contract.availableSurplus();
        const owed = BigInt(eligibleCount) * PAYOUT;
        const released = 3n * PAYOUT - owed;
        expect(await contract.totalReserved()).to.equal(3n * PAYOUT);
        await expect(contract.connect(buyers[0]).withdrawPayout(1))
          .to.be.revertedWithCustomError(contract, "NotClaimable");
        await expect(contract.connect(keeper).recordResult(flightId, kind, delay))
          .to.be.revertedWithCustomError(contract, "NotOracle");
        if (build.startsWith("B2")) {
          await expect(contract.connect(keeper).settlePolicies(flightId, [1, 2, 3]))
            .to.be.revertedWithCustomError(contract, "NoResult");
        }
        await contract.connect(oracle).recordResult(flightId, kind, delay);
        if (build.startsWith("B2")) {
          expect(await contract.totalReserved()).to.equal(3n * PAYOUT);
          await contract.connect(keeper).settlePolicies(flightId, [1, 2, 3]);
          await expect(contract.connect(keeper).settlePolicy(1))
            .to.be.revertedWithCustomError(contract, "PolicyNotActive");
        }
        await expect(contract.connect(oracle).recordResult(flightId, kind, delay))
          .to.be.revertedWithCustomError(contract, "ResultAlreadyRecorded");
        expect(await contract.totalReserved()).to.equal(0n);
        expect(await contract.totalOwed()).to.equal(owed);
        expect(await contract.availableSurplus()).to.equal(surplus + released);
        await expect(contract.withdrawSurplus(surplus + released + 1n, keeper.address))
          .to.be.revertedWithCustomError(contract, "ExceedsSurplus");

        for (const [index, buyer] of buyers.entries()) {
          const id = index + 1;
          expect((await contract.getPolicy(id)).status).to.equal(id <= eligibleCount ? CLAIMABLE : CLOSED);
          if (id <= eligibleCount) {
            await expect(contract.connect(keeper).withdrawPayout(id))
              .to.be.revertedWithCustomError(contract, "NotPolicyOwner");
            await expect(contract.connect(buyer).withdrawPayout(id))
              .to.changeEtherBalances([contract, buyer], [-PAYOUT, PAYOUT]);
          }
          await expect(contract.connect(buyer).withdrawPayout(id))
            .to.be.revertedWithCustomError(contract, "NotClaimable");
        }
        expect(await contract.totalOwed()).to.equal(0n);
        expect(await contract.availableSurplus()).to.equal(surplus + released);
      });
    }
  }

  it("B2 rejects mixing flights in one batch without settling either flight", async function () {
    const { contract, oracle, keeper, flights } = await setup([60, 180], "B2Multi", true, null, 1);
    await contract.connect(oracle).recordResult(flights[0].id, ARRIVED, 130);
    await expect(contract.connect(keeper).settlePolicies(flights[0].id, [1, 2]))
      .to.be.revertedWithCustomError(contract, "SettlementFlightMismatch");
    expect(await contract.totalReserved()).to.equal(2n * PAYOUT);
    expect((await contract.getPolicy(1)).status).to.equal(ACTIVE);
  });

  async function benchmarkMatchedBuilds(scenarios, label) {
    const levels = [60, 120, 180];
    console.log(`${label} build,policies,flights,delay,eligible,deploy,funding,register,buy,record,settle,withdraw,lifecycle,all`);
    for (const [count, flightSize, delay] of scenarios) {
      const thresholds = Array.from({ length: count }, (_, index) => levels[index % levels.length]);
      const eligible = thresholds.filter((threshold) => threshold <= delay).length;
      const snapshot = await takeSnapshot();
      for (const build of ["B2Multi", "B3", "B2MultiFixed", "B3PackedFixed"]) {
        const result = await runLifecycle(build, thresholds, delay, true, flightSize);
        console.log(`${label} ${[build, count, count / flightSize, delay, eligible, ...Object.values(result)].join(",")}`);
        await snapshot.restore();
      }
    }
  }

  it("benchmarks matched builds from purchase to withdrawal", async function () {
    this.timeout(300_000);
    const scenarios = [1, 2, 3, 5, 10, 30, 100]
      .flatMap((count) => [59, 130, 180].map((delay) => [count, count, delay]));
    scenarios.push([30, 3, 130]);
    await benchmarkMatchedBuilds(scenarios, "T13");
  });

  it("benchmarks B4 policy packing against optimized B2 and B3", async function () {
    this.timeout(300_000);
    const scenarios = [
      [120, 1, 1, 120], [120, 30, 30, 119], [120, 30, 30, 120], [120, 30, 3, 120],
      [60, 30, 30, 59], [60, 30, 30, 130], [60, 30, 30, 180], [60, 30, 3, 130],
      [60, 100, 100, 180],
    ];
    console.log("B4 gas build,thresholds,policies,flights,delay,eligible,deploy,funding,register,buy,record,settle,withdraw,lifecycle,all");
    for (const [firstThreshold, count, flightSize, delay] of scenarios) {
      const multiple = firstThreshold === 60;
      const levels = multiple ? [60, 120, 180] : [120];
      const thresholds = Array.from({ length: count }, (_, index) => levels[index % levels.length]);
      const eligible = thresholds.filter((threshold) => threshold <= delay).length;
      const snapshot = await takeSnapshot();
      for (const build of [multiple ? "B2MultiFixed" : "B2Fixed", "B3PackedFixed", "B4"]) {
        const result = await runLifecycle(build, thresholds, delay, multiple, flightSize);
        console.log(`B4 gas ${[build, levels.join("/"), count, count / flightSize, delay, eligible, ...Object.values(result)].join(",")}`);
        await snapshot.restore();
      }
    }
  });

  it("sweeps setup-inclusive gas at every count from 10 through 30", async function () {
    this.timeout(300_000);
    const scenarios = Array.from({ length: 21 }, (_, index) => {
      const count = index + 10;
      return [count, count, 130];
    });
    await benchmarkMatchedBuilds(scenarios, "T15");
  });

  it("benchmarks operator gas across flight outcomes and concentrations", async function () {
    this.timeout(300_000);
    const scenarios = [3, 12, 32, 60].flatMap((count) => [
      [ARRIVED, 59], [ARRIVED, 130], [ARRIVED, 180], [CANCELLED, 0], [DIVERTED, 0],
    ].map(([kind, delay]) => [count, count, kind, delay]));
    for (const flightSize of [5, 10]) {
      scenarios.push([60, flightSize, ARRIVED, 130], [60, flightSize, CANCELLED, 0]);
    }
    console.log("T16 build,policies,flights,kind,delay,deploy,funding,register,buy,record,settle,withdraw,lifecycle,all");
    for (const [count, flightSize, kind, delay] of scenarios) {
      const thresholds = Array.from({ length: count }, (_, index) => [60, 120, 180][index % 3]);
      const snapshot = await takeSnapshot();
      for (const build of ["B2Multi", "B3"]) {
        const result = await runLifecycle(build, thresholds, delay, true, flightSize, kind);
        console.log(`T16 ${[build, count, count / flightSize, kind, delay, ...Object.values(result)].join(",")}`);
        await snapshot.restore();
      }
    }
  });
});
