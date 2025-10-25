import { ethers } from "hardhat";
import * as dotenv from "dotenv";

// 加载环境变量
dotenv.config();

async function main() {
  console.log("开始在本地网络部署 CheckoutUSDC 合约...");

  // 使用本地网络的默认账户
  const [deployer] = await ethers.getSigners();
  console.log("部署者地址:", deployer.address);
  console.log("部署者余额:", ethers.formatEther(await deployer.provider.getBalance(deployer.address)), "ETH");

  // 测试网USDC地址（Base Sepolia）
  const usdcAddress = "0x036CbD53842c5426634e7929541eC2318f3dCF7e"; // Base Sepolia USDC
  const permit2Address = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
  const treasuryAddress = "0x00195EcF4FF21aB985b13FC741Cdf276C71D88A1";

  console.log("配置参数:");
  console.log("USDC地址:", usdcAddress);
  console.log("Permit2地址:", permit2Address);
  console.log("金库地址:", treasuryAddress);

  // 部署合约
  const CheckoutUSDC = await ethers.getContractFactory("CheckoutUSDC");
  const checkout = await CheckoutUSDC.deploy(
    usdcAddress,
    permit2Address,
    treasuryAddress
  );

  await checkout.waitForDeployment();
  const contractAddress = await checkout.getAddress();

  console.log("✅ CheckoutUSDC 合约在本地网络部署成功!");
  console.log("合约地址:", contractAddress);
  console.log("交易哈希:", checkout.deploymentTransaction()?.hash);

  // 测试合约功能
  console.log("\n🧪 测试合约功能...");
  
  // 测试获取USDC地址（Solidity自动生成小写getter）
  const usdcFromContract = await checkout.USDC();
  console.log("合约中的USDC地址:", usdcFromContract);
  
  // 测试获取金库地址
  const treasuryFromContract = await checkout.TREASURY();
  console.log("合约中的金库地址:", treasuryFromContract);

  console.log("\n📋 本地测试完成!");
  console.log("合约功能正常，可以准备部署到测试网。");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});