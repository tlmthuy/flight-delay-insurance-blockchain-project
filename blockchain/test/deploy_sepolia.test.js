const { expect } = require("chai");
const { ethers } = require("hardhat");
const { deployInsurance } = require("../scripts/deploy_sepolia");

describe("Final deployment configuration", function () {
  it("assigns the supplied oracle and quote signer on construction", async function () {
    const [deployer, signer, oracle] = await ethers.getSigners();
    const contract = await deployInsurance(deployer, signer.address, oracle.address);
    await contract.waitForDeployment();
    expect(await contract.owner()).to.equal(deployer.address);
    expect(await contract.quoteSigner()).to.equal(signer.address);
    expect(await contract.oracles(oracle.address)).to.equal(true);
  });

  it("rejects reused or zero addresses before deploying", async function () {
    const [deployer, signer] = await ethers.getSigners();
    await expect(deployInsurance(deployer, deployer.address, signer.address)).to.be.rejected;
    await expect(deployInsurance(deployer, signer.address, ethers.ZeroAddress)).to.be.rejected;
  });
});
