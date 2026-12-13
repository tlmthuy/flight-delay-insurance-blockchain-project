const fs = require("fs");
const path = require("path");
const { ethers, artifacts, network } = require("hardhat");

function refreshFlight(flight, departure) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: flight.originTimeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date(departure * 1000));
  const date = ["year", "month", "day"].map((part) => parts.find(({ type }) => type === part).value).join("-");
  const flightKey = flight.flightKey.replace(/\d{4}-\d{2}-\d{2}$/, date);
  return {
    ...flight,
    flightKey,
    flightId: ethers.id(flightKey),
    scheduledDepartureUtc: departure,
    scheduledArrivalUtc: departure + flight.scheduledArrivalUtc - flight.scheduledDepartureUtc,
    finalResult: null,
  };
}

async function main() {
  const netInfo = await ethers.provider.getNetwork();
  if (netInfo.chainId !== 31337n || network.name !== "localhost" || network.config.url !== "http://127.0.0.1:8545") {
    throw new Error("Start the persistent Hardhat node on 127.0.0.1:8545 (31337) and use --network localhost.");
  }
  const [deployer, quoteSigner, oracle, buyer] = await ethers.getSigners();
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

  const { timestamp } = await ethers.provider.getBlock("latest");
  const raw = JSON.parse(fs.readFileSync(fixturePath, "utf8"));
  const firstDeparture = timestamp + 3 * 86400;
  const flights = raw.flights.map((flight, index) => {
    if (flight.finalResult || flight.scheduledDepartureUtc <= timestamp + 86400 + 900) {
      return refreshFlight(flight, firstDeparture + index * 86400);
    }
    return flight;
  });
  if (flights.length === 0) throw new Error("The local catalog has no flights.");
  for (const flight of flights) {
    await (await insurance.registerFlight(flight.flightId, flight.scheduledDepartureUtc, flight.scheduledArrivalUtc)).wait();
  }

  const deploymentDir = path.join(repoRoot, "shared", "deployments");
  const abiDir = path.join(repoRoot, "shared", "abi");
  const publicDir = path.join(repoRoot, "frontend", "public");
  fs.mkdirSync(deploymentDir, { recursive: true });
  fs.mkdirSync(abiDir, { recursive: true });
  fs.mkdirSync(publicDir, { recursive: true });

  const artifact = await artifacts.readArtifact("ANTsFlightInsurance");
  const abiJson = JSON.stringify({ abi: artifact.abi, contractName: artifact.contractName }, null, 2);
  fs.writeFileSync(path.join(abiDir, "FlightInsurance.json"), abiJson);
  fs.writeFileSync(path.join(publicDir, "FlightInsurance.json"), abiJson);
  fs.writeFileSync(path.join(publicDir, "demo-flights.json"), JSON.stringify({ chainId: Number(netInfo.chainId), contractAddress: address, flights }, null, 2));

  const deploymentMeta = {
    network: network.name,
    chainId: Number(netInfo.chainId),
    contractAddress: address,
    deployer: deployer.address,
    quoteSigner: quoteSigner.address,
    oracle: oracle.address,
    buyer: buyer.address,
    deployBlock: (await insurance.deploymentTransaction().wait()).blockNumber,
    fundBlock: fundReceipt.blockNumber,
    registeredFlights: flights.length,
    deployedAtUtc: new Date().toISOString(),
  };
  fs.writeFileSync(path.join(deploymentDir, "local.json"), JSON.stringify(deploymentMeta, null, 2));
  console.log("Deployed ANTsFlightInsurance:", deploymentMeta);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
