import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";
import * as dotenv from "dotenv";

dotenv.config();

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.19",
    settings: {
      optimizer: {
        enabled: true,
        runs: 200,
      },
    },
  },
  networks: {
    // Base 主网
    base: {
      url: process.env.RPC_BASE || "https://base.llamarpc.com",
      accounts: process.env.DEPLOYER_PK && process.env.DEPLOYER_PK.length === 66 ? [process.env.DEPLOYER_PK] : [],
      chainId: 8453,
    },
    // Base Sepolia 测试网
    "base-sepolia": {
      url: process.env.RPC_BASE_SEPOLIA || "https://sepolia.base.org",
      accounts: process.env.DEPLOYER_PK && process.env.DEPLOYER_PK.length === 66 ? [process.env.DEPLOYER_PK] : [],
      chainId: 84532,
    },
    // 本地开发网络
    localhost: {
      url: "http://127.0.0.1:8545",
      chainId: 31337,
    },
    // 仅用于编译的网络配置
    hardhat: {
      chainId: 31337,
    },
  },
  etherscan: {
    apiKey: {
      // 如果需要验证合约，需要配置Base的API Key
      base: "your-base-api-key",
      "base-sepolia": "your-base-api-key",
    },
    customChains: [
      {
        network: "base",
        chainId: 8453,
        urls: {
          apiURL: "https://api.basescan.org/api",
          browserURL: "https://basescan.org",
        },
      },
      {
        network: "base-sepolia",
        chainId: 84532,
        urls: {
          apiURL: "https://api-sepolia.basescan.org/api",
          browserURL: "https://sepolia.basescan.org",
        },
      },
    ],
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS !== undefined,
    currency: "USD",
  },
};

export default config;