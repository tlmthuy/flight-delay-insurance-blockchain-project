const assert = require("node:assert/strict");
const readline = require("node:readline");
const { performance } = require("node:perf_hooks");
const { ethers, network } = require("hardhat");
const { setBalance, takeSnapshot, time } = require("@nomicfoundation/hardhat-toolbox/network-helpers");
const { buildQuote, signQuote } = require("./run_experiments");

const POLICY_COUNT = 30;
const BATCH_SIZE = 10;
const PAYOUT = ethers.parseEther("0.01");
const FLIGHT_ID = ethers.id("B3-energy-AA100-JFK-LAX");

async function setup(isB3, multi) {
  const [, signer, oracle, keeper] = await ethers.getSigners();
  const factory = await ethers.getContractFactory(multi
    ? (isB3 ? "ANTsFlightInsuranceB3" : "ANTsFlightInsuranceB2Multi")
    : (isB3 ? "ANTsFlightInsuranceB3Packed" : "ANTsFlightInsuranceB2FixedPayout"));
  const args = [signer.address, oracle.address];
  if (multi || isB3) args.push(isB3 && multi);
  if (isB3 && !multi) args.push(true);
  const contract = await factory.deploy(...args);
  await contract.waitForDeployment();
  await (await contract.fund({ value: ethers.parseEther("1") })).wait();
  const departure = 2_500_000_000;
  const arrival = departure + 7200;
  const issuedAtUtc = departure - 3 * 86400;
  await time.setNextBlockTimestamp(issuedAtUtc);
  await (await contract.registerFlight(FLIGHT_ID, departure, arrival)).wait();

  const quotes = [];
  const delay = multi ? 130 : 120;
  for (let index = 0; index < POLICY_COUNT; index++) {
    const buyer = new ethers.Wallet(ethers.id(`B3-energy-local-buyer-${index}`), ethers.provider);
    await setBalance(buyer.address, ethers.parseEther("1"));
    const quote = buildQuote({
      buyer: buyer.address,
      flightId: FLIGHT_ID,
      scheduledDepartureUtc: departure,
      issuedAtUtc,
      delayThresholdMinutes: multi ? [60, 120, 180][index % 3] : 120,
      policyVersion: multi ? "B3-multi-threshold" : "V1",
      nonce: ethers.id(`B3-energy-local-quote-${index}`),
    });
    const signature = await signQuote(signer, await contract.getAddress(), 31337, quote);
    quotes.push({ buyerContract: contract.connect(buyer), quote, signature });
  }
  return { contract, oracle, keeper, arrival, quotes, delay };
}

async function execute(fixture, isB3) {
  const { contract, oracle, keeper, arrival, quotes, delay } = fixture;
  let transactions = 0;
  let gasUsed = 0;
  const start = performance.now();
  async function record(transaction) {
    const receipt = await (await transaction).wait();
    assert.equal(receipt.status, 1);
    transactions++;
    gasUsed += Number(receipt.gasUsed);
  }

  for (const { buyerContract, quote, signature } of quotes) {
    await record(buyerContract.buyPolicy(quote, signature, { value: quote.premiumWei }));
  }
  const bought = performance.now();
  await time.setNextBlockTimestamp(arrival);
  await record(contract.connect(oracle).recordResult(FLIGHT_ID, 1, delay));
  if (!isB3) {
    for (let offset = 0; offset < POLICY_COUNT; offset += BATCH_SIZE) {
      const ids = Array.from({ length: BATCH_SIZE }, (_, index) => offset + index + 1);
      await record(contract.connect(keeper).settlePolicies(FLIGHT_ID, ids));
    }
  }
  const settled = performance.now();
  for (const [index, { buyerContract, quote }] of quotes.entries()) {
    if (quote.delayThresholdMinutes <= delay) {
      await record(buyerContract.withdrawPayout(index + 1));
    }
  }
  return {
    transactions, gasUsed, buyMs: bought - start, operatorMs: settled - bought,
    withdrawMs: performance.now() - settled,
  };
}

async function verify({ contract, quotes, delay }) {
  assert.equal(await contract.totalReserved(), 0n);
  assert.equal(await contract.totalOwed(), 0n);
  for (let index = 1; index <= quotes.length; index++) {
    assert.equal((await contract.getPolicy(index)).status,
      quotes[index - 1].quote.delayThresholdMinutes <= delay ? 3n : 4n);
  }
  const premium = quotes.reduce((total, { quote }) => total + quote.premiumWei, 0n);
  const paid = quotes.filter(({ quote }) => quote.delayThresholdMinutes <= delay).length;
  assert.equal(await ethers.provider.getBalance(await contract.getAddress()),
    ethers.parseEther("1") + premium - BigInt(paid) * PAYOUT);
}

async function main() {
  const [build, loopsArg] = process.argv.slice(2);
  const loops = Number(loopsArg);
  assert.equal(network.name, "hardhat");
  assert.ok(["B2Fixed", "B3PackedFixed", "B2Multi", "B3"].includes(build));
  assert.ok(Number.isSafeInteger(loops) && loops > 0);
  const isB3 = build.startsWith("B3");
  const multi = build === "B2Multi" || build === "B3";
  const fixture = await setup(isB3, multi);
  const snapshot = await takeSnapshot();
  await execute(fixture, isB3);
  await verify(fixture);
  await snapshot.restore();
  console.log("READY");

  const input = readline.createInterface({ input: process.stdin });
  for await (const command of input) {
    if (command === "QUIT") break;
    assert.equal(command, "GO");
    let transactions = 0;
    let gasUsed = 0;
    let resetMs = 0;
    let buyMs = 0;
    let operatorMs = 0;
    let withdrawMs = 0;
    for (let index = 0; index < loops; index++) {
      const result = await execute(fixture, isB3);
      transactions += result.transactions;
      gasUsed += result.gasUsed;
      buyMs += result.buyMs;
      operatorMs += result.operatorMs;
      withdrawMs += result.withdrawMs;
      const start = performance.now();
      await snapshot.restore();
      resetMs += performance.now() - start;
    }
    console.log(JSON.stringify({ policies: POLICY_COUNT * loops, transactions, gasUsed, resetMs,
      buyMs, operatorMs, withdrawMs }));
  }
  input.close();
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
