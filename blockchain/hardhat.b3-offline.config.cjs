const path = require("node:path");
const { subtask } = require("hardhat/config");
const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require("hardhat/builtin-tasks/task-names");
const solc = require("solc");
const base = require("./hardhat.config.js");

const localVersion = solc.version();
const version = localVersion.split("+")[0];

subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD).setAction(async ({ solcVersion }) => {
  if (solcVersion !== version) throw new Error(`Expected local Solidity ${solcVersion}, found ${localVersion}`);
  return {
    compilerPath: require.resolve("solc/soljson.js"),
    isSolcJs: true,
    version,
    longVersion: localVersion,
  };
});

module.exports = {
  ...base,
  solidity: { ...base.solidity, version },
  paths: {
    ...base.paths,
    cache: path.join(__dirname, "cache", "b3-offline"),
    artifacts: path.join(__dirname, "artifacts", "b3-offline"),
  },
};
