const { ethers, network } = require("hardhat");
const fs = require("node:fs");
const path = require("node:path");

const ACTIVE = 1n;
const CLAIMABLE = 2n;
const PAID = 3n;
const CLOSED = 4n;
const ARRIVED = 1;

async function main() {
  if (network.name !== "localhost" || network.config.url !== "http://127.0.0.1:8545"
    || (await ethers.provider.getNetwork()).chainId !== 31337n) {
    throw new Error("Run this only on the local Hardhat node at 127.0.0.1:8545 (31337).");
  }
  const step = process.env.ANTS_DEMO_STEP;
  const id = process.env.ANTS_DEMO_POLICY_ID ?? "";
  if (!["record", "settle", "withdraw"].includes(step) || !/^[1-9]\d*$/.test(id)) {
    throw new Error("Set ANTS_DEMO_STEP to record, settle or withdraw and ANTS_DEMO_POLICY_ID to the policy ID from the receipt.");
  }

  const file = path.resolve(__dirname, "../../shared/deployments/local.json");
  const meta = JSON.parse(fs.readFileSync(file, "utf8"));
  if (meta.network !== network.name || meta.chainId !== 31337 || !ethers.isAddress(meta.contractAddress)
    || await ethers.provider.getCode(meta.contractAddress) === "0x") {
    throw new Error("The saved deployment does not match the local node. Deploy again and use a new purchase receipt.");
  }
  const contract = await ethers.getContractAt("ANTsFlightInsurance", meta.contractAddress);
  const policy = await contract.getPolicy(id);
  if (policy.buyer === ethers.ZeroAddress) throw new Error("No such policy on this deployment.");
  const flight = await contract.getFlight(policy.flightId);
  if (await contract.quoteSigner() !== meta.quoteSigner || !await contract.oracles(meta.oracle)) {
    throw new Error("The local signer or oracle does not match the deployment metadata.");
  }

  const signers = await ethers.getSigners();
  const oracle = signers.find((signer) => signer.address === meta.oracle);
  const buyer = signers.find((signer) => signer.address === policy.buyer);
  const before = { reserved: await contract.totalReserved(), owed: await contract.totalOwed() };
  let timestampBefore;
  let tx;
  let eventName;

  if (step === "record") {
    const rawDelay = process.env.ANTS_DEMO_DELAY_MINUTES ?? "120";
    const delay = Number(rawDelay);
    if (!/^-?\d+$/.test(rawDelay) || !Number.isInteger(delay) || delay < -(2 ** 31) || delay >= 2 ** 31) {
      throw new Error("ANTS_DEMO_DELAY_MINUTES must be a signed 32-bit integer.");
    }
    if (!oracle || policy.status !== ACTIVE || flight.resultKind !== 0n) throw new Error("Recording requires an active policy, an authorized local oracle and no final result.");
    timestampBefore = (await ethers.provider.getBlock("latest")).timestamp;
    if (BigInt(timestampBefore) < flight.scheduledDepartureUtc) {
      await network.provider.send("evm_setNextBlockTimestamp", [Number(flight.scheduledDepartureUtc)]);
      await network.provider.send("evm_mine");
    }
    tx = await contract.connect(oracle).recordResult(policy.flightId, ARRIVED, delay);
    eventName = "FlightResultRecorded";
  } else if (step === "settle") {
    if (policy.status !== ACTIVE || flight.resultKind === 0n) throw new Error("Settlement requires an active policy and a final result.");
    tx = await contract.settlePolicy(id);
    eventName = "PolicySettled";
  } else {
    if (!buyer || policy.status !== CLAIMABLE) throw new Error("Withdrawal requires the local buying account and a claimable policy.");
    tx = await contract.connect(buyer).withdrawPayout(id);
    eventName = "PayoutWithdrawn";
  }

  const receipt = await tx.wait();
  const current = await contract.getPolicy(id);
  const after = { reserved: await contract.totalReserved(), owed: await contract.totalOwed() };
  const event = receipt.logs.filter((log) => log.address.toLowerCase() === meta.contractAddress.toLowerCase())
    .map((log) => contract.interface.parseLog(log)).find((entry) => entry?.name === eventName);
  if (!event || receipt.status !== 1) throw new Error(`Missing successful ${eventName} receipt.`);
  if (step === "settle" && (after.reserved !== before.reserved - policy.payoutWei
    || ![CLAIMABLE, CLOSED].includes(current.status)
    || after.owed !== before.owed + (current.status === CLAIMABLE ? policy.payoutWei : 0n))) {
    throw new Error("Unexpected reserve or owed balance after settlement.");
  }
  if (step === "withdraw" && (current.status !== PAID || after.owed !== before.owed - policy.payoutWei
    || event.args.to !== policy.buyer || event.args.amountWei !== policy.payoutWei)) {
    throw new Error("Unexpected recipient or payout after withdrawal.");
  }

  const args = Object.fromEntries(event.fragment.inputs.map((input, index) => [input.name, event.args[index]]));
  console.log(JSON.stringify({ step, chainId: 31337, contract: meta.contractAddress, policyId: id, buyer: policy.buyer,
    flightId: policy.flightId, hash: receipt.hash, block: receipt.blockNumber, status: current.status, gasUsed: receipt.gasUsed,
    timestampBefore, timestamp: (await ethers.provider.getBlock(receipt.blockNumber)).timestamp,
    event: event.name, args, before, after }, (_, value) => typeof value === "bigint" ? value.toString() : value, 2));
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
