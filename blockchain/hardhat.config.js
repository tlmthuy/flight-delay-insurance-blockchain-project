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
  },
  paths: {
    sources: "./contracts",
    tests: "./test",
    cache: "./cache",
    artifacts: "./artifacts",
  },
};
