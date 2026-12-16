const assert = require("node:assert/strict");
const { artifacts, ethers } = require("hardhat");
const solc = require("solc");

const source = "contracts/experimental/ANTsFlightInsuranceGasVariants.sol";
const name = "ANTsFlightInsuranceB3Packed";
const baseSource = "contracts/ANTsFlightInsurance.sol";
const originalPolicy = /struct Policy \{\s*address buyer;\s*bytes32 flightId;\s*uint256 premiumWei;\s*uint256 payoutWei;\s*uint64 purchasedAt;\s*PolicyStatus status;\s*uint16 storedThreshold;\s*\}/;
const packedPolicy = `struct Policy {
        address buyer;
        uint64 purchasedAt;
        PolicyStatus status;
        uint16 storedThreshold;
        bytes32 flightId;
        uint256 premiumWei;
        uint256 payoutWei;
    }`;

async function compileB4() {
  const qualifiedName = `${source}:${name}`;
  const build = await artifacts.getBuildInfo(qualifiedName);
  const compilerRelease = (version) => version.replace(/\.Emscripten\.clang$/, "");
  assert.equal(compilerRelease(build.solcLongVersion), compilerRelease(solc.version()));
  const input = structuredClone(build.input);
  input.settings.outputSelection = { [source]: { [name]: ["abi", "evm.bytecode.object", "storageLayout"] } };

  function compile(expectedPolicyBytes) {
    const output = JSON.parse(solc.compile(JSON.stringify(input)));
    const errors = (output.errors ?? []).filter(({ severity }) => severity === "error");
    assert.equal(errors.length, 0, errors.map(({ formattedMessage }) => formattedMessage).join("\n"));
    const { abi, evm, storageLayout } = output.contracts[source][name];
    const { storage, types } = storageLayout;
    const policies = storage.find(({ label }) => label === "_policies");
    assert.equal(Number(types[types[policies.type].value].numberOfBytes), expectedPolicyBytes);
    return { abi, bytecode: `0x${evm.bytecode.object}` };
  }

  const baseline = compile(5 * 32);
  const artifact = await artifacts.readArtifact(qualifiedName);
  assert.equal(baseline.bytecode, artifact.bytecode, "Experimental compiler input must reproduce the deployed B3 control");

  const base = input.sources[baseSource];
  assert.match(base.content, originalPolicy);
  base.content = base.content.replace(originalPolicy, packedPolicy);
  const variant = compile(4 * 32);
  assert.deepEqual(variant.abi, baseline.abi);
  return new ethers.ContractFactory(variant.abi, variant.bytecode);
}

module.exports = { compileB4 };
