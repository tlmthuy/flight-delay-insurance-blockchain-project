const { execSync } = require("child_process");
const path = require("path");

const blockchainDir = path.resolve(__dirname, "..");

function run(cmd, envExtra) {
  console.log(`\n>>> ${cmd} (${JSON.stringify(envExtra)})`);
  execSync(cmd, {
    cwd: blockchainDir,
    stdio: "inherit",
    env: { ...process.env, ...envExtra },
  });
}

run("npx hardhat compile --force", { HARDHAT_OPTIMIZER: "false" });
run("npx hardhat run scripts/run_experiments.js", {
  HARDHAT_OPTIMIZER: "false",
  BENCHMARK_MODE: "gas-b0",
});

run("npx hardhat compile --force", { HARDHAT_OPTIMIZER: "true", HARDHAT_OPTIMIZER_RUNS: "200" });
run("npx hardhat run scripts/run_experiments.js", {
  HARDHAT_OPTIMIZER: "true",
  HARDHAT_OPTIMIZER_RUNS: "200",
  BENCHMARK_MODE: "all",
});
