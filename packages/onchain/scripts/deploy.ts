import { ethers } from "hardhat";
import * as dotenv from "dotenv";

// 加载环境变量
dotenv.config();

async function main() {
  console.log("开始部署 CheckoutUSDC 合约...");

  // 从环境变量获取配置
  const usdcAddress = process.env.USDC_BASE || "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
  const permit2Address = process.env.PERMIT2 || "0x000000000022D473030F116dDEE9F6B43aC78BA3";
  const treasuryAddress = process.env.TREASURY;

  if (!treasuryAddress) {
    throw new Error("请设置 TREASURY 环境变量");
  }

  console.log("配置参数:");
  console.log("USDC地址:", usdcAddress);
  console.log("Permit2地址:", permit2Address);
  console.log("金库地址:", treasuryAddress);

  // 获取部署者
  const [deployer] = await ethers.getSigners();
  console.log("部署者地址:", deployer.address);

  // 部署合约
  const CheckoutUSDC = await ethers.getContractFactory("CheckoutUSDC");
  const checkout = await CheckoutUSDC.deploy(
    usdcAddress,
    permit2Address,
    treasuryAddress
  );

  await checkout.waitForDeployment();
  const contractAddress = await checkout.getAddress();

  console.log("✅ CheckoutUSDC 合约部署成功!");
  console.log("合约地址:", contractAddress);
  console.log("交易哈希:", checkout.deploymentTransaction()?.hash);

  // 验证合约（可选）
  if (process.env.VERIFY_CONTRACT === "true") {
    console.log("开始验证合约...");
    try {
      await hre.run("verify:verify", {
        address: contractAddress,
        constructorArguments: [usdcAddress, permit2Address, treasuryAddress],
      });
      console.log("✅ 合约验证成功!");
    } catch (error) {
      console.log("⚠️ 合约验证失败:", error);
    }
  }

  // 保存部署信息到文件
  const deploymentInfo = {
    network: hre.network.name,
    contractAddress: contractAddress,
    deployer: deployer.address,
    usdcAddress: usdcAddress,
    permit2Address: permit2Address,
    treasuryAddress: treasuryAddress,
    deploymentTx: checkout.deploymentTransaction()?.hash,
    timestamp: new Date().toISOString(),
  };

  const fs = require("fs");
  const deploymentsDir = "deployments";
  if (!fs.existsSync(deploymentsDir)) {
    fs.mkdirSync(deploymentsDir);
  }

  const deploymentFile = `${deploymentsDir}/deployment-${hre.network.name}-${Date.now()}.json`;
  fs.writeFileSync(deploymentFile, JSON.stringify(deploymentInfo, null, 2));
  console.log("部署信息已保存到:", deploymentFile);

  console.log("\n📋 部署完成!");
  console.log("请将以下地址添加到前端环境变量:");
  console.log(`VITE_CHECKOUT=${contractAddress}`);
  console.log(`VITE_USDC=${usdcAddress}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});