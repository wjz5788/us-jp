#!/bin/bash

# LiqPass Onchain 部署脚本
# 自动部署CheckoutUSDC合约到Base网络

set -e  # 遇到错误时退出

echo "🚀 开始部署 LiqPass Onchain 合约..."

# 检查前置条件
echo "📋 检查前置条件..."

# 检查Node.js版本
if ! command -v node &> /dev/null; then
    echo "❌ Node.js 未安装，请先安装 Node.js 20.x"
    exit 1
fi

NODE_VERSION=$(node --version | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt "20" ]; then
    echo "❌ Node.js 版本过低，需要 20.x 或更高版本"
    exit 1
fi

echo "✅ Node.js 版本检查通过: $(node --version)"

# 检查npm
if ! command -v npm &> /dev/null; then
    echo "❌ npm 未安装"
    exit 1
fi

echo "✅ npm 检查通过: $(npm --version)"

# 检查环境变量文件
echo "📁 检查环境配置..."

if [ ! -f "packages/onchain/.env" ]; then
    echo "❌ 未找到 packages/onchain/.env 文件"
    echo "💡 请先复制 .env.example 为 .env 并配置相关参数"
    exit 1
fi

# 检查必要的环境变量
if ! grep -q "DEPLOYER_PK=" packages/onchain/.env || grep -q "DEPLOYER_PK=0x你的私钥" packages/onchain/.env; then
    echo "❌ 请配置 DEPLOYER_PK 环境变量（部署者私钥）"
    exit 1
fi

if ! grep -q "TREASURY=" packages/onchain/.env || grep -q "TREASURY=0x你的收款地址" packages/onchain/.env; then
    echo "❌ 请配置 TREASURY 环境变量（金库地址）"
    exit 1
fi

echo "✅ 环境配置检查通过"

# 进入onchain目录
cd packages/onchain

echo "📦 安装依赖..."
npm install

echo "🔨 编译合约..."
npm run compile

echo "🌐 部署到Base网络..."

# 部署合约
DEPLOY_OUTPUT=$(npm run deploy:base 2>&1)
echo "$DEPLOY_OUTPUT"

# 提取合约地址
CONTRACT_ADDRESS=$(echo "$DEPLOY_OUTPUT" | grep "合约地址:" | awk '{print $2}')

if [ -z "$CONTRACT_ADDRESS" ]; then
    echo "❌ 部署失败，无法获取合约地址"
    exit 1
fi

echo "✅ 合约部署成功!"
echo "📄 合约地址: $CONTRACT_ADDRESS"

# 更新前端环境配置
echo "🔄 更新前端配置..."
cd ../..

# 更新前端.env文件
if [ -f "us-frontend/.env" ]; then
    # 备份原文件
    cp us-frontend/.env us-frontend/.env.backup.$(date +%s)
    
    # 更新合约地址
    sed -i.bak "s/VITE_CHECKOUT=.*/VITE_CHECKOUT=$CONTRACT_ADDRESS/" us-frontend/.env
    rm -f us-frontend/.env.bak
    
    echo "✅ 前端环境配置已更新"
else
    echo "⚠️ 未找到前端环境配置文件，请手动配置:"
    echo "VITE_CHECKOUT=$CONTRACT_ADDRESS"
    echo "VITE_USDC=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913"
    echo "VITE_CHAIN_ID=8453"
fi

# 创建部署报告
echo "📊 生成部署报告..."

DEPLOYMENT_REPORT="deployment-report-$(date +%Y%m%d-%H%M%S).txt"
cat > "$DEPLOYMENT_REPORT" << EOF
LiqPass Onchain 部署报告
生成时间: $(date)

✅ 部署状态: 成功
📄 合约地址: $CONTRACT_ADDRESS
🌐 网络: Base Mainnet (Chain ID: 8453)
💎 USDC地址: 0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913

📋 前端配置:
VITE_CHECKOUT=$CONTRACT_ADDRESS
VITE_USDC=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913
VITE_CHAIN_ID=8453

🔧 下一步操作:
1. 确保前端服务器正在运行
2. 访问支付页面测试功能
3. 使用测试订单ID: demo-001
4. 测试金额: 0.1 USDC

⚠️ 注意事项:
- 确保钱包已连接到Base网络
- 确保钱包中有足够的USDC余额
- 首次支付需要授权USDC（两笔交易）

📞 技术支持:
如有问题，请查看项目文档或联系开发团队
EOF

echo "✅ 部署完成!"
echo "📄 详细报告已保存到: $DEPLOYMENT_REPORT"
echo ""
echo "🎯 下一步:"
echo "1. 检查前端服务器是否运行: cd us-frontend && npm run dev"
echo "2. 访问 http://localhost:5173 测试支付功能"
echo "3. 使用测试数据: 订单ID=demo-001, 金额=0.1 USDC"
echo ""
echo "💡 提示: 部署脚本已自动更新前端环境变量"