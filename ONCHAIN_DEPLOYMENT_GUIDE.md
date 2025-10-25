# LiqPass Onchain 部署指南

本文档详细说明如何部署 LiqPass 的 USDC 支付智能合约到 Base 网络，并集成到前端应用。

## 📋 前置要求

- Node.js 20.x 或更高版本
- npm 包管理器
- 部署钱包（包含少量 Base ETH 用于支付 gas 费）
- 收款地址（接收 USDC 的金库地址）

## 🚀 快速部署

### 步骤 1：配置环境变量

1. 进入 `packages/onchain` 目录
2. 复制环境配置文件：
   ```bash
   cp .env.example .env
   ```
3. 编辑 `.env` 文件，填入以下信息：
   ```env
   # 部署者私钥（用于支付gas费）
   DEPLOYER_PK=0x你的私钥
   
   # 金库地址（接收USDC的地址）
   TREASURY=0x你的收款地址
   
   # RPC节点配置（已配置默认值）
   RPC_BASE=https://base.llamarpc.com
   RPC_BASE_SEPOLIA=https://sepolia.base.org
   
   # USDC代币地址（已配置默认值）
   USDC_BASE=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
   USDC_BASE_SEPOLIA=0x036CbD53842c5426634e7929541eC2318f3dCF7e
   
   # Permit2合约地址（标准地址）
   PERMIT2=0x000000000022D473030F116dDEE9F6B43aC78BA3
   ```

### 步骤 2：一键部署

运行自动化部署脚本：

```bash
./deploy-onchain.sh
```

脚本将自动执行以下操作：
- 检查前置条件
- 安装依赖
- 编译合约
- 部署到 Base 主网
- 更新前端环境配置
- 生成部署报告

### 步骤 3：验证部署

部署完成后，脚本会输出合约地址。验证部署：

1. 在 [BaseScan](https://basescan.org) 查看合约地址
2. 确认合约代码已部署
3. 检查交易状态

## 🔧 手动部署

如果需要手动控制部署过程，可以按以下步骤操作：

### 安装依赖和编译

```bash
cd packages/onchain
npm install
npm run compile
```

### 部署到 Base 主网

```bash
npm run deploy:base
```

记录输出的合约地址，记为 `CHECKOUT_ADDR`。

### 部署到 Base Sepolia 测试网

```bash
npm run deploy:base-sepolia
```

## 🌐 前端集成

### 环境变量配置

前端项目需要配置以下环境变量：

```env
# USDC支付配置
VITE_CHECKOUT=<CHECKOUT_ADDR>
VITE_USDC=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
VITE_CHAIN_ID=8453
```

### 支付组件使用

前端已集成 `USDCCheckout` 组件，支持以下功能：

1. **经典支付** (`payClassic`)
   - 需要先授权 USDC
   - 两笔交易：approve + pay
   - 兼容所有钱包

2. **Permit2 支付** (`payPermit2`)
   - 单笔交易完成支付
   - 需要钱包支持 Permit2
   - 更好的用户体验

### 代码示例

```typescript
import { USDCCheckout } from '../components/USDCCheckout';

function PaymentPage() {
  return (
    <div>
      <h1>USDC 支付</h1>
      <USDCCheckout />
    </div>
  );
}
```

## 🧪 端到端测试

### 测试准备

1. 确保前端服务器运行：
   ```bash
   cd us-frontend
   npm run dev
   ```

2. 访问支付页面：http://localhost:5173

3. 准备测试条件：
   - 钱包连接到 Base 网络
   - 钱包中有足够的 USDC 余额
   - 测试订单 ID：`demo-001`
   - 测试金额：`0.1 USDC`

### 测试流程

1. **连接钱包**
   - 确保钱包已连接到 Base 网络 (Chain ID: 8453)

2. **经典支付测试**
   - 输入订单 ID：`demo-001`
   - 输入金额：`0.1`
   - 点击"经典支付"按钮
   - 确认授权交易
   - 确认支付交易

3. **验证支付结果**
   - 检查交易哈希
   - 验证金库地址收到 USDC
   - 检查合约事件日志

## 📊 合约功能

### 主要功能

- **支付处理**：支持 USDC 支付
- **事件记录**：记录所有支付事件
- **权限管理**：仅限合约所有者可提取代币
- **兼容性**：支持 Permit2 和传统支付方式

### 事件监听

合约发出 `Paid` 事件，包含以下信息：

```solidity
event Paid(
    address indexed payer,
    uint256 amount,
    bytes32 indexed orderId,
    address token
);
```

### 后端对账

后端可以通过以下方式监听支付事件：

1. **事件监听**：监听 `Paid` 事件
2. **交易记录**：保存 `txHash, payer, amount, orderId, blockTime`
3. **兜底核对**：通过 ERC20 Transfer 事件验证

## 🔒 安全注意事项

1. **私钥安全**
   - 不要将私钥提交到版本控制
   - 使用环境变量管理敏感信息
   - 考虑使用硬件钱包

2. **合约安全**
   - 合约已通过基本安全审查
   - 建议进行正式的安全审计
   - 部署前在测试网充分测试

3. **资金安全**
   - 确保金库地址安全
   - 设置多重签名保护
   - 定期检查资金流向

## 🆘 故障排除

### 常见问题

1. **部署失败**
   - 检查私钥格式是否正确
   - 确认有足够的 ETH 支付 gas 费
   - 检查 RPC 节点是否可用

2. **支付失败**
   - 确认钱包已连接到 Base 网络
   - 检查 USDC 余额是否充足
   - 确认已正确授权 USDC

3. **前端集成问题**
   - 检查环境变量是否正确设置
   - 确认合约地址是否正确
   - 检查网络连接状态

### 获取帮助

如果遇到问题，请：

1. 查看部署脚本生成的报告
2. 检查控制台错误信息
3. 参考项目文档
4. 联系开发团队

## 📞 技术支持

- 项目文档：查看 `docs/` 目录
- 技术问题：创建 GitHub Issue
- 紧急支持：联系开发团队

---

**部署完成时间**: $(date)
**最后更新**: $(date)

祝您部署顺利！ 🚀