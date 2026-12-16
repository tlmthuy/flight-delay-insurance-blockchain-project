const { ethers, network } = require("hardhat");

async function deployInsurance(deployer, quoteSigner, oracle) {
  const roles = [deployer.address, quoteSigner, oracle].map(ethers.getAddress);
  if (roles.includes(ethers.ZeroAddress) || new Set(roles).size !== roles.length) {
    throw new Error("Use distinct addresses for deployer, quote signer and oracle.");
  }
  const factory = await ethers.getContractFactory("ANTsFlightInsurance", deployer);
  return factory.deploy(roles[1], roles[2]);
}

async function main() {
  const activeNetwork = await ethers.provider.getNetwork();
  if (network.name !== "sepolia" || activeNetwork.chainId !== 11155111n) {
    throw new Error("Run with --network sepolia and a Sepolia RPC.");
  }
  const [deployer] = await ethers.getSigners();
  if (!deployer || !process.env.SEPOLIA_QUOTE_SIGNER || !process.env.SEPOLIA_ORACLE) {
    throw new Error("Configure the Sepolia deployer key, quote signer address and oracle address.");
  }
  const quoteSigner = ethers.getAddress(process.env.SEPOLIA_QUOTE_SIGNER);
  const oracle = ethers.getAddress(process.env.SEPOLIA_ORACLE);
  const contract = await deployInsurance(deployer, quoteSigner, oracle);
  const address = await contract.getAddress();
  const deployment = contract.deploymentTransaction();
  console.log(JSON.stringify({ chainId: 11155111, address, quoteSigner, oracle, deployTxHash: deployment.hash }));
  const receipt = await deployment.wait(2);
  if (!receipt || receipt.status !== 1 || (await ethers.provider.getCode(address)) === "0x") {
    throw new Error("Deployment has no successful receipt or deployed bytecode.");
  }
  console.log(JSON.stringify({ chainId: 11155111, address, quoteSigner, oracle,
    deployTxHash: deployment.hash, blockNumber: receipt.blockNumber,
    explorer: `https://sepolia.etherscan.io/address/${address}`,
  }, null, 2));
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.shortMessage || error.message);
    process.exitCode = 1;
  });
}

module.exports = { deployInsurance };
