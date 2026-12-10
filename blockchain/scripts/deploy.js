const fs = require("fs");
const path = require("path");
const { ethers, artifacts, network } = require("hardhat");

async function main() {
  const [deployer, quoteSigner, oracle] = await ethers.getSigners();
  const Factory = await ethers.getContractFactory("ANTsFlightInsurance");
  const insurance = await Factory.deploy(quoteSigner.address, oracle.address);
  await insurance.waitForDeployment();
  const address = await insurance.getAddress();

  const fundTx = await insurance.connect(deployer).fund({ value: ethers.parseEther("0.5") });
  const fundReceipt = await fundTx.wait();

  const repoRoot = path.resolve(__dirname, "..", "..");
  const fixturePath = fs.existsSync(path.join(repoRoot, "shared", "fixtures", "flights.json"))
    ? path.join(repoRoot, "shared", "fixtures", "flights.json")
    : path.join(repoRoot, "frontend", "src", "fixtures", "flights.json");

  let registeredFlights = 0;
  if (fs.existsSync(fixturePath)) {
    const raw = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
    for (const f of raw.flights || []) {
      const tx = await insurance.connect(deployer).registerFlight(
        f.flightId,
        BigInt(f.scheduledDepartureUtc),
        BigInt(f.scheduledArrivalUtc),
      );
      await tx.wait();
      registeredFlights += 1;
    }
  }

  const netInfo = await ethers.provider.getNetwork();
  const deploymentDir = path.join(repoRoot, "shared", "deployments");
  const abiDir = path.join(repoRoot, "shared", "abi");
  fs.mkdirSync(deploymentDir, { recursive: true });
  fs.mkdirSync(abiDir, { recursive: true });

  const artifact = await artifacts.readArtifact("ANTsFlightInsurance");
  fs.writeFileSync(
    path.join(abiDir, "FlightInsurance.json"),
    JSON.stringify({ abi: artifact.abi, contractName: artifact.contractName }, null, 2),
  );

  const deploymentMeta = {
    network: network.name,
    chainId: Number(netInfo.chainId),
    contractAddress: address,
    deployer: deployer.address,
    quoteSigner: quoteSigner.address,
    oracle: oracle.address,
    deployBlock: fundReceipt.blockNumber,
    registeredFlights,
    deployedAtUtc: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(deploymentDir, "local.json"), JSON.stringify(deploymentMeta, null, 2));
  console.log("Deployed ANTsFlightInsurance:", deploymentMeta);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
