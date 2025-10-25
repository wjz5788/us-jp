import { ethers, hre } from "hardhat";

async function main() {
  console.log("开始部署 LeverageGuardV3 合约...");

  // 获取部署者
  const [deployer] = await ethers.getSigners();
  console.log("部署者地址:", deployer.address);

  // 部署合约
  const LeverageGuardV3 = await ethers.getContractFactory("LeverageGuardV3");
  const leverageGuard = await LeverageGuardV3.deploy(); // No constructor arguments

  await leverageGuard.waitForDeployment();
  const contractAddress = await leverageGuard.getAddress();

  console.log("✅ LeverageGuardV3 合约部署成功!");
  console.log("合约地址:", contractAddress);
  console.log("交易哈希:", leverageGuard.deploymentTransaction()?.hash);

  // 验证合约（可选）
  if (process.env.VERIFY_CONTRACT === "true") {
    console.log("开始验证合约...");
    try {
      await hre.run("verify:verify", {
        address: contractAddress,
        constructorArguments: [],
      });
      console.log("✅ 合约验证成功!");
    } catch (error) {
      console.log("⚠️ 合约验证失败:", error);
    }
  }

  // 保存部署信息到文件
  const deploymentInfo = {
    network: hre.network.name,
    contractName: "LeverageGuardV3",
    contractAddress: contractAddress,
    deployer: deployer.address,
    deploymentTx: leverageGuard.deploymentTransaction()?.hash,
    timestamp: new Date().toISOString(),
  };

  const fs = require("fs");
  const deploymentsDir = "deployments";
  if (!fs.existsSync(deploymentsDir)) {
    fs.mkdirSync(deploymentsDir);
  }

  const deploymentFile = `${deploymentsDir}/deployment-LeverageGuardV3-${hre.network.name}-${Date.now()}.json`;
  fs.writeFileSync(deploymentFile, JSON.stringify(deploymentInfo, null, 2));
  console.log("部署信息已保存到:", deploymentFile);

  console.log("\n📋 部署完成!");
  console.log("请将以下地址添加到前端 .env 文件:");
  console.log(`VITE_LEVERAGE_GUARD_CONTRACT_ADDRESS=${contractAddress}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
