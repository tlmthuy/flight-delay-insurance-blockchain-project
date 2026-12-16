const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const readline = require("node:readline");
const { performance } = require("node:perf_hooks");
const hre = require("hardhat");
const { time, takeSnapshot, setBalance } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { buildQuote, signQuote } = require("./run_experiments");

const { artifacts, ethers, network } = hre;
const SOURCE = "contracts/ANTsFlightInsurance.sol";
const CONTRACT = "ANTsFlightInsurance";
const BASELINE = "ca2a92b";
const BATCH_LIMIT = 10;

async function prepare(output) {
  await hre.run("compile");
  const batch = await artifacts.readArtifact(CONTRACT);
  const build = await artifacts.getBuildInfo(`${SOURCE}:${CONTRACT}`);
  const input = build.input;
  assert.equal(build.solcVersion, "0.8.28");
  assert.equal(input.settings.evmVersion, "cancun");
  assert.deepEqual(input.settings.optimizer, { enabled: true, runs: 200 });
  const exportedSource = require("node:path").join(__dirname, "..", "..", "results", "baselines", `${BASELINE}.sol`);
  input.sources[SOURCE].content = fs.existsSync(exportedSource)
    ? fs.readFileSync(exportedSource, "utf8")
    : execFileSync("git", ["show", `${BASELINE}:blockchain/${SOURCE}`], { encoding: "utf8" });
  async function compileBaseline(enabled) {
    const { output: compiled } = await hre.run("compile:solidity:solc:compile", {
      input: { ...input, settings: { ...input.settings, optimizer: { enabled, runs: 200 } } },
      solcVersion: build.solcVersion, quiet: true,
      compilationJob: {}, compilationJobs: [], compilationJobIndex: 0,
    });
    const baseline = compiled.contracts[SOURCE][CONTRACT];
    return { abi: baseline.abi, bytecode: "0x" + baseline.evm.bytecode.object };
  }
  fs.writeFileSync(output, JSON.stringify({
    B0: await compileBaseline(false),
    B1: await compileBaseline(true),
    B2: { abi: batch.abi, bytecode: batch.bytecode },
  }));
}

async function setup(artifact, count, delay) {
  const [owner, quoteSigner, oracle, caller] = await ethers.getSigners();
  const contract = await new ethers.ContractFactory(artifact.abi, artifact.bytecode, owner)
    .deploy(quoteSigner.address, oracle.address);
  const deployGas = (await contract.deploymentTransaction().wait()).gasUsed;
  await (await contract.fund({ value: ethers.parseEther("1") })).wait();
  const departure = await time.latest() + 3 * 86400;
  const flightId = ethers.id("AA-0100-JFK-LAX-BATCH");
  await (await contract.registerFlight(flightId, departure, departure + 7200)).wait();
  const buyers = [];
  const purchaseGas = [];
  for (let index = 1; index <= count; index++) {
    const buyer = new ethers.Wallet(ethers.id(`ANTs settlement benchmark test wallet ${index}`), ethers.provider);
    await setBalance(buyer.address, ethers.parseEther("1"));
    const quote = buildQuote({ buyer: buyer.address, flightId, scheduledDepartureUtc: departure,
      issuedAtUtc: await time.latest(), nonce: ethers.id(`ANTs batch nonce ${index}`) });
    const signature = await signQuote(quoteSigner, await contract.getAddress(), 31337, quote);
    const purchase = await (await contract.connect(buyer).buyPolicy(quote, signature, { value: quote.premiumWei })).wait();
    purchaseGas.push(Number(purchase.gasUsed));
    buyers.push(buyer);
  }
  await time.increaseTo(departure);
  await (await contract.connect(oracle).recordResult(flightId, 1, delay)).wait();
  return { contract, caller, flightId, buyers, deployGas, purchaseGas };
}

async function settle(fixture, isBatch) {
  const { contract, caller, flightId, buyers } = fixture;
  const instance = contract.connect(caller);
  const receipts = [];
  const start = performance.now();
  for (let id = 1; id <= buyers.length; id += isBatch ? BATCH_LIMIT : 1) {
    const tx = isBatch
      ? await instance.settlePolicies(flightId, buyers.slice(id - 1, id - 1 + BATCH_LIMIT).map((_, offset) => id + offset), { type: 2 })
      : await instance.settlePolicy(id, { type: 2 });
    receipts.push(await tx.wait());
  }
  return { receipts, durationMs: performance.now() - start };
}

async function verify(fixture, receipts, delay) {
  const { contract, buyers } = fixture;
  const expected = delay >= 120 ? 2n : 4n;
  const amount = expected === 2n ? ethers.parseEther("0.01") : 0n;
  const withdrawalGas = [];
  const events = receipts.flatMap((receipt) => {
    assert.equal(receipt.status, 1);
    return receipt.logs.map((log) => contract.interface.parseLog(log));
  });
  assert.equal(events.length, buyers.length);
  for (const [index, buyer] of buyers.entries()) {
    const id = BigInt(index + 1);
    assert.equal(events[index].name, "PolicySettled");
    assert.deepEqual([...events[index].args], [id, expected, amount]);
    const policy = await contract.getPolicy(id);
    assert.equal(policy.buyer, buyer.address);
    assert.equal(policy.status, expected);
  }
  assert.equal(await contract.totalReserved(), 0n);
  assert.equal(await contract.totalOwed(), amount * BigInt(buyers.length));
  assert.equal(await ethers.provider.getBalance(await contract.getAddress()),
    ethers.parseEther("1") + BigInt(buyers.length) * ethers.parseEther("0.0005"));
  if (amount) {
    for (const [index, buyer] of buyers.entries()) {
      const receipt = await (await contract.connect(buyer).withdrawPayout(index + 1)).wait();
      withdrawalGas.push(Number(receipt.gasUsed));
      assert.deepEqual([...contract.interface.parseLog(receipt.logs[0]).args], [BigInt(index + 1), buyer.address, amount]);
    }
    assert.equal(await contract.totalOwed(), 0n);
    assert.equal(await ethers.provider.getBalance(await contract.getAddress()),
      ethers.parseEther("1") + BigInt(buyers.length) * (ethers.parseEther("0.0005") - amount));
  }
  return withdrawalGas;
}

function mean(values) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : "";
}

async function main() {
  const [mode, artifactFile, build, countArg, loopsArg] = process.argv.slice(2);
  assert.equal(network.name, "hardhat");
  if (mode === "prepare") return prepare(artifactFile);
  const builds = JSON.parse(fs.readFileSync(artifactFile, "utf8"));
  if (mode === "gas") {
    console.log("build,policies,delay_minutes,settlement_transactions,settlement_gas,gas_per_policy,max_transaction_gas,deploy_gas,settlement_ms,receipt_hashes,mean_purchase_gas,mean_withdrawal_gas");
    const rows = ["build,policies,delay_minutes,sequence,tx_hash,block,status,gas_used"];
    for (const count of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 30]) {
      for (const delay of [119, 120]) {
        const beforeSetup = await takeSnapshot();
        for (const name of ["B0", "B1", "B2"].filter((variant) => builds[variant])) {
          const fixture = await setup(builds[name], count, delay);
          const { receipts, durationMs } = await settle(fixture, name === "B2");
          const withdrawalGas = await verify(fixture, receipts, delay);
          const gas = receipts.map((receipt) => Number(receipt.gasUsed));
          const total = gas.reduce((a, b) => a + b, 0);
          console.log([name, count, delay, receipts.length, total, total / count, Math.max(...gas), fixture.deployGas,
            durationMs.toFixed(3), receipts.map((receipt) => receipt.hash).join("|"),
            mean(fixture.purchaseGas), mean(withdrawalGas)].join(","));
          for (const [index, receipt] of receipts.entries()) {
            rows.push([name, count, delay, index + 1, receipt.hash, receipt.blockNumber, receipt.status, receipt.gasUsed].join(","));
          }
          await beforeSetup.restore();
        }
      }
    }
    if (build) fs.writeFileSync(build, rows.join("\n") + "\n");
    return;
  }
  assert.equal(mode, "energy");
  assert.ok(["B0", "B1", "B2"].includes(build) && builds[build]);
  const count = Number(countArg), loops = Number(loopsArg);
  assert.ok(Number.isSafeInteger(count) && count >= 1 && Number.isSafeInteger(loops) && loops >= 1);
  const fixture = await setup(builds[build], count, 120);
  const snapshot = await takeSnapshot();
  await settle(fixture, build === "B2");
  await snapshot.restore();
  console.log("READY");
  for await (const command of readline.createInterface({ input: process.stdin })) {
    if (command === "QUIT") break;
    assert.ok(command === "GO" || command === "RESET");
    let transactions = 0;
    let resetMs = 0;
    for (let i = 0; i < loops; i++) {
      if (command === "GO") {
        const { receipts } = await settle(fixture, build === "B2");
        assert.ok(receipts.every((receipt) => receipt.status === 1));
        transactions += receipts.length;
      }
      const resetStart = performance.now();
      await snapshot.restore();
      resetMs += performance.now() - resetStart;
    }
    console.log(JSON.stringify({ policies: command === "GO" ? count * loops : 0, transactions, resetMs }));
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
