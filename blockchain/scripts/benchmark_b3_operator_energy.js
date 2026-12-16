const assert = require("node:assert/strict");
const fs = require("node:fs");
const readline = require("node:readline");
const { performance } = require("node:perf_hooks");
const { ethers, network } = require("hardhat");
const { impersonateAccount, setBalance, takeSnapshot, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { buildQuote, signQuote } = require("./run_experiments");

const POLICIES = 100;
const BATCH = 10;
const DELAY = 130;
const PAYOUT = ethers.parseEther("0.01");

async function main() {
  const [build, countArg, mode = "operator", artifactFile, scope] = process.argv.slice(2);
  const count = Number(countArg);
  assert.equal(network.name, "hardhat");
  const scoped = mode === "scoped-v1";
  const single = mode === "single-lifecycle" || scoped;
  const legacy = single && ["B0", "B1", "B2"].includes(build);
  assert.ok(single
    ? legacy || ["B3", "B3A"].includes(build)
    : ["B2Multi", "B2MultiFixed", "B3", "B3PackedFixed", "B4", "B3A"].includes(build));
  assert.ok(Number.isSafeInteger(count) && count > 0);
  assert.ok(["operator", "matrix", "single-lifecycle", "scoped-v1"].includes(mode));
  const isB4 = build === "B4";
  const isB3 = build.startsWith("B3") || isB4;
  const [deployer, signer, oracle, keeper] = await ethers.getSigners();
  const contractNames = {
    B2Multi: "ANTsFlightInsuranceB2Multi", B2MultiFixed: "ANTsFlightInsuranceB2Multi", B3: "ANTsFlightInsuranceB3",
    B3PackedFixed: "ANTsFlightInsuranceB3Packed", B3A: "ANTsFlightInsuranceB3A",
  };
  let factory;
  if (legacy) {
    const artifact = JSON.parse(fs.readFileSync(artifactFile, "utf8"))[build];
    factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, deployer);
  } else if (isB4) {
    factory = (await require("../test/helpers/compile-b4").compileB4()).connect(deployer);
  } else {
    factory = await ethers.getContractFactory(contractNames[build]);
  }
  const args = [signer.address, oracle.address];
  if (!legacy && build !== "B3A") args.push(isB3 || build === "B2MultiFixed");
  if (isB4 || build === "B3PackedFixed") args.push(true);
  const contract = await factory.deploy(...args);
  const address = await contract.getAddress();
  if (legacy || ["B2Multi", "B3A", "B3PackedFixed"].includes(build) || (single && build === "B3")) {
    await contract.waitForDeployment();
    console.error(JSON.stringify({
      build, creationHash: ethers.keccak256(factory.bytecode),
      runtimeHash: ethers.keccak256(await ethers.provider.getCode(address)),
    }));
  }
  if (isB4) {
    const baseline = await ethers.getContractFactory("ANTsFlightInsuranceB3Packed");
    const creationHash = ethers.keccak256(factory.bytecode);
    const baselineHash = ethers.keccak256(baseline.bytecode);
    assert.notEqual(creationHash, baselineHash);
    assert.equal(contract.deploymentTransaction().data, (await factory.getDeployTransaction(...args)).data);
    await contract.waitForDeployment();
    const code = await ethers.provider.getCode(address);
    assert.notEqual(code, "0x");
    console.error(JSON.stringify({
      build, compilerHelper: "test/helpers/compile-b4.js", baseline: "B3PackedFixed",
      policySlotsBefore: 5, policySlotsAfter: 4, multipleThresholds: true, fixedPayout: true,
      creationHash, baselineHash, runtimeHash: ethers.keccak256(code),
    }));
  }
  await (await contract.fund({ value: BigInt(count * POLICIES) * PAYOUT })).wait();
  const departure = (await time.latest()) + 7 * 86400;
  const arrival = departure + 7200;
  const buyers = [];
  for (let index = 0; index < POLICIES; index++) {
    const buyer = new ethers.Wallet(ethers.id(`operator-energy-buyer-${index}`), ethers.provider);
    await setBalance(buyer.address, ethers.parseEther("10"));
    if (mode !== "operator") await impersonateAccount(buyer.address);
    buyers.push(contract.connect(mode !== "operator" ? await ethers.getSigner(buyer.address) : buyer));
  }
  const flights = [];
  const purchaseStart = (await time.latest()) + count + 100;
  for (let flight = 0; flight < count; flight++) {
    const id = ethers.id(`operator-energy-flight-${flight}`);
    await (await contract.registerFlight(id, departure, arrival)).wait();
    const quotes = [];
    for (const [index, buyer] of buyers.entries()) {
      const quote = buildQuote({
        buyer: buyer.runner.address,
        flightId: id,
        scheduledDepartureUtc: departure,
        issuedAtUtc: mode === "operator" ? await time.latest() : purchaseStart + flight * POLICIES + index,
        delayThresholdMinutes: single ? 120 : [60, 120, 180][index % 3],
        policyVersion: legacy ? "V1" : "B3-multi-threshold",
        nonce: ethers.id(`operator-energy-quote-${flight}-${index}`),
      });
      const signature = await signQuote(signer, address, 31337, quote);
      quotes.push({ buyer, quote, signature });
      if (mode === "operator") {
        await (await buyer.buyPolicy(quote, signature, { value: quote.premiumWei })).wait();
      }
    }
    const batches = Array.from({ length: POLICIES / BATCH }, (_, batch) =>
      Array.from({ length: BATCH }, (_, index) => flight * POLICIES + batch * BATCH + index + 1));
    flights.push({ id, batches, quotes });
    if (flights.length % 20 === 0) console.error(`Prepared ${flights.length}/${count} flights`);
  }
  if (mode === "operator") await time.increaseTo(arrival);
  const snapshot = await takeSnapshot();
  const oracleContract = contract.connect(oracle);
  const keeperContract = contract.connect(keeper);

  async function execute() {
    let transactions = 0;
    let gasUsed = 0;
    let oracleMs = 0;
    let settlementMs = 0;
    async function track(transaction) {
      const receipt = await (await transaction).wait();
      assert.equal(receipt.status, 1);
      transactions++;
      gasUsed += Number(receipt.gasUsed);
    }
    for (const { id, batches } of flights) {
      const start = performance.now();
      await track(oracleContract.recordResult(id, 1, DELAY));
      const recorded = performance.now();
      for (const ids of isB3 ? [] : batches) {
        if (build === "B0" || build === "B1") {
          for (const policyId of ids) await track(keeperContract.settlePolicy(policyId));
        } else {
          await track(keeperContract.settlePolicies(id, ids));
        }
      }
      oracleMs += recorded - start;
      settlementMs += performance.now() - recorded;
    }
    return { transactions, gasUsed, oracleMs, settlementMs };
  }

  async function verify(all) {
    assert.equal(await contract.totalReserved(), 0n);
    assert.equal(await contract.totalOwed(), BigInt(count * 67) * PAYOUT);
    const ids = all ? flights.flatMap(({ batches }) => batches.flat()) : [1, 3, count * POLICIES];
    for (const id of ids) {
      const claimable = ((id - 1) % POLICIES) % 3 !== 2;
      assert.equal((await contract.getPolicy(id)).status, claimable ? 2n : 4n);
    }
  }

  async function runMatrix() {
    async function transact(phase) {
      const results = {};
      for (const step of phase === "full" ? ["buy", "operator", "withdraw"] : [phase]) {
        const start = performance.now();
        let gas = 0;
        let count = 0;
        async function track(transaction) {
          const receipt = await (await transaction).wait();
          assert.equal(receipt.status, 1);
          count++;
          gas += Number(receipt.gasUsed);
        }
        if (step === "buy") {
          for (const { quotes } of flights) {
            for (const { buyer, quote, signature } of quotes) {
              // Each signed quote is valid at the scheduled timestamp of its purchase.
              await time.setNextBlockTimestamp(quote.issuedAtUtc + 1);
              await track(buyer.buyPolicy(quote, signature, { value: quote.premiumWei }));
            }
          }
        } else if (step === "operator") {
          await time.setNextBlockTimestamp(arrival);
          const result = await execute();
          gas = result.gasUsed;
          count = result.transactions;
        } else {
          for (const [flight, { quotes }] of flights.entries()) {
            for (const [index, { buyer, quote }] of quotes.entries()) {
              if (quote.delayThresholdMinutes <= DELAY) {
                await track(buyer.withdrawPayout(flight * POLICIES + index + 1));
              }
            }
          }
        }
        results[step] = { gas, transactions: count, ms: performance.now() - start };
      }
      return results;
    }

    async function verifyPhase(phase) {
      assert.equal(await contract.totalReserved(), phase === "buy" ? BigInt(count * POLICIES) * PAYOUT : 0n);
      assert.equal(await contract.totalOwed(), 0n);
      assert.equal((await contract.getPolicy(1)).status, phase === "buy" ? 1n : 3n);
      assert.equal((await contract.getPolicy(count * POLICIES - 1)).status, phase === "buy" ? 1n : 4n);
      assert.equal((await contract.getPolicy(count * POLICIES)).status, phase === "buy" ? 1n : 3n);
      if ((isB4 || build === "B3A") && count <= 8) {
        for (let id = 1; id <= count * POLICIES; id++) {
          const expected = phase === "buy" ? 1n : ((id - 1) % POLICIES) % 3 === 2 ? 4n : 3n;
          assert.equal((await contract.getPolicy(id)).status, expected);
        }
      }
    }

    if (scoped) {
      assert.ok(["buy", "operator", "withdraw", "full"].includes(scope));
      if (scope === "operator" || scope === "withdraw") await transact("buy");
      if (scope === "withdraw") await transact("operator");
      const baseline = await takeSnapshot();
      const input = readline.createInterface({ input: process.stdin });
      let state = "idle";
      console.log("READY");
      for await (const request of input) {
        if (request === "QUIT") {
          input.close();
          process.stdin.destroy();
          break;
        }
        if (request === "PREP") {
          assert.equal(state, "idle");
          await baseline.restore();
          state = "prepared";
          console.log("READY");
        } else if (request === "GO") {
          assert.equal(state, "prepared");
          const result = await transact(scope);
          state = "measured";
          console.log(JSON.stringify(result));
        } else if (request === "VERIFY") {
          assert.equal(state, "measured");
          const policies = BigInt(count * POLICIES);
          const expectedStatus = scope === "buy" ? 1n : scope === "operator" ? 2n : 3n;
          assert.equal(await contract.totalReserved(), scope === "buy" ? policies * PAYOUT : 0n);
          assert.equal(await contract.totalOwed(), scope === "operator" ? policies * PAYOUT : 0n);
          for (let id = 1; id <= Number(policies); id++) {
            assert.equal((await contract.getPolicy(id)).status, expectedStatus);
          }
          const premiums = flights.flatMap(({ quotes }) => quotes)
            .reduce((total, { quote }) => total + quote.premiumWei, 0n);
          const drained = scope === "full" || scope === "withdraw";
          assert.equal(await ethers.provider.getBalance(address), premiums + (drained ? 0n : policies * PAYOUT));
          state = "idle";
          console.log("READY");
        } else throw new Error("Unknown scoped command");
      }
      return;
    }

    if (single) {
      console.log("READY");
      const stages = ["buy", "operator", "withdraw"];
      const input = readline.createInterface({ input: process.stdin });
      for await (const request of input) {
        if (request === "QUIT") {
          input.close();
          process.stdin.destroy();
          break;
        }
        if (request === "VERIFY") {
          assert.equal(stages.length, 0);
          assert.equal(await contract.totalReserved(), 0n);
          assert.equal(await contract.totalOwed(), 0n);
          for (let id = 1; id <= count * POLICIES; id++) {
            assert.equal((await contract.getPolicy(id)).status, 3n);
          }
          const premiums = flights.flatMap(({ quotes }) => quotes)
            .reduce((total, { quote }) => total + quote.premiumWei, 0n);
          assert.equal(await ethers.provider.getBalance(address), premiums);
          console.log("READY");
          continue;
        }
        const stage = stages.shift();
        assert.ok(stage);
        assert.equal(request, `GO ${stage}`);
        console.log(JSON.stringify(await transact(stage)));
      }
      return;
    }

    await transact("buy");
    await time.setNextBlockTimestamp(arrival);
    await execute();
    await verify(true);
    const withdrawalSnapshot = await takeSnapshot();
    let withdrawalAvailable = true;
    console.log("READY");
    const input = readline.createInterface({ input: process.stdin });
    for await (const command of input) {
      if (command === "QUIT") break;
      const [action, phase] = command.split(" ");
      assert.ok(["buy", "withdraw", "full"].includes(phase));
      if (action === "PREP") {
        if (phase === "withdraw") {
          assert.ok(withdrawalAvailable);
          await withdrawalSnapshot.restore();
        } else {
          await snapshot.restore();
          withdrawalAvailable = false;
        }
        console.log("READY");
      } else if (action === "GO") {
        console.log(JSON.stringify(await transact(phase)));
      } else if (action === "VERIFY") {
        await verifyPhase(phase);
        console.log("READY");
      } else throw new Error(`Unknown command ${command}`);
    }
    input.close();
  }

  if (mode !== "operator") {
    await runMatrix();
    return;
  }

  const calibration = await execute();
  await verify(true);
  await snapshot.restore();
  console.log(JSON.stringify(calibration));
  const input = readline.createInterface({ input: process.stdin });
  for await (const command of input) {
    if (command === "QUIT") break;
    if (command === "GO") console.log(JSON.stringify(await execute()));
    else if (command === "RESET") {
      await verify(false);
      await snapshot.restore();
      console.log("READY");
    } else if (command === "REWIND") {
      await snapshot.restore();
      console.log("READY");
    } else throw new Error(`Unknown command ${command}`);
  }
  input.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
