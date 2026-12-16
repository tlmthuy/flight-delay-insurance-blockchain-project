require("@nomicfoundation/hardhat-toolbox");

const optimizerEnabled = process.env.HARDHAT_OPTIMIZER !== "false";
const optimizerRuns = Number(process.env.HARDHAT_OPTIMIZER_RUNS || "200");

/** @type {import('hardhat/config').HardhatUserConfig} */
module.exports = {
  solidity: {
    version: "0.8.28",
    settings: {
      evmVersion: "cancun",
      optimizer: {
        enabled: optimizerEnabled,
        runs: optimizerRuns,
      },
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
    },
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
    ...(process.env.SEPOLIA_RPC_URL ? {
      sepolia: {
        url: process.env.SEPOLIA_RPC_URL,
        chainId: 11155111,
        accounts: process.env.SEPOLIA_DEPLOYER_KEY ? [process.env.SEPOLIA_DEPLOYER_KEY] : [],
      },
    } : {}),
  },
  etherscan: { apiKey: process.env.ETHERSCAN_API_KEY || "" },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: process.env.BENCHMARK_BUILD_DIR ? process.env.BENCHMARK_BUILD_DIR + "/cache" : "./cache",
    artifacts: process.env.BENCHMARK_BUILD_DIR ? process.env.BENCHMARK_BUILD_DIR + "/artifacts" : "./artifacts",
  },
};
